// Independent conformance harness for a trustgate.plugins/v1 manifest.
// It spawns the plugin, sends tools.list + tool.call requests, and validates
// the protocol + result shapes. It does NOT need TrustGate installed (the
// optional integration test uses the real TrustGate when a sibling checkout is
// present).
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadManifest } from './manifest.mjs';
import { validateManifest, validateToolsListResult, validateToolCallResult, HOOKS } from './protocol.mjs';

function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}

/**
 * Run the protocol conformance checks against a plugin manifest.
 *
 * @param {string} manifestPath
 * @param {{ tools?: object[], tool?: {name:string, arguments?:object}, args?: object, timeoutMs?: number, expect?: object }} [options]
 */
export async function runConformance(manifestPath, options = {}) {
  const errors = [];
  const checks = { manifest: false, entryDigest: false, toolsList: false, toolCall: false, protocol: false };
  const add = (code, message) => errors.push({ code, message });
  let loaded;
  try {
    loaded = loadManifest(manifestPath);
    checks.manifest = true;
    checks.entryDigest = true;
  } catch (e) {
    add('E_MANIFEST', e.message);
    return { ok: false, checks, errors, responses: null, manifest: null, manifestDigest: null, entryDigest: null };
  }
  const { manifest, dir } = loaded;
  const timeoutMs = options.timeoutMs || manifest.timeoutMs || 1500;
  const tools = options.tools || [
    { name: 'demo.read', description: 'read a note', inputSchema: { type: 'object', properties: {} } },
    { name: 'demo.write', description: 'write a note', inputSchema: { type: 'object', properties: {} } },
  ];
  const call = options.tool || { name: 'demo.read', arguments: { query: 'hello' } };
  const args = options.args || call.arguments || {};
  const config = manifest.config || {};
  const [cmd, ...cmdArgs] = manifest.command;

  const child = spawn(cmd, cmdArgs, {
    cwd: dir,
    env: (() => {
      const env = {};
      for (const k of ['PATH', 'Path', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']) {
        if (process.env[k] !== undefined) env[k] = process.env[k];
      }
      return env;
    })(),
    stdio: ['pipe', 'pipe', 'pipe'], shell: false, windowsHide: true,
  });

  let stderr = '';
  child.stderr.on('data', (d) => { if (stderr.length < 8192) stderr += d.toString(); });
  const pending = new Map();
  let nextId = 1;
  let buf = '';
  let exited = null;
  child.on('error', (e) => { exited = e.message; for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(`spawn error: ${e.message}`)); } pending.clear(); });
  child.on('exit', (code, signal) => { exited = `exited (${signal || code})`; for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(`plugin ${exited}`)); } pending.clear(); });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    if (buf.length > 512 * 1024) { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('response exceeded 512KiB')); } pending.clear(); buf = ''; return; }
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, '');
      buf = buf.slice(idx + 1);
      if (!line.trim()) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { add('E_PROTOCOL', 'plugin emitted non-JSON output'); continue; }
      const p = pending.get(msg.id);
      if (!p) { add('E_PROTOCOL', `unexpected response id ${msg.id}`); continue; }
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(`plugin error: ${msg.error.message || JSON.stringify(msg.error)}`));
      else p.resolve(msg.result);
    }
  });

  function request(hook, params) {
    const id = nextId++;
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`timeout after ${timeoutMs}ms`)); }, timeoutMs);
      pending.set(id, { resolve: resolvePromise, reject, timer });
      try {
        child.stdin.write(JSON.stringify({ id, method: 'evaluate', params }) + '\n');
      } catch (e) { clearTimeout(timer); pending.delete(id); reject(new Error(`stdin: ${e.message}`)); }
    });
  }

  const base = { apiVersion: 1, policy: { name: 'conformance', digest: '0'.repeat(64) }, session: { id: 'conformance-session' }, config };
  const responses = {};
  try {
    try {
      responses.toolsList = await request('tools.list', { ...base, hook: 'tools.list', tools: manifest.capabilities.includes('tools:read') ? tools : [] });
      const norm = validateToolsListResult(responses.toolsList);
      responses.toolsList = norm;
      checks.toolsList = true;
      if (options.expect?.toolsList?.blockedTools) {
        const want = [...options.expect.toolsList.blockedTools].sort();
        const got = [...norm.blockedTools].sort();
        if (JSON.stringify(want) !== JSON.stringify(got)) add('E_EXPECT', `tools.list blockedTools expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
      }
    } catch (e) {
      add('E_TOOLS_LIST', e.message);
    }
    try {
      const p = { ...base, hook: 'tool.call', tool: { name: call.name } };
      if (manifest.capabilities.includes('args:read')) p.arguments = args;
      responses.toolCall = await request('tool.call', p);
      const norm = validateToolCallResult(responses.toolCall);
      responses.toolCall = norm;
      checks.toolCall = true;
      if (options.expect?.toolCall?.decision && norm.decision !== options.expect.toolCall.decision) {
        add('E_EXPECT', `tool.call decision expected ${options.expect.toolCall.decision}, got ${norm.decision}`);
      }
    } catch (e) {
      add('E_TOOL_CALL', e.message);
    }
    checks.protocol = checks.toolsList && checks.toolCall;
  } finally {
    try { child.stdin.end(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 30));
  }
  if (!checks.protocol && stderr) add('E_STDERR', stderr.slice(-500));
  const manifestDigest = createHash('sha256').update(canonical(manifest)).digest('hex');
  return {
    ok: errors.length === 0,
    checks,
    errors,
    responses,
    manifest,
    manifestDigest,
    entryDigest: manifest.entryDigest,
    ...(exited ? { exit: exited } : {}),
  };
}

export { validateManifest, HOOKS };

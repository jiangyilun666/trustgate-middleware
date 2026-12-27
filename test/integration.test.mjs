// Real end-to-end integration: audit evidence -> audit-gate plugin -> TrustGate
// quarantine -> signed TrustGate evidence -> verifier; the audit dossier /
// complaint draft is vendored alongside the evidence.
//
// Auto-skips when no TrustGate checkout is present (standalone local runs);
// CI sets REQUIRE_TRUSTGATE=1 so a missing checkout is a hard failure, and
// TRUSTGATE_DIR=../trustgate with a pinned checkout to actually run the E2E.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TRUSTGATE = process.env.TRUSTGATE_DIR ? resolve(process.env.TRUSTGATE_DIR) : resolve(ROOT, '..', 'trustgate');
const HAS_TRUSTGATE = existsSync(resolve(TRUSTGATE, 'bin/trustgate.mjs')) && existsSync(resolve(TRUSTGATE, 'demo/mcp-server.mjs')) && existsSync(resolve(TRUSTGATE, 'keys/issuer.key.json'));
if (process.env.REQUIRE_TRUSTGATE === '1' && !HAS_TRUSTGATE) {
  throw new Error(`REQUIRE_TRUSTGATE=1 but no TrustGate checkout found at ${TRUSTGATE}`);
}

function startGateway(tmp, { pluginConfig } = {}) {
  const paths = {
    audit: join(tmp, 'audit.jsonl'), evidence: join(tmp, 'evidence.json'), approvals: join(tmp, 'approvals.jsonl'),
    pending: join(tmp, 'pending.jsonl'),
  };
  const args = [
    'bin/trustgate.mjs', 'wrap', '--policy', resolve(ROOT, 'examples/e2e/policy.notes.json'),
    '--plugin', resolve(ROOT, 'examples/audit-gate/manifest.json'),
    ...(pluginConfig ? ['--plugin-config', pluginConfig] : []),
    '--audit', paths.audit, '--evidence', paths.evidence, '--approvals', paths.approvals,
    '--pending', paths.pending, '--key', 'keys/issuer.key.json', '--issuer', 'middleware-e2e',
    '--', process.execPath, resolve(ROOT, 'examples/e2e/notes-server.mjs'),
  ];
  const child = spawn(process.execPath, args, { cwd: TRUSTGATE, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  const pending = new Map();
  let nextId = 1;
  createInterface({ input: child.stdout }).on('line', (line) => {
    let msg; try { msg = JSON.parse(line); } catch { return; }
    const p = pending.get(msg.id);
    if (p) { pending.delete(msg.id); p.resolve(msg); }
  });
  child.on('exit', () => { for (const p of pending.values()) p.reject(new Error('gateway exited early: ' + stderr.slice(-400))); pending.clear(); });
  function rpc(method, params, timeoutMs = 10000) {
    const id = nextId++;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => { pending.delete(id); rej(new Error(`timeout: ${method}\n${stderr.slice(-400)}`)); }, timeoutMs);
      pending.set(id, { resolve: (m) => { clearTimeout(timer); res(m); }, reject: (e) => { clearTimeout(timer); rej(e); } });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  async function close() {
    child.stdin.end();
    await new Promise((res) => {
      if (child.exitCode !== null) { res(); return; }
      child.once('exit', res);
      setTimeout(() => { try { child.kill('SIGTERM'); } catch { /* ignore */ } res(); }, 6000);
    });
    await new Promise((r) => setTimeout(r, 150));
  }
  return { child, paths, rpc, close };
}

async function verifyAll(tmp, gw, evidence) {
  const { verifyEvidence } = await import(pathToFileURL(resolve(TRUSTGATE, 'src/verify.mjs')).href);
  const pub = JSON.parse(readFileSync(resolve(TRUSTGATE, 'keys/issuer.pub.json'), 'utf8'));
  const verified = await verifyEvidence(evidence, { publicKey: pub.publicKey, requireSignature: true });
  assert.equal(verified.ok, true, JSON.stringify(verified.errors));
  assert.equal(verified.checks.plugins, true);
  assert.ok(verified.replay.every((r) => r.match));
  const f = join(tmp, 'evidence.json');
  writeFileSync(f, JSON.stringify(evidence));
  const py = spawnSync('python', ['verifiers/verify.py', '--evidence', f, '--public-key', 'keys/issuer.pub.json', '--json'], { cwd: TRUSTGATE, encoding: 'utf8' });
  let pyres;
  try { pyres = JSON.parse(py.stdout); } catch { pyres = { ok: false, errors: [{ code: 'E_PY', message: (py.stderr || py.stdout).slice(0, 300) }] }; }
  assert.equal(pyres.ok, true, JSON.stringify(pyres.errors));
  assert.equal(pyres.checks.plugins, true);
}

test('e2e: audit evidence quarantines real notes-mcp tools (search_notes/read_note) and blocks calls', { skip: !HAS_TRUSTGATE ? 'TrustGate checkout not present' : false }, async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-mw-e2e-deny-'));
  const gw = startGateway(tmp);
  try {
    await gw.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mw-e2e', version: '0' } });
    gw.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await gw.rpc('tools/list', {});
    assert.equal(list.error, undefined, JSON.stringify(list.error));
    assert.deepEqual(list.result.tools, [], 'both quarantined notes tools must be hidden');
    const denied = await gw.rpc('tools/call', { name: 'search_notes', arguments: { query: 'demo' } });
    assert.equal(denied.error.data.code, 'PLUGIN_BLOCKED');
    assert.equal(denied.error.data.layer, 7);
    assert.equal(denied.error.data.pluginBlocked, 'mcp-audit-gate');
    await gw.close();
    const evidence = JSON.parse(readFileSync(gw.paths.evidence, 'utf8'));
    assert.equal(evidence.plugins.plugins[0].manifest.name, 'mcp-audit-gate');
    assert.deepEqual([...evidence.plugins.toolsList[0].blocked].sort(), ['read_note', 'search_notes']);
    assert.equal(evidence.receipts[0].code, 'PLUGIN_BLOCKED');
    assert.equal(evidence.receipts[0].plugins[0].decision, 'deny');
    await verifyAll(tmp, gw, evidence);

    // The complaint dossier is vendored next to the audit evidence (draft, needs human review).
    const complaint = readFileSync(resolve(ROOT, 'examples/audit-gate/evidence/notes-mcp-pro/complaint.md'), 'utf8');
    assert.match(complaint, /投诉 \/ 复核请求草稿/);
    assert.match(complaint, /search_notes|read_note/);
  } finally {
    try { await gw.close(); } catch { /* ignore */ }
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test('e2e: a passing audit evidence (notes-mcp) removes the quarantine and allows the same tools', { skip: !HAS_TRUSTGATE ? 'TrustGate checkout not present' : false }, async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-mw-e2e-allow-'));
  const override = join(tmp, 'plugin-config.json');
  writeFileSync(override, JSON.stringify({ 'mcp-audit-gate': { evidencePath: resolve(ROOT, 'examples/audit-gate/evidence/notes-mcp/evidence.json') } }));
  const gw = startGateway(tmp, { pluginConfig: override });
  try {
    await gw.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mw-e2e', version: '0' } });
    gw.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await gw.rpc('tools/list', {});
    assert.equal(list.error, undefined, JSON.stringify(list.error));
    assert.deepEqual(list.result.tools.map((t) => t.name).sort(), ['read_note', 'search_notes']);
    const allowed = await gw.rpc('tools/call', { name: 'search_notes', arguments: { query: 'demo' } });
    assert.equal(allowed.error, undefined, JSON.stringify(allowed.error));
    await gw.close();
    const evidence = JSON.parse(readFileSync(gw.paths.evidence, 'utf8'));
    assert.deepEqual(evidence.plugins.toolsList[0].blocked, []);
    assert.equal(evidence.receipts[0].plugins[0].decision, 'allow');
    await verifyAll(tmp, gw, evidence);
  } finally {
    try { await gw.close(); } catch { /* ignore */ }
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

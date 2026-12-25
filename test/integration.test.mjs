// Optional real integration test: runs TrustGate with examples/audit-gate.
// Skipped in CI of this standalone repo (no TrustGate checkout); runs locally
// when ../trustgate exists or TRUSTGATE_DIR points at a checkout.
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
const HAS_TRUSTGATE = existsSync(resolve(TRUSTGATE, 'bin/trustgate.mjs')) && existsSync(resolve(TRUSTGATE, 'demo/mcp-server.mjs'));

function startGateway(tmp) {
  const paths = {
    audit: join(tmp, 'audit.jsonl'), evidence: join(tmp, 'evidence.json'), approvals: join(tmp, 'approvals.jsonl'),
    pending: join(tmp, 'pending.jsonl'),
  };
  const manifest = resolve(ROOT, 'examples/audit-gate/manifest.json');
  const child = spawn(process.execPath, [
    'bin/trustgate.mjs', 'wrap', '--policy', 'policies/agent-default.json',
    '--plugin', manifest,
    '--audit', paths.audit, '--evidence', paths.evidence, '--approvals', paths.approvals,
    '--pending', paths.pending, '--key', 'keys/issuer.key.json', '--issuer', 'middleware-integration',
    '--', process.execPath, 'demo/mcp-server.mjs',
  ], { cwd: TRUSTGATE, stdio: ['pipe', 'pipe', 'pipe'] });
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

test('integration: TrustGate loads the audit-gate plugin, quarantines filesystem.write, records evidence, and verifies (Node + Python)', { skip: !HAS_TRUSTGATE ? 'TrustGate checkout not present' : false }, async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-mw-integration-'));
  const gw = startGateway(tmp);
  try {
    await gw.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mw-test', version: '0' } });
    gw.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await gw.rpc('tools/list', {});
    assert.equal(list.error, undefined, JSON.stringify(list.error));
    const names = list.result.tools.map((t) => t.name);
    assert.ok(!names.includes('filesystem.write'), 'audit-gate quarantined tools must be filtered');
    assert.ok(names.includes('contacts.read'));
    const denied = await gw.rpc('tools/call', { name: 'filesystem.write', arguments: { path: 'reports/x.md', content: 'x' } });
    assert.equal(denied.error.data.code, 'PLUGIN_BLOCKED');
    assert.equal(denied.error.data.pluginBlocked, 'mcp-audit-gate');
    const allowed = await gw.rpc('tools/call', { name: 'contacts.read', arguments: { scope: 'work' } });
    assert.equal(allowed.error, undefined);
    await gw.close();

    const evidence = JSON.parse(readFileSync(gw.paths.evidence, 'utf8'));
    assert.equal(evidence.plugins.plugins[0].manifest.name, 'mcp-audit-gate');
    assert.deepEqual(evidence.plugins.toolsList[0].blocked, ['filesystem.write']);
    assert.equal(evidence.receipts[0].code, 'PLUGIN_BLOCKED');
    assert.equal(evidence.receipts[0].layer, 7);
    assert.equal(evidence.receipts[1].plugins[0].decision, 'allow');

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
  } finally {
    try { await gw.close(); } catch { /* ignore */ }
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

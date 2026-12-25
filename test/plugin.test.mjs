import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runConformance } from '../src/conformance.mjs';
import { buildManifest, loadManifest } from '../src/manifest.mjs';
import { validateManifest, validateToolsListResult, validateToolCallResult } from '../src/protocol.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AUDIT_GATE = resolve(ROOT, 'examples/audit-gate/manifest.json');
const OBSERVER = resolve(ROOT, 'examples/observer/manifest.json');

test('protocol: manifest validation rejects bad apiVersion, fail-open, capability and path escapes', () => {
  const base = {
    apiVersion: 1, name: 'ok-plugin', version: '0.1.0', entry: 'plugin.mjs',
    entryDigest: 'a'.repeat(64), command: ['node', 'plugin.mjs'], capabilities: ['tools:read'], timeoutMs: 1000, failMode: 'closed',
  };
  assert.equal(validateManifest(base), true);
  assert.throws(() => validateManifest({ ...base, apiVersion: 2 }), /apiVersion/);
  assert.throws(() => validateManifest({ ...base, capabilities: ['network'] }), /capabilities/);
  assert.throws(() => validateManifest({ ...base, failMode: 'open' }), /fail-open/);
  assert.throws(() => validateManifest({ ...base, entry: '../plugin.mjs' }), /relative path/);
  assert.throws(() => validateManifest({ ...base, entryDigest: 'zz' }), /entryDigest/);
  assert.throws(() => validateManifest({ ...base, name: 'Bad Name' }), /name/);
});

test('protocol: result validators normalize missing decision to allow and reject malformed shapes', () => {
  assert.deepEqual(validateToolCallResult({}), { decision: 'allow' });
  assert.deepEqual(validateToolCallResult({ decision: 'deny', reason: 'x' }), { decision: 'deny', reason: 'x' });
  assert.throws(() => validateToolCallResult({ decision: 'maybe' }), /decision/);
  assert.deepEqual(validateToolsListResult({ blockedTools: ['b', 'a', 'b'] }), { blockedTools: ['b', 'a'] });
  assert.throws(() => validateToolsListResult({ blockedTools: [1] }), /blockedTools/);
});

test('manifest builder computes entryDigest and loadManifest rejects a modified entry', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-mw-manifest-'));
  try {
    writeFileSync(join(tmp, 'entry.mjs'), 'process.stdin.resume();\n');
    const manifest = buildManifest({ name: 'tmp-plugin', entryFile: join(tmp, 'entry.mjs'), out: join(tmp, 'manifest.json') });
    assert.equal(manifest.entry, 'entry.mjs');
    assert.match(manifest.entryDigest, /^[0-9a-f]{64}$/);
    writeFileSync(join(tmp, 'manifest.json'), JSON.stringify(manifest));
    assert.equal(loadManifest(join(tmp, 'manifest.json')).manifest.name, 'tmp-plugin');
    writeFileSync(join(tmp, 'entry.mjs'), '// changed\n');
    assert.throws(() => loadManifest(join(tmp, 'manifest.json')), /entryDigest mismatch/);
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test('audit-gate example: quarantines filesystem.write from audit evidence, allows contacts.read, and passes conformance', async () => {
  const res = await runConformance(AUDIT_GATE, {
    tools: [{ name: 'contacts.read' }, { name: 'filesystem.write' }, { name: 'filesystem.read' }],
    tool: { name: 'contacts.read', arguments: { scope: 'work' } },
    expect: { toolsList: { blockedTools: ['filesystem.write'] }, toolCall: { decision: 'allow' } },
  });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.deepEqual(res.responses.toolsList.blockedTools, ['filesystem.write']);
  assert.equal(res.responses.toolCall.decision, 'allow');
  assert.equal(res.manifest.name, 'mcp-audit-gate');
  assert.equal(res.checks.protocol, true);
  const denied = await runConformance(AUDIT_GATE, { tool: { name: 'filesystem.write', arguments: { path: 'reports/x', content: 'x' } }, expect: { toolCall: { decision: 'deny' } } });
  assert.equal(denied.ok, true, JSON.stringify(denied.errors));
  assert.equal(denied.responses.toolCall.decision, 'deny');
});

test('audit-gate example: missing evidence fails closed (all tools quarantined, calls denied)', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-mw-missing-'));
  try {
    const src = JSON.parse(readFileSync(AUDIT_GATE, 'utf8'));
    // Build a manifest in tmp referencing the example plugin and a missing evidence file.
    const manifest = { ...src, name: 'audit-missing', config: { evidencePath: './does-not-exist.json' } };
    const pluginSrc = readFileSync(resolve(ROOT, 'examples/audit-gate/plugin.mjs'), 'utf8');
    // The example imports ../../src/plugin.mjs relative to its original dir; rewrite the import for tmp.
    const relSdk = './' + (await import('node:path')).relative(tmp, resolve(ROOT, 'src/plugin.mjs')).replace(/\\/g, '/');
    writeFileSync(join(tmp, 'plugin.mjs'), pluginSrc.replace("'../../src/plugin.mjs'", JSON.stringify(relSdk)));
    const built = buildManifest({
      name: 'audit-missing', entry: 'plugin.mjs', entryFile: join(tmp, 'plugin.mjs'), out: join(tmp, 'manifest.json'),
      capabilities: ['tools:read'], config: { evidencePath: './does-not-exist.json' },
    });
    writeFileSync(join(tmp, 'manifest.json'), JSON.stringify(built));
    const res = await runConformance(join(tmp, 'manifest.json'), {
      tools: [{ name: 'a' }, { name: 'b' }],
      tool: { name: 'a', arguments: {} },
      expect: { toolsList: { blockedTools: ['a', 'b'] }, toolCall: { decision: 'deny' } },
    });
    assert.equal(res.ok, true, JSON.stringify(res.errors));
    assert.deepEqual(res.responses.toolsList.blockedTools, ['a', 'b']);
    assert.equal(res.responses.toolCall.decision, 'deny');
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test('observer example + CLI conformance pass (zero deps, independent of TrustGate)', () => {
  const r = spawnSync(process.execPath, ['bin/trustgate-middleware.mjs', 'conformance', '--manifest', OBSERVER, '--json'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, true);
  assert.deepEqual(out.responses.toolsList.blockedTools, ['demo.write']);
  assert.equal(out.responses.toolCall.decision, 'allow');
  assert.equal(out.manifest.name, 'observer');
  const v = spawnSync(process.execPath, ['bin/trustgate-middleware.mjs', 'version'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(v.stdout, /0\.1\.0/);
});

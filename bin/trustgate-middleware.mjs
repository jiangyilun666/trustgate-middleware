#!/usr/bin/env node
// trustgate-middleware CLI — manifest builder + independent conformance runner.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runConformance } from '../src/conformance.mjs';
import { buildManifest, writeManifest } from '../src/manifest.mjs';

const VERSION = '0.1.0';

function usage() {
  process.stdout.write(`trustgate-middleware ${VERSION} — plugin SDK + conformance for TrustGate plugin API v1

USAGE
  trustgate-middleware conformance --manifest <manifest.json> [--json]
                                  [--tool <name>] [--args <json>] [--expect <json>]
  trustgate-middleware manifest --name <name> --entry <file> [--version 0.1.0]
                                  [--description <text>] [--capabilities tools:read,args:read]
                                  [--timeout 1500] [--config <json>] [--out <manifest.json>]
  trustgate-middleware version | help

NOTES
  - The conformance runner is independent of TrustGate: it speaks the
    trustgate.plugins/v1 JSON-lines protocol directly and validates results.
  - Plugin trust is deployment trust, not a sandbox. Never put secrets in config.
  - The real TrustGate integration test runs only when a TrustGate checkout is
    available (see test/integration.test.mjs).
`);
}

function parse(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { out._.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      let key = a.slice(2); let val;
      const eq = key.indexOf('=');
      if (eq >= 0) { val = key.slice(eq + 1); key = key.slice(0, eq); }
      else if (key === 'json' || key === 'help') { val = true; }
      else { val = argv[++i]; }
      out[key] = val;
    } else out._.push(a);
  }
  return out;
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  if (!sub || sub === 'help' || sub === '--help' || sub === '-h') { usage(); return 0; }
  if (sub === 'version' || sub === '--version' || sub === '-v') { process.stdout.write(`trustgate-middleware ${VERSION}\n`); return 0; }
  const opts = parse(rest);
  if (sub === 'conformance') {
    if (!opts.manifest) { process.stderr.write('conformance: --manifest <manifest.json> is required\n'); return 2; }
    const parsedArgs = opts.args ? JSON.parse(opts.args) : undefined;
    const expect = opts.expect ? JSON.parse(opts.expect) : undefined;
    const result = await runConformance(resolve(opts.manifest), {
      ...(opts.tool ? { tool: { name: opts.tool, arguments: parsedArgs || {} } } : {}),
      ...(parsedArgs ? { args: parsedArgs } : {}),
      ...(expect ? { expect } : {}),
    });
    if (opts.json) process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    else {
      process.stdout.write(`conformance: ${result.ok ? 'PASS' : 'FAIL'}\n`);
      for (const [k, v] of Object.entries(result.checks)) process.stdout.write(`  ${v ? '✓' : '✗'} ${k}\n`);
      for (const e of result.errors) process.stdout.write(`  - ${e.code}: ${e.message}\n`);
      if (result.manifest) process.stdout.write(`  plugin ${result.manifest.name}@${result.manifest.version} · manifest ${result.manifestDigest.slice(0, 16)}…\n`);
    }
    return result.ok ? 0 : 1;
  }
  if (sub === 'manifest') {
    if (!opts.name || !opts.entry) { process.stderr.write('manifest: --name and --entry are required\n'); return 2; }
    const config = opts.config ? JSON.parse(opts.config) : undefined;
    const manifest = buildManifest({
      name: opts.name, version: opts.version || '0.1.0', description: opts.description,
      entryFile: resolve(opts.entry), capabilities: opts.capabilities ? opts.capabilities.split(',').map((s) => s.trim()).filter(Boolean) : ['tools:read'],
      timeoutMs: opts.timeout ? parseInt(opts.timeout, 10) : undefined, config,
    });
    if (opts.out) { writeManifest(manifest, resolve(opts.out)); process.stdout.write(`wrote ${resolve(opts.out)}\n`); }
    else process.stdout.write(JSON.stringify(manifest, null, 2) + '\n');
    return 0;
  }
  process.stderr.write(`unknown command: ${sub}\n`);
  usage();
  return 2;
}

main().then((code) => { process.exitCode = code; }).catch((e) => { process.stderr.write(`trustgate-middleware: ${e.message}\n`); process.exitCode = 2; });

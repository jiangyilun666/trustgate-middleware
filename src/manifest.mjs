// Node-only helpers to build/verify plugin manifests and entry digests.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { PLUGIN_API_VERSION, DEFAULT_TIMEOUT_MS, validateManifest } from './protocol.mjs';

export function sha256HexBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function entryDigestOf(file) {
  return sha256HexBytes(readFileSync(file));
}

/**
 * Build a manifest for an entry file. `command` defaults to ["node", entry].
 * `entry` is relative to the manifest's directory (default: entry basename).
 */
export function buildManifest({
  name, version = '0.1.0', description, entry, entryFile, command, capabilities = ['tools:read'],
  timeoutMs = DEFAULT_TIMEOUT_MS, failMode = 'closed', config, out,
}) {
  const file = entryFile || entry;
  if (!file) throw new Error('buildManifest: entry/entryFile is required');
  const abs = resolve(file);
  if (!existsSync(abs)) throw new Error(`entry file not found: ${abs}`);
  const manifestDir = out ? dirname(resolve(out)) : dirname(abs);
  let rel = entry || abs;
  if (isAbsolute(rel) || rel.includes('..')) {
    // If no explicit relative entry was given, compute relative to output dir.
    rel = entry && !isAbsolute(entry) ? entry : resolve(abs).slice(resolve(manifestDir).length + 1);
  }
  const resolvedEntry = resolve(manifestDir, rel);
  if (!resolvedEntry.startsWith(resolve(manifestDir) + sep) || !existsSync(resolvedEntry)) {
    throw new Error(`entry must be inside the manifest directory: ${rel}`);
  }
  const manifest = {
    apiVersion: PLUGIN_API_VERSION,
    name, version,
    ...(description ? { description } : {}),
    entry: rel.replace(/\\/g, '/'),
    entryDigest: entryDigestOf(resolvedEntry),
    command: command || ['node', rel],
    capabilities,
    timeoutMs,
    failMode,
    ...(config !== undefined ? { config } : {}),
  };
  validateManifest(manifest);
  return manifest;
}

export function writeManifest(manifest, path) {
  validateManifest(manifest);
  writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
  return path;
}

export function loadManifest(path) {
  const abs = resolve(path);
  const manifest = JSON.parse(readFileSync(abs, 'utf8'));
  validateManifest(manifest);
  const dir = dirname(abs);
  const entry = resolve(dir, manifest.entry);
  if (!entry.startsWith(resolve(dir) + sep) || !existsSync(entry)) throw new Error(`entry not found or escapes manifest dir: ${manifest.entry}`);
  const actual = entryDigestOf(entry);
  if (actual !== manifest.entryDigest) {
    throw new Error(`entryDigest mismatch: manifest ${manifest.entryDigest}, file ${actual}`);
  }
  return { manifest, dir, entry, manifestPath: abs };
}

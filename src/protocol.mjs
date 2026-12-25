// trustgate.plugins/v1 — constants + pure manifest validation.
// Mirrors TrustGate's src/plugin-schema.mjs so plugin authors can validate
// before installing a plugin. Zero dependencies, browser-safe pure JS.
export const PLUGIN_API_VERSION = 1;
export const PLUGIN_FORMAT = 'trustgate.plugins/v1';
export const CAPABILITIES = Object.freeze(['tools:read', 'args:read']);
export const HOOKS = Object.freeze(['tools.list', 'tool.call']);
export const DECISIONS = Object.freeze(['allow', 'deny', 'approval_required']);
export const MAX_PLUGINS = 8;
export const MAX_TIMEOUT_MS = 10000;
export const MIN_TIMEOUT_MS = 50;
export const DEFAULT_TIMEOUT_MS = 1500;
export const MAX_REASON_CHARS = 500;

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Validate a plugin manifest; throws Error with a precise message. */
export function validateManifest(manifest) {
  if (!isPlainObject(manifest)) throw new Error('manifest must be a JSON object');
  if (manifest.apiVersion !== PLUGIN_API_VERSION) throw new Error(`manifest.apiVersion must be ${PLUGIN_API_VERSION}`);
  if (typeof manifest.name !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(manifest.name)) {
    throw new Error('manifest.name must match ^[a-z0-9][a-z0-9._-]{1,63}$');
  }
  if (typeof manifest.version !== 'string' || !manifest.version.trim() || manifest.version.length > 64) {
    throw new Error('manifest.version must be a non-empty string (<= 64 chars)');
  }
  if (manifest.description !== undefined && (typeof manifest.description !== 'string' || manifest.description.length > 500)) {
    throw new Error('manifest.description must be a string (<= 500 chars) when present');
  }
  if (typeof manifest.entry !== 'string' || !manifest.entry.trim()) throw new Error('manifest.entry must be a non-empty relative path');
  const entry = manifest.entry.replace(/\\/g, '/');
  if (entry.startsWith('/') || /^[a-zA-Z]:/.test(entry) || entry.split('/').some((seg) => seg === '..' || seg === '')) {
    throw new Error('manifest.entry must be a relative path without ".." segments');
  }
  if (typeof manifest.entryDigest !== 'string' || !/^[0-9a-f]{64}$/.test(manifest.entryDigest)) {
    throw new Error('manifest.entryDigest must be a 64-char lowercase sha256 hex digest');
  }
  if (!Array.isArray(manifest.command) || manifest.command.length === 0 || manifest.command.some((part) => typeof part !== 'string' || !part)) {
    throw new Error('manifest.command must be a non-empty array of non-empty strings');
  }
  if (manifest.command.length > 32 || manifest.command.some((part) => part.length > 1024)) {
    throw new Error('manifest.command is too long (max 32 parts / 1024 chars each)');
  }
  if (!Array.isArray(manifest.capabilities)) throw new Error('manifest.capabilities must be an array');
  if (manifest.capabilities.some((c) => !CAPABILITIES.includes(c))) {
    throw new Error(`manifest.capabilities may only contain: ${CAPABILITIES.join(', ')}`);
  }
  if (new Set(manifest.capabilities).size !== manifest.capabilities.length) throw new Error('manifest.capabilities must not contain duplicates');
  if (manifest.timeoutMs !== undefined && (!Number.isInteger(manifest.timeoutMs) || manifest.timeoutMs < MIN_TIMEOUT_MS || manifest.timeoutMs > MAX_TIMEOUT_MS)) {
    throw new Error(`manifest.timeoutMs must be an integer in [${MIN_TIMEOUT_MS}, ${MAX_TIMEOUT_MS}]`);
  }
  if (manifest.failMode !== undefined && manifest.failMode !== 'closed') {
    throw new Error('manifest.failMode may only be "closed" in plugin API v1 (fail-open is not supported)');
  }
  if (manifest.config !== undefined && !isPlainObject(manifest.config)) throw new Error('manifest.config must be a JSON object when present');
  return true;
}

/** Validate a tools.list hook result; returns normalized {blockedTools, reason?} or throws. */
export function validateToolsListResult(result) {
  if (!isPlainObject(result)) throw new Error('tools.list result must be a JSON object');
  let blocked = result.blockedTools === undefined ? [] : result.blockedTools;
  if (!Array.isArray(blocked) || blocked.some((x) => typeof x !== 'string' || !x)) {
    throw new Error('tools.list result.blockedTools must be an array of tool-name strings');
  }
  blocked = [...new Set(blocked)];
  if (result.reason !== undefined && typeof result.reason !== 'string') throw new Error('tools.list result.reason must be a string when present');
  return { blockedTools: blocked, ...(typeof result.reason === 'string' ? { reason: result.reason.slice(0, MAX_REASON_CHARS) } : {}) };
}

/** Validate a tool.call hook result; missing decision means allow; returns normalized verdict. */
export function validateToolCallResult(result) {
  if (!isPlainObject(result)) throw new Error('tool.call result must be a JSON object');
  const decision = result.decision === undefined ? 'allow' : result.decision;
  if (!DECISIONS.includes(decision)) throw new Error(`tool.call result.decision must be one of ${DECISIONS.join(', ')}`);
  if (result.reason !== undefined && typeof result.reason !== 'string') throw new Error('tool.call result.reason must be a string when present');
  return { decision, ...(typeof result.reason === 'string' ? { reason: result.reason.slice(0, MAX_REASON_CHARS) } : {}) };
}

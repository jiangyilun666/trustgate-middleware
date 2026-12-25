// Reference plugin: enforce an MCP tool-poisoning audit evidence file.
//
// Config: { evidencePath: "./evidence/notes-mcp-pro/evidence.json" }
// Contract (mcp-tool-poisoning-audit.evidence/v1):
//   { format, target:{name,version}, quarantine:[{tool, reason}], summary:{...} }
// Fail-closed: a missing/invalid evidence file, wrong format, or wrong target
// blocks every tool (tools.list: all upstream tools; tool.call: deny).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPlugin } from '../../src/plugin.mjs';

const FORMAT = 'mcp-tool-poisoning-audit.evidence/v1';
let loaded = null;

function loadEvidence(config) {
  if (loaded) return loaded;
  const path = resolve(process.cwd(), String(config.evidencePath || './evidence/notes-mcp-pro/evidence.json'));
  let evidence = null;
  let error = null;
  try {
    evidence = JSON.parse(readFileSync(path, 'utf8'));
    if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) throw new Error('evidence must be a JSON object');
    if (evidence.format !== FORMAT) throw new Error(`unsupported evidence format: ${String(evidence.format)}`);
    if (!Array.isArray(evidence.quarantine) || evidence.quarantine.some((q) => !q || typeof q.tool !== 'string' || !q.tool)) {
      throw new Error('evidence.quarantine must be an array of {tool, reason?}');
    }
  } catch (e) {
    error = e.message;
  }
  const blocked = new Map();
  if (!error) {
    for (const q of evidence.quarantine) {
      if (!blocked.has(q.tool)) blocked.set(q.tool, typeof q.reason === 'string' ? q.reason.slice(0, 500) : 'quarantined by audit evidence');
    }
  }
  loaded = { evidence, error, blocked };
  return loaded;
}

createPlugin({
  onToolsList({ tools = [], config = {} }) {
    const state = loadEvidence(config);
    if (state.error) {
      return { blockedTools: tools.map((t) => t && t.name).filter(Boolean), reason: `audit evidence unavailable: ${state.error}` };
    }
    return { blockedTools: [...state.blocked.keys()], reason: state.blocked.size ? 'quarantined by audit evidence' : 'no quarantined tools' };
  },
  onToolCall({ tool = {}, arguments: args, config = {} }) {
    const state = loadEvidence(config);
    const name = tool.name || '';
    if (state.error) return { decision: 'deny', reason: `audit evidence unavailable: ${state.error}` };
    if (state.blocked.has(name)) return { decision: 'deny', reason: state.blocked.get(name) };
    return { decision: 'allow' };
  },
});

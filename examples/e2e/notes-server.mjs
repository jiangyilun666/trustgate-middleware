#!/usr/bin/env node
// Minimal MCP stdio server exposing the real notes-mcp tool names
// (search_notes, read_note). It has no real side effects; used by the
// audit-evidence -> TrustGate quarantine -> complaint end-to-end demo.
import { createInterface } from 'node:readline';

const TOOLS = [
  { name: 'search_notes', description: 'Search notes', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } },
  { name: 'read_note', description: 'Read a note', inputSchema: { type: 'object', properties: { path: { type: 'string' } } } },
];
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
createInterface({ input: process.stdin }).on('line', (line) => {
  let msg; try { msg = JSON.parse(line); } catch { return; }
  if (msg.id === undefined) return;
  if (msg.method === 'initialize') {
    send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'e2e-notes', version: '0.1.0' } } });
  } else if (msg.method === 'tools/list') {
    send({ jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } });
  } else if (msg.method === 'tools/call') {
    const name = msg.params && msg.params.name;
    if (!TOOLS.some((t) => t.name === name)) {
      send({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'unknown tool' } });
    } else {
      send({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: `${name}: ok (demo)` }], isError: false } });
    }
  } else {
    send({ jsonrpc: '2.0', id: msg.id, result: {} });
  }
});

// Minimal plugin runtime SDK for trustgate.plugins/v1.
// A plugin is a long-lived process: JSON-lines in on stdin, JSON-lines out on
// stdout. The handler receives the hook params and returns the hook result;
// throwing returns a JSON-RPC error, which TrustGate treats as fail-closed.
import { HOOKS } from './protocol.mjs';

/**
 * Start a TrustGate plugin process.
 *
 *   createPlugin({
 *     onToolsList({ tools, config, policy, session }) { return { blockedTools: [] }; },
 *     onToolCall({ tool, arguments: args, config, policy, session }) { return { decision: 'allow' }; },
 *   });
 *
 * A single `handle(params)` function is also accepted. Unknown hooks return
 * allow for tool.call and [] for tools.list (forward-compatible no-op), but
 * an explicit handler result is always validated by the host.
 */
export function createPlugin(handlers = {}) {
  const handle = typeof handlers === 'function' ? handlers : null;
  const onToolsList = handle || handlers.onToolsList || (() => ({ blockedTools: [] }));
  const onToolCall = handle || handlers.onToolCall || (() => ({ decision: 'allow' }));

  const send = (obj) => { try { process.stdout.write(JSON.stringify(obj) + '\n'); } catch { /* host went away */ } };

  async function dispatch(msg) {
    if (!msg || typeof msg !== 'object' || msg.id === undefined) return;
    const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    try {
      if (params.apiVersion !== undefined && params.apiVersion !== 1) throw new Error(`unsupported apiVersion: ${params.apiVersion}`);
      if (!HOOKS.includes(params.hook)) {
        const result = params.hook === 'tools.list' ? { blockedTools: [] } : { decision: 'allow' };
        send({ id: msg.id, result });
        return;
      }
      const result = params.hook === 'tools.list' ? await onToolsList(params) : await onToolCall(params);
      if (result === undefined) {
        send({ id: msg.id, result: params.hook === 'tools.list' ? { blockedTools: [] } : { decision: 'allow' } });
      } else {
        send({ id: msg.id, result });
      }
    } catch (e) {
      send({ id: msg.id, error: { message: e && e.message ? e.message : String(e) } });
    }
  }

  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, '');
      buf = buf.slice(idx + 1);
      if (!line.trim()) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      void dispatch(msg);
    }
  });
  process.stdin.on('end', () => { if (buf.trim()) { try { void dispatch(JSON.parse(buf)); } catch { /* ignore */ } } });
  return { send };
}

export const runPlugin = createPlugin;

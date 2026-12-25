// Minimal no-op observer: demonstrates the smallest useful plugin.
// Config: { blockTools?: string[], denyTools?: string[], escalateTools?: string[] }
import { createPlugin } from '../../src/plugin.mjs';

createPlugin({
  onToolsList({ config = {} }) { return { blockedTools: Array.isArray(config.blockTools) ? config.blockTools : [] }; },
  onToolCall({ tool = {}, config = {} }) {
    const name = tool.name || '';
    if (Array.isArray(config.denyTools) && config.denyTools.includes(name)) return { decision: 'deny', reason: 'denied by observer example' };
    if (Array.isArray(config.escalateTools) && config.escalateTools.includes(name)) return { decision: 'approval_required', reason: 'approval required by observer example' };
    return { decision: 'allow' };
  },
});

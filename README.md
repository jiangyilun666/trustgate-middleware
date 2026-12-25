# trustgate-middleware

**Plugin SDK, reference plugins and independent conformance runner for TrustGate MCP plugin API v1.**

[![CI](https://github.com/jiangyilun666/trustgate-middleware/actions/workflows/ci.yml/badge.svg)](https://github.com/jiangyilun666/trustgate-middleware/actions/workflows/ci.yml)
[![version](https://img.shields.io/badge/version-v0.1.1-ffd9a3?style=flat-square)](CHANGELOG.md)
[![license](https://img.shields.io/badge/license-MIT-9fe6ff?style=flat-square)](LICENSE)

> **Preview (0.1.1) — unaudited.** A plugin is **deployment trust**, not a sandbox.
> Read [TrustGate RFC-0001](https://github.com/jiangyilun666/trustgate/blob/main/RFC-0001-pluggable-middleware.md)
> before installing third-party plugins.

## What this is

TrustGate 0.5.0 adds an opt-in, out-of-process security middleware layer:
`trustgate wrap --plugin <manifest.json>`. This repository is the **author-side
kit** for that layer — it does not fork or duplicate TrustGate:

- **SDK** — implement a `trustgate.plugins/v1` plugin in a few lines.
- **Manifest builder** — computes `entryDigest`, validates fields, writes manifests.
- **Independent conformance runner** — spawns a plugin and checks the protocol
  without TrustGate installed.
- **Reference plugins** — `audit-gate` (enforce a real
  `mcp-tool-poisoning-audit.evidence/v1` quarantine for the real `notes-mcp`
  tools `search_notes` / `read_note`; fail-closed) and `observer`.
- **Real end-to-end demo** — `examples/e2e/` wires **audit evidence → audit-gate
  quarantine → TrustGate layer 7 → signed TrustGate evidence → complaint draft**
  with a minimal notes MCP server (`search_notes`, `read_note`), a failing
  `notes-mcp-pro` pack (both tools blocked) and a passing `notes-mcp` pack
  (both tools allowed). Two integration tests run the real gateway + Node/Python
  verifiers when a TrustGate checkout exists (auto-skip in standalone CI).

## Quick start

```bash
git clone https://github.com/jiangyilun666/trustgate-middleware.git
cd trustgate-middleware
node --test                                        # standalone tests
node bin/trustgate-middleware.mjs conformance \
  --manifest examples/audit-gate/manifest.json --json
```

Run the real end-to-end integration (requires a TrustGate checkout at
`../trustgate`, or `TRUSTGATE_DIR=/path/to/trustgate`):

```bash
node --test test/integration.test.mjs
# e2e: notes-mcp-pro evidence -> quarantine search_notes/read_note -> PLUGIN_BLOCKED
#      notes-mcp pass evidence  -> tools allowed -> Node + Python verify
```

With TrustGate:

```bash
trustgate wrap --policy policies/agent-default.json \
  --plugin /path/to/trustgate-middleware/examples/audit-gate/manifest.json \
  --key keys/issuer.key.json -- node my-mcp-server.mjs
```

The `audit-gate` example reads the vendored real `notes-mcp-pro` evidence
(`examples/audit-gate/evidence/notes-mcp-pro/evidence.json`) and blocks
`search_notes` and `read_note` (hides both from `tools/list`, denies calls at
layer 7). With the passing `notes-mcp` evidence (via `--plugin-config`), both
tools are allowed. Missing/invalid evidence fails closed. A plugin can only
**block** or **require approval**; the base deny always wins.
See [`examples/e2e/README.md`](examples/e2e/README.md) for the full
audit-evidence → TrustGate quarantine → complaint-draft chain and provenance.

## SDK in 20 lines

```js
import { createPlugin } from 'trustgate-middleware/plugin';

createPlugin({
  onToolsList({ tools, config }) {
    return { blockedTools: config.blockTools || [] };
  },
  onToolCall({ tool, arguments: args, config }) {
    if (config.denyTools?.includes(tool.name)) return { decision: 'deny', reason: 'policy' };
    return { decision: 'allow' };
  },
});
```

Build a manifest:

```js
import { buildManifest, writeManifest } from 'trustgate-middleware/manifest';
writeManifest(buildManifest({
  name: 'my-plugin', version: '0.1.0', entryFile: './plugin.mjs',
  out: './manifest.json', capabilities: ['tools:read'], config: {},
}), './manifest.json');
```

Or from the CLI:

```bash
trustgate-middleware manifest --name my-plugin --entry ./plugin.mjs \
  --capabilities tools:read --out ./manifest.json
```

## Protocol and evidence

The full protocol is in [PROTOCOL.md](PROTOCOL.md) (normative summary) and
TrustGate RFC-0001. Key points:

- **Capabilities:** `tools:read` (tool metadata), `args:read` (call arguments).
  No result hook, no policy raw rules, no approval keys in v1.
- **Fail-closed:** invalid manifest/digest aborts startup; timeout, crash or
  malformed response → `PLUGIN_FAILED` deny (`tools/list` returns an error, no
  tools). `failMode: "open"` is rejected.
- **Monotonic:** plugins can only block or escalate; base deny wins; plugin
  calls are skipped on base deny and `receipt.plugins` is `[]`.
- **Evidence:** manifest + config digests, every verdict and `tools/list`
  quarantine are inside signed evidence. Verifiers recompute digests and replay
  recorded verdict composition — **they do not re-execute plugins**. Plugin truth
  is deployment trust; use the plugin's own evidence (e.g. the audit attestation)
  if you need independent verification.
- **Trust boundary:** same as a policy file or the wrapped server command. Use
  minimal capabilities, review third-party plugins, never put secrets in config.

## Repository layout

```
src/protocol.mjs        constants + manifest/result validators (zero deps)
src/plugin.mjs          createPlugin() runtime SDK
src/manifest.mjs        manifest builder + entryDigest verification
src/conformance.mjs     independent conformance harness
bin/trustgate-middleware.mjs   CLI: conformance / manifest
examples/audit-gate/    real notes-mcp evidence → quarantine plugin (fail-closed)
examples/audit-gate/evidence/  vendored real audit packs (notes-mcp pass, notes-mcp-pro fail)
examples/e2e/           notes MCP server + policy + end-to-end tests
examples/observer/      minimal example plugin
security/               pinned local scanner toolchain (semgrep/gitleaks/trivy/osv)
SECURITY-REPORT.md      security baseline self-assessment (not a third-party audit)
test/plugin.test.mjs    standalone tests
test/integration.test.mjs  real TrustGate integration (auto-skips)
PROTOCOL.md             trustgate.plugins/v1 reference
```

## Limits

- Plugin API v1 is experimental and preview; no hot reload; no remote plugins.
- No sandbox for plugins; no `result:read`/`result:redact` hook yet.
- The conformance harness checks protocol/shape, not the correctness of your
  policy logic; add your own tests (as this repo does for the examples).
- `audit-gate` enforces a **quarantine list** from an evidence file; it does not
  itself run the audit. Generate evidence with `mcp-tool-poisoning-audit`.
  The vendored evidence is real output but the target samples are synthetic and
  static-only; the complaint draft is a draft requiring human review.
- TrustGate and this repo are unaudited previews; no SLA.

## License

MIT — see [LICENSE](LICENSE).

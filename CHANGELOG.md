## 0.1.2 — 2026-12-25

- **npm name collision notice**: npm `trustgate-middleware@1.0.0` belongs to a
  third-party project (`open-biz/trustgate`, maintainer `routerteam`,
  published 2026-04-04); it is unrelated to this repo / TrustGate / ATS. This
  repo is **not** published to npm; only GitHub Release + source distribution.
- `package.json` set `"private": true` to prevent accidental publication under
  the occupied name. Future npm publication would use a separate scope/name
  (e.g. `@aetherj/trustgate-middleware`, pending scope ownership/credentials),
  never the occupied `trustgate-middleware`. README import examples now use
  repo-relative paths instead of assuming an npm package; `NOTICE.md` added.
- No runtime/code behaviour change; 8 tests unchanged. Release v0.1.2 is signed
  with the same release key; tarball/manifest hashes refreshed.

## 0.1.1 — 2026-12-25

- **Real notes-mcp end-to-end**: default `audit-gate` config now points at the
  vendored real `notes-mcp-pro` audit evidence (quarantines `search_notes`,
  `read_note`); `examples/e2e/` adds a minimal notes MCP server, policy, and
  two real TrustGate integration tests (fail pack → tools hidden + `PLUGIN_BLOCKED`;
  pass pack via `--plugin-config` → tools allowed; Node + Python verifiers).
- **Security baseline**: branch protection (test check, PR review, conversation
  resolution), PVR, vulnerability alerts, automated security fixes, secret
  scanning + push protection, CodeQL default setup, gitleaks/semgrep/trivy/osv
  scan workflow + pinned toolchain, `SECURITY-REPORT.md`.
- **Release provenance**: v0.1.1 release includes a reproducible tarball,
  `SHA256SUMS`, a signed `release-manifest.json` (Ed25519), public key and
  verification instructions.
- Tests: 6 standalone + 2 real E2E (auto-skip without TrustGate). No runtime
  deps; Node >= 22.18.

# Changelog

## 0.1.0 — 2026-12-25

- Initial release: plugin SDK (`createPlugin`), protocol constants/validators,
  manifest builder + entry digest verification, and an independent conformance
  runner for TrustGate plugin API `trustgate.plugins/v1` (see TrustGate RFC-0001).
- Reference plugins: `examples/audit-gate` (enforces
  `mcp-tool-poisoning-audit.evidence/v1` quarantine; fail-closed when evidence is
  missing/invalid) and `examples/observer` (minimal allow/deny/escalate example).
- Optional real integration test runs TrustGate from `../trustgate` (or
  `TRUSTGATE_DIR`); skipped when no TrustGate checkout is present.
- Zero runtime dependencies; Node >= 22.18.

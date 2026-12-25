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

# End-to-end: audit evidence → TrustGate quarantine → complaint draft

This is the narrow, honest chain:

1. **Audit** — `mcp-tool-poisoning-audit` protocol v1 runs the real
   `agent-supply 1.0.0` engine (static; never executes the target) on the
   synthetic `notes-mcp-pro` sample and writes a signed evidence pack. The
   vendored pack is in `../audit-gate/evidence/notes-mcp-pro/`:
   - `evidence.json` (`mcp-tool-poisoning-audit.evidence/v1`), raw artifacts,
     signed attestation; `quarantine: [search_notes, read_note]`
   - `dossier.md` (human report) and `complaint.md` (platform-ready draft)
   - `../audit-gate/evidence/notes-mcp/` is the passing control (`quarantine: []`).
   Provenance: `mcp-tool-poisoning-audit` commit `ce5b925`; verify with the audit
   repo's independent verifier (see `../audit-gate/evidence/PROVENANCE.md`).
2. **Plugin** — `examples/audit-gate` reads the evidence and (fail-closed when
   the evidence is missing/invalid) returns `blockedTools` for `tools.list` and
   `deny` for `tool.call` on those names.
3. **TrustGate** — `examples/e2e/policy.notes.json` allows `search_notes` and
   `read_note` with a low-risk policy. With the failing evidence pack:
   - `tools/list` → `[]` (both tools hidden from the client)
   - `tools/call search_notes` → `PLUGIN_BLOCKED` (layer 7, not forwarded)
   - TrustGate evidence records `plugins.toolsList`, `receipt.plugins` and is
     verified by Node + Python verifiers.
   With `--plugin-config` pointing at the passing `notes-mcp` evidence:
   - `tools/list` → `[read_note, search_notes]`
   - `tools/call search_notes` → allowed; receipt plugin verdict `allow`.
4. **Complaint** — the audit `complaint.md` draft (object, snapshot digest,
   facts, quarantine list, requested action, reproduction, right-of-reply,
   limits) is the human-facing artifact. It is a **draft**, not a legal
   determination; high-severity findings need human review before submission.

Run the real tests (requires a TrustGate checkout at `../trustgate` or
`TRUSTGATE_DIR`; skipped in standalone CI):

```bash
node --test test/integration.test.mjs
```

Limits: the target samples are synthetic; the audit is static; TrustGate does
not re-run the external plugin in verification (it replays the recorded
verdict composition and binds manifest/config digests); plugin runs are
deployment trust, not a sandbox. The pass/fail packs are signed with the audit
repo's demo key — production requires HSM/KMS and independent review.

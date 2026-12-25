# Audit evidence provenance

These evidence packs were produced by the real `mcp-tool-poisoning-audit` reference
implementation (`tools/reference_audit.py`, protocol `mcp-audit/v1`) in
[`mcp-tool-poisoning-audit`](https://github.com/jiangyilun666/mcp-tool-poisoning-audit)
(audit repo commit `ce5b925`, protocol v1) using `agent-supply 1.0.0`.

- `notes-mcp/` — pass, `quarantine: []`, signed attestation verified.
- `notes-mcp-pro/` — fail, 4 errors, `quarantine: [search_notes, read_note]`,
  signed attestation verified. Contains `dossier.md` and `complaint.md`.

Copies are vendored so the `audit-gate` example can run without the Python
engine. Verify with the audit repo's independent verifier:

```bash
AGENT_SUPPLY_SRC=../agent-supply/src python ../mcp-tool-poisoning-audit/tools/verify_evidence.py \
  --evidence examples/audit-gate/evidence/notes-mcp-pro/evidence.json \
  --snapshot ../mcp-tool-poisoning-audit/samples/notes-mcp-pro \
  --public-key ../mcp-tool-poisoning-audit/results/keys/demo.pub --json
```

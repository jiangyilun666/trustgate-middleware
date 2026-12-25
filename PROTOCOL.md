# trustgate.plugins/v1 — plugin protocol (normative)

This document is the standalone protocol reference for plugin authors. The
authoritative design and threat model are in
[TrustGate RFC-0001](https://github.com/jiangyilun666/trustgate/blob/main/RFC-0001-pluggable-middleware.md).

## 1. Process model

- TrustGate starts one process per manifest (no shell): `command[0] ...command.slice(1)`.
- `cwd` is the manifest directory; environment is minimal (PATH/TEMP/HOME/SYSTEMROOT).
- stdin/stdout are JSON-lines; stderr is captured (not MCP output).
- TrustGate sends requests `{ "id": <int>, "method": "evaluate", "params": {...} }`.
- Plugin replies `{ "id": <int>, "result": {...} }` or `{ "id": <int>, "error": {"message": "..."} }`.
- Response lines are capped at 512 KiB. Timeouts (manifest `timeoutMs`, default 1500 ms) and
  malformed output are failures; the host kills the plugin and fails the hook closed.

## 2. Manifest

See `protocol.mjs` `validateManifest` and RFC §4. Required fields:
`apiVersion: 1`, `name`, `version`, `entry`, `entryDigest`, `command`,
`capabilities` (subset of `tools:read`, `args:read`), optional `timeoutMs`,
`failMode` (only `"closed"` accepted), `config` (JSON object; stored in
evidence — **do not put secrets here**), optional `description`.

`entry` must stay inside the manifest directory; `entryDigest` is SHA-256 of the
entry file bytes and is checked before the process starts.

## 3. Hook `tools.list`

Request params:
```json
{
  "apiVersion": 1, "hook": "tools.list",
  "policy": {"name": "...", "digest": "<sha256>"},
  "session": {"id": "<32 hex>"},
  "config": {},
  "tools": [ /* full upstream tool objects only if capabilities has "tools:read" */ ]
}
```
Result: `{"blockedTools": ["tool-name"], "reason": "optional"}`.
Blocked names are unioned across plugins and removed from the response before
`exposeOnlyListed` filtering and before the built-in guard meta tool is appended.
Any failure returns a JSON-RPC `TRUSTGATE_ERROR` with `code: "PLUGIN_FAILED"` and
**no tools** (fail-closed).

## 4. Hook `tool.call`

Request params:
```json
{
  "apiVersion": 1, "hook": "tool.call",
  "policy": {"name": "...", "digest": "<sha256>"},
  "session": {"id": "<32 hex>"},
  "config": {},
  "tool": {"name": "..."},
  "arguments": { /* only if capabilities has "args:read" */ }
}
```
Result: `{"decision": "allow" | "deny" | "approval_required", "reason": "optional"}`.
Missing `decision` means `allow`; unknown values are protocol failures. The hook
is invoked only when the base decision (core six layers + optional guard) is
not deny. A deny becomes `PLUGIN_BLOCKED` (or `PLUGIN_FAILED` for host-side
failures) at layer 7; `approval_required` over a base allow becomes
`APPROVAL_REQUIRED` unless a valid signed approval bound to the exact
args+policy exists. `allow` never overrides a base deny.

## 5. Evidence

`evidence.plugins` = `{format:"trustgate.plugins/v1", plugins:[{manifest,
manifestDigest, entryDigest, config, configDigest}], toolsList:[...]}`.
`receipt.plugins` is an array of `{name, decision, code, reason?}` in manifest
order (empty when the base decision was deny and plugins were not invoked).
Verifiers recompute manifest/config digests and replay recorded verdict
composition; they do not re-execute plugins. Plugin truth is deployment trust.

## 6. Conformance

```
trustgate-middleware conformance --manifest <manifest.json> [--json]
```

Checks manifest/entry digest, spawns the plugin, calls `tools.list` and
`tool.call`, validates result shapes, and returns a machine-readable report.

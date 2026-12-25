# Security policy

- Report vulnerabilities privately via GitHub Security Advisories on this repository
  (or `3688079239@qq.com` with subject starting `SECURITY`). Do not open a public
  issue for an unpatched vulnerability.
- Scope: the SDK, manifest builder, conformance harness and example plugins.
  Plugin runs are **deployment trust**; a malicious plugin is equivalent to a
  malicious local policy file or wrapped MCP server. Do not install plugins you
  have not reviewed.
- Never put secrets in `manifest.config` or `--plugin-config`: effective config
  is included in signed evidence and passed to the plugin process.
- Plugin API v1 is a preview (0.1.0), unaudited. Support is best-effort, no SLA.
- Supported version: latest 0.1.x line.
- **npm name collision:** the npm package `trustgate-middleware` is a third-party project (`open-biz/trustgate`), not this repository. This repo is not published to npm; `package.json` is `private: true`. Use GitHub Release/source. See `NOTICE.md`.

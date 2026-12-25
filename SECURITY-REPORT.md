# Security Baseline — `trustgate-middleware` v0.1.1 (self-assessment)

**Status:** automated baseline + self-assessment, **not** a third-party audit,
penetration test or certification. Date: 2026-12-25.

## Controls configured

| Control | State | Notes |
|---|---|---|
| Branch protection (`main`) | enabled | required status check `test` (CI), 1 approving review, dismiss stale reviews, conversation resolution, no force-push/delete; `enforce_admins=false` (owner admin bypass retained) |
| Private vulnerability reporting (PVR) | enabled | GitHub Security Advisories; fallback email in `SECURITY.md` |
| Vulnerability alerts / Dependabot security updates | enabled | `dependabot.yml` (github-actions, weekly) |
| Secret scanning + push protection | enabled | GitHub secret scanning |
| CodeQL default setup | configured | languages `javascript-typescript`; default query suite |
| OpenSSF Scorecard | workflow enabled | `scorecard.yml` |
| Local scan workflow | enabled | `security/security.yml`: pinned semgrep 1.190.0, gitleaks 8.30.1, trivy 0.77.0, osv-scanner 2.8.0 (installer checks SHA-256); artifacts retained 14 days |

## Scope and limitations

- The scanner workflow is a **tool run**, not a security audit. Triage and
  false-positive review are manual (see `security/out` artifacts in Actions).
- The package has **zero runtime dependencies**; the scanner workflow still
  checks repo contents and workflow/action configuration. `osv-scanner` may
  report no lockfile / exit non-zero; `security/reproduce.sh` records status
  per tool rather than masking it.
- Branch protection allows the owner to merge as admin (`enforce_admins=false`),
  mirroring the other repos; this means required approvals are a process
  control, not an immutable guarantee. Do not treat it as a separation of duties.
- Plugin code runs with **deployment trust** (not a sandbox); see README /
  RFC-0001. `args:read` exposes full arguments; never store secrets in config.
- The reference `audit-gate` plugin enforces a **quarantine list** from a
  vendored signed audit evidence pack; the audit samples are synthetic and
  static-only. The complaint draft requires human review.
- Release signing (v0.1.1+) uses an Ed25519 key whose public key is published
  in the release assets and `release/release.pub.json`; the private key is held
  outside the repository. Key custody is the maintainer's; no HSM/KMS yet.
  npm publication/provenance is **not** configured (GitHub Release only).
- Version 0.1.x is preview, unaudited, no SLA.

## How to reproduce

```bash
node --test                       # standalone tests
node --test test/integration.test.mjs   # real TrustGate E2E (requires ../trustgate)
bash security/reproduce.sh --install    # Linux x86_64; installs pinned tools & scans
```

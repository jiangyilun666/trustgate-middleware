# Name & distribution notice (npm)

## `trustgate-middleware` on npm is NOT this project

The npm package **`trustgate-middleware`** (`1.0.0`, published 2026-04-04) is an
unrelated third-party project maintained by `routerteam`:

- repository: `https://github.com/open-biz/trustgate`
- description: "The trust layer for the agent economy — classify, score, and price every AI agent request"
- npm: `https://www.npmjs.com/package/trustgate-middleware`

It is **not** affiliated with this repository, **TrustGate** (`jiangyilun666/trustgate`),
**ATS** (Agent Trust Stack), or **Aether.J**. Installing that package will not
install this SDK, and issues/security reports for it should go to its own
maintainers.

## How this project is distributed

- **GitHub Release** — signed tarball, `SHA256SUMS`, Ed25519 `release-manifest.json`
  + signature, `release.pub.json`; source on `main`.
- **Not published to npm.** `package.json` is `"private": true`; `npm pack` is
  used only to build the GitHub Release tarball. Do **not** run
  `npm install trustgate-middleware` expecting this project.

## Future npm publication

If this project is ever published to npm, it will use a **different name or a
scope** owned by the maintainer — for example `@aetherj/trustgate-middleware`
pending confirmation that the scope is owned and publish credentials are
available. It will **not** attempt to use the occupied `trustgate-middleware`
name. Although the unscoped npm name `trustgate` was reported empty as of
2026-12-25, this repository does not claim or publish under it (the TrustGate
core naming is a separate decision).

## Scope / similarity note

The third-party package's description references agent-economy payments /
pricing, which is adjacent to the ATS `agent-deal` settlement work. There is no
code, ownership, or endorsement relationship; this notice exists so users and
automated search do not conflate the two. If you believe content or names are
confusing, open an issue in this repository (or report to npm per its policy);
we will not make legal claims of trademark ownership here.

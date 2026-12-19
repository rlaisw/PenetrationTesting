# Live Install (feature 002)

This directory documents installing the pinned real packages:

- **Cybermes** — Go MCP stdio child, offline knowledge tools only.
- **Strix** — headless CLI, pinned `strix-agent`, own Docker sandbox.
- **ARTEX** — pinned GHCR compose, loopback API `:8787/:8788`, turbo OFF.

Artifacts: `install/manifest.json` (pins/checksums) and
`install/readiness.json` (verdict). Both are host-local and gitignored; use
`install/manifest.example.json` as the template.

See the feature docs:

- `install.md` — step-by-step install and readiness.
- `identity.md` — Entra + secret rotation.
- `dify-live.md` — connecting the “Penetration Testing” Dify app.
- `licenses.md` — package licenses.

Live mode is refused unless `install/readiness.json` says `ready`.

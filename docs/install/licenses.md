# Package Licenses

| Component | License | Notes |
|---|---|---|
| Cybermes (`Zyrexnn/Cybermes`) | Apache-2.0 | Go MCP binary; offline knowledge tools |
| Strix (`usestrix/strix`) | Apache-2.0 | CLI + Docker sandbox |
| ARTEX (`BaaRai/ARTEX`, GHCR images) | AGPL-3.0 | Self-hosted; network use may trigger AGPL obligations |
| PostgreSQL 16 Alpine image | PostgreSQL License | ARTEX internal only |

Keep the pinned revisions/digests in `install/manifest.json`; re-check license
obligations when upgrading ARTEX (AGPL) or changing deployment exposure.

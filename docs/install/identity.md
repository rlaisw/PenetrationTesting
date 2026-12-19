# Identity and Secrets (Live Install)

Reuse the feature-001 Entra setup and production guards.

1. Register the Entra app; set `AUTH_MODE=entra`, tenant/client/secret, redirect URI.
2. Rotate secrets with `scripts/install/rotate-secrets.sh` (writes a mode-600 file;
   move the values into the host secret store and delete the file).
3. Provide package secrets by reference only:
   - `STRIX_LLM`, `LLM_API_KEY` (Strix)
   - `ARTEX_TOKEN` (ARTEX service account)
4. Production refuses fake auth, development defaults, or missing Entra values.
5. Revocation remains config-based: edit `config/revoked-users.json`, restart the
   Gateway, confirm 403 + audit on every route.

Never place these values in `install/manifest.json`, slug folders, logs, or the repo.

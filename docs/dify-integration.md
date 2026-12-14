# Dify Integration

The assistant uses the **existing** Dify app `Penetration Testing`
(`e46067e2-a05a-434d-a499-9142cf360790`, mode `advanced-chat`). This project does
not create, import, or replace a Dify app.

## Gateway → Dify

- Browser calls the Gateway `POST /chat` (session-authenticated).
- Gateway adds `user = <slug>` and injects conversation inputs:
  - `context_token` — 15-minute HMAC token `{slug, correlation_id, exp}`
  - `app_id` — the app id above
- Gateway forwards to `DIFY_BASE_URL/v1/chat-messages` with the app's Service API
  key (`DIFY_API_KEY`). The browser never sees the Dify key.

## Dify → Gateway (tools)

Configure HTTP tools in the chatflow with
`Authorization: Bearer {{context_token}}`:

| Tool | Endpoint | Purpose |
|---|---|---|
| submit_scope | `POST /intake/scope` | validate + store a scope and auto-approve |
| engagement_status | `GET /intake/status` | current scope version and run count |

The deterministic Gateway/Orchestrator still enforce every gate, so the chatflow
is UX only. Calling `/scopes` directly produces the same decisions.

## Conversation variables

- `context_token` is refreshed per chat request; do not store it long-term.
- The app's Service API key belongs in `DIFY_API_KEY`; never commit it.

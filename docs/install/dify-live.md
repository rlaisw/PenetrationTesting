# Dify Live Mode

The assistant uses the existing Dify app **Penetration Testing**
(`e46067e2-a05a-434d-a499-9142cf360790`, advanced-chat).

1. Export the app's service API key as `DIFY_API_KEY`; set `DIFY_MODE=live` and
   `DIFY_BASE_URL` (default `http://localhost`).
2. The Gateway proxies `/chat`, adds `user = <slug>` and a 15-minute context token,
   and forwards to `DIFY_BASE_URL/v1/chat-messages`.
3. Configure the chatflow HTTP tools to call the Gateway with
   `Authorization: Bearer {{context_token}}`:
   - `POST /intake/scope`
   - `GET /intake/status`
   - `GET /reports/:id/status`
4. The assistant stays UX-only; direct Gateway calls produce the same decisions.

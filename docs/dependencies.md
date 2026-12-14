# Dependencies

| Package | Role | Why |
|---|---|---|
| express | Gateway/Orchestrator HTTP | Minimal, matches the plan's Node services |
| ajv + ajv-formats | JSON Schema validation | Frozen contracts enforced at every boundary |
| canonicalize | RFC 8785 canonical JSON | Stable scope hashes and approval signatures |
| openid-client | Entra OIDC | Authorization-code flow without a session database |
| pino | Structured logs | JSON logs with redaction |
| react + react-dom | Browser UI | Small component surface for the pilot |
| vite | Browser dev/build | Fast static build |
| vitest | Unit/contract/integration | One runner, TS-native |
| supertest | API tests | In-process HTTP assertions |
| @playwright/test | E2E | Browser journeys and negative flows |
| json-schema-to-typescript | Contract types | Generated types prevent schema drift |
| eslint + typescript-eslint + prettier | Quality gates | Lint/format |
| concurrently | `npm run dev` | Runs the three apps together |

Runtime versions are pinned in `package-lock.json`. No dependency is used for
persistence, queueing, or metrics in the pilot.

# Research: Desktop Browser Control (spec 058)

**Date**: 2026-12-09 | Phase 0 output. All findings verified against this week's live evidence on a301-11120 / nmgl-6130 unless noted.

## R-1: What drives the user's browser — build new automation, or compose existing tools?

- **Decision**: Compose the existing remote WindowsMCP GUI primitives (Click / Type / WaitFor / Snapshot) through the Hermes agent lane, exactly as the proven desktop-followup path does for non-browser apps ("open notepad and type hello"). A new pure-sidecar gate (`hermes_browser_gate`) shapes and validates the intent; no new automation engine is built.
- **Rationale**: Every fleet client already runs these tools (verified live: `hermes mcp test WindowsMCP-<name>` lists Click/Type/Snapshot/WaitFor); the lane machinery (gate → identity resolution → consent-scoped agent turn → audit) is the established pattern (specs 029/034/053); zero new dependencies (Constitution III). The agent executes on the target machine through the per-client bridge with the machine-identity gate (spec 053) — the never-127.0.0.1 remote rule applies verbatim.
- **Alternatives considered**: (a) port Playwright to each client — rejected: new runtime per machine, and Playwright cannot attach to the user's own visible Chrome; (b) a dedicated sidecar keystroke protocol — rejected: duplicates WindowsMCP's tested GUI tools; (c) server-side-only with screen mirroring — rejected: not actually controlling the user's browser (the feature's point).

## R-2: How does read-back work from the visible page (the answer must match what the user watched)?

- **Decision**: Read back through the accessibility snapshot text of the browser window (the WindowsMCP Snapshot primitive), not screenshots/OCR.
- **Rationale**: Deterministic text (no OCR error budget), fast, and already proven in the mcp-action display/verification flows. The snapshot text of the page is the untrusted-data payload (FR-004): it informs answers, never actions. Reading from the user's real page also sidesteps the bot-challenge wall that the headless server lane intermittently hits (observed twice this week on Bing) — a real, visible Chrome is not challenged.
- **Alternatives considered**: screenshots + OCR (fragile, slow, adds an image pipeline); trusting the server lane's copy (dissonance: the answer could disagree with what the user is looking at — rejected by clarification answer A).

## R-3: Consent granularity and the 227-second lesson

- **Decision**: One per-turn desktop approval covering the turn's browser steps (the same consent envelope the launch lane uses), with the answer explicitly telling the user to keep hands off until the turn completes.
- **Rationale**: Live evidence this week: a consented launch took ~227 s because the consent wait kept resetting while the user was active; the launch that succeeded on a quiet desktop took ~26 s. Per-step approvals would multiply that friction; per-turn matches FR-002 and the existing USER_CONTROL envelope. Bounded consent retries; on exhaustion the honest deferral (already classified in the mcp_action fix) is relayed.
- **Alternatives considered**: per-step consent (rejected — friction), session-scoped consent (rejected — weakens the approval guarantee FR-002 requires; a future spec could add it if users complain, via an amendment).

## R-4: Typing reliability — the 2026-11-06 flakiness must not return

- **Decision**: Verify-before-and-after typing: (1) confirm the target field is focused via the accessibility snapshot before keystrokes; (2) after typing, verify the field's text via the same snapshot; (3) bounded retry (≤2 attempts total); (4) honest `browser-step-failed` with the step named if verification still fails. SC-006 (≥90% first-attempt landing across N≥10 live trials) is the measured gate.
- **Rationale**: The historical failure was blind keystrokes into a moving UI; snapshot verification turns each step into verify-act-verify, the same pattern that made mcp-action's read-backs trustworthy. The 90% bar is high enough to force the reliability work and honest enough to accept residual flakiness with honest reporting.
- **Alternatives considered": clipboard-paste instead of keystrokes (rejected for v1: different OS surface, harder to verify field-targeting; can be an implementation detail later if trials miss the bar).

## R-5: Downloads — where the file saved, honestly

- **Decision**: Trigger the download in the visible browser (Click on the user-named link/button), then read the browser's own download state (the download shelf/notification surfaced in the accessibility snapshot) for the save location; relay that state verbatim. The lane never opens/launches the downloaded file — launching stays with the separately gated launch lane (whose script/shortcut refusals apply).
- **Rationale**: The browser's own download state is the authoritative evidence (Constitution IV — no fabricated paths); snapshot text already carries it. Keeping launch separate preserves the launch lane's reviewed gates.
- **Alternatives considered**: filesystem polling for new files (rejected: invents a location the user didn't see; the browser's stated path is the honest source).

## R-6: Routing — which prompts take the desktop lane

- **Decision**: Amend the Dify routing rule (the same clause spec 058's compound amendment touched): a prompt that names the user's browser and asks it to ACT visibly (open/type/click/navigate/download on my screen) routes to the desktop lane; a pure information request keeps the fast server-side lanes; when desktop control is unavailable, the refusal offers the server-side fallback (FR-009). The desktop lane answer annotates where each part ran.
- **Rationale**: Both lanes now have distinct, honest jobs; phrasing disambiguates; the untrusted-content law and never-127.0.0.1 rules carry over untouched. This is the pattern the compound fix already proved in production (Chrome launched + honest annotation, twice today).
- **Alternatives considered**: always-desktop for every browser mention (rejected: pure info prompts would inherit consent friction and slowness); a user settings toggle (rejected for v1: phrasing already disambiguates; YAGNI).

## R-7: Error-handling taxonomy (explicit — requested in the plan input)

- **Decision**: Reuse the proven honest-envelope family and add browser-specific codes: `windows-mcp-control-unavailable` (locked desktop; + server-lane fallback offer), `consent-not-granted` (declined/timeout), the machine-named identity refusal (spec 053), `secret-field-refused`, `browser-step-failed` (verified step named), `download-failed` (browser state relayed), injection-refused-and-reported (FR-004), plus the standing transport-error and stop rules (no in-turn retry; completed steps named). Raw exceptions never escape the tool boundary (the Illegal-header lesson from spec 058's predecessor fix, applied here at design time).
- **Rationale**: Every envelope already has a proven classification path and test pattern from this week's fixes; new codes follow the same ProfileError-style honest taxonomy. The full condition matrix lands in the Test Plan (plan.md) and is the SC-005 gate.
- **Alternatives considered**: generic "browser-control failed" envelopes (rejected — the misleading-"host transport failed" lesson; each condition must name its own remedy).

## Unresolved items

None — all Technical Context unknowns resolved; no NEEDS CLARIFICATION remains.

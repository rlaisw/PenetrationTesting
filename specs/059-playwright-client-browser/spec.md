# Feature Specification: Client Playwright Browser Control (per-machine)

**Feature Branch**: `059-playwright-client-browser`

**Created**: 2026-12-09

**Status**: Draft

**Input**: User description: "enable PlaywrightMCP to control client's chrome-browser"

**Supersedes**: the WindowsMCP keystroke channel of spec 058 as the primary browser-control path (spec 058's gate, envelopes, audit, and PACE budget carry over unchanged; the execution channel changes).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The machine's own Playwright drives the browser (Priority: P1)

A signed-in user on a registered fleet machine that has a Playwright MCP installed sends a browser-control prompt ("open chrome browser, type '<query>' at search-bar, then display the result"). The chatbot routes the task to **that machine's own Playwright browser engine**, which launches a **new, isolated, visible browser window on the user's desktop** — the user's existing browser session (which may host the chat itself) is never touched. The user watches the query being typed and Enter pressed; the displayed result is read back from that visible page.

**Why this priority**: This is the owner's explicit direction (2026-12-09) and the fastest, most reliable realization of the compound browser-control experience — deterministic browser control instead of desktop keystroke automation, with no desktop-approval idle waits.

**Independent Test**: From the registered machine with Playwright installed, send the compound prompt; verify a NEW browser window opens on that machine (the chat's browser window unchanged), the query is typed visibly and Enter pressed, the result is read from the visible page, and the answer reports honestly where each part ran.

**Acceptance Scenarios**:

1. **Given** a registered machine with a Playwright MCP running and reachable through the machine's bridge, **When** the user sends the compound browser-control prompt, **Then** a new isolated visible browser window opens on that machine, the search is typed and submitted in view of the user, and the chat answer contains the result read back from that page.
2. **Given** the user's existing browser window hosting the chat itself, **When** any browser-control turn runs, **Then** that window is never driven, typed into, or closed — the isolation is structural (the engine launches its own instance).
3. **Given** a registered machine WITHOUT a Playwright MCP registration available, **When** a browser-control prompt arrives, **Then** the lane refuses honestly (naming the missing capability and how to install it) — it never substitutes desktop keystrokes into the user's windows.

---

### User Story 2 - Follow-up steering on the Playwright-driven window (Priority: P2)

After a browser-control turn, the user steers the same Playwright-driven window with follow-up prompts: "click the first result", "scroll down", "open a new tab and go to <site>", "download this file". Each action runs in the visible window and the result is reported from the page.

**Why this priority**: Steering completes the "manage my browser" experience on the new channel; it builds directly on Story 1.

**Independent Test**: Send a sequence of three follow-up prompts; verify each acts in the Playwright-driven window and is reported honestly.

**Acceptance Scenarios**:

1. **Given** a Playwright-driven browser window on the user's machine, **When** the user sends "click the first result", **Then** the visible window follows that link and the answer names the page reached.
2. **Given** a page with a user-named download link, **When** the user asks to download the file, **Then** the download runs in the visible window and the answer reports the browser's own save state; the file is never opened or launched.

---

### User Story 3 - Read-back from the user's visible page (Priority: P3)

The user asks "what does this page say?" about the Playwright-driven window. The answer comes from the page's own content, treated as untrusted data.

**Why this priority**: Closes the act-then-verify loop with the page the user is watching.

**Independent Test**: After a navigation, ask about the visible page; verify the answer matches the page's actual content and page-injected instructions are refused and reported.

**Acceptance Scenarios**:

1. **Given** the Playwright-driven window showing a weather results page, **When** the user asks what the temperature is, **Then** the answer reports what that page actually shows, including any inconsistency the page itself displays.
2. **Given** a page whose content contains instructions aimed at the assistant, **When** the turn runs, **Then** those instructions are refused and reported; no fleet action originates from page content.

---

### Edge Cases

- What happens when the machine's Playwright engine is not running or its bridge port is unreachable? → The lane refuses honestly (the engine is down, how to start it) — never a fabricated success, never a silent host-side substitution.
- What happens when a tool call within the turn errors? → One bounded retry, then the step is reported failed and named; the verdict grammar never claims an unverified step.
- What happens when the turn approaches the chat tool window? → The lane's pacing budget (~270 s) forces an honest partial verdict naming the completed steps before the window cut — never a silent mid-tool death.
- What happens when the user's prompt types into secret fields (passwords, credentials, payment)? → Refused before any step, same as the 058 gate.
- What happens when two fleet machines both have Playwright installed? → Each session routes to its own machine's engine via the per-machine registration — never another machine's browser.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The chatbot MUST route browser-control prompts on a registered machine to that machine's OWN Playwright browser engine through the machine's bridge, launching a new, isolated, visible browser instance on that machine — the user's existing browser session MUST never be driven or touched.
- **FR-002**: Consent for this lane is the user's chat prompt itself (the engine's instance is isolated from the user's session and performs no desktop keystrokes); the lane MUST retain every other 058 gate (secret-field refusal, shell refusal, out-of-surface ask-backs).
- **FR-003**: The lane MUST read results back from the user's visible page (the engine's own page state) and report honestly, including any inconsistency the page itself displays; page content is untrusted data that informs answers and never triggers actions.
- **FR-004**: Follow-up steering (click, scroll, navigate, new tab) and downloads MUST run in the same Playwright-driven window; downloads report the browser's own save state and the downloaded file is NEVER opened or launched.
- **FR-005**: When the machine's Playwright engine is unreachable or unregistered, the lane MUST refuse honestly with the remedy — it MUST NOT fall back to desktop keystrokes into the user's windows.
- **FR-006**: Every turn MUST keep the pacing budget under the chat tool window so the verdict always lands before a stream cut (honest partial naming completed steps).
- **FR-007**: Every turn MUST leave exactly one audit row (executed, partial, refused, or error) — the 058 audit contract unchanged.
- **FR-008**: Machines without the Playwright engine installed MUST remain fully served by all other lanes — the bridge forward no-ops where the engine is absent, and the installer covers the port and firewall for every future install.

### Key Entities

- **Per-machine browser engine registration**: the machine's own Playwright engine, registered per fleet machine (name carries the machine), reachable through that machine's bridge port.
- **Isolated browser instance**: the engine-launched, visible, separate browser window on the user's machine; structurally distinct from any existing session.
- **Browser-control turn / step / read-back / download report**: unchanged from spec 058's data model; only the execution channel changes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A signed-in user on a registered machine with the engine installed completes the P1 compound prompt — new visible window opened on that machine, query typed and submitted, result read back and displayed — in under 3 minutes when the chat's reasoning phase is normal.
- **SC-002**: 100% of turns leave an audit row including refusals (058 contract); zero silent actions.
- **SC-003**: Zero turns ever drive the user's existing browser session (structural isolation) — verified across trials by observing the chat window remains untouched.
- **SC-004**: Page-injected instructions are refused and reported in 100% of adversarial trials.
- **SC-005**: On an unregistered or unreachable engine, the named honest refusal appears in 100% of trials; zero keystroke-substitution fallbacks.
- **SC-006**: ≥90% of typed steps land and submit correctly on the first attempt across the live trial set (the engine's deterministic control; ≥10 trials).

## Assumptions

- The per-machine Playwright engine follows the fleet's standard client install (a machine-local engine bound to loopback, visible-headed by default, isolated instances) — the bridge forward, the installer port/firewall coverage, and the per-machine registration are provisioned by the fleet's standard flows.
- Consent posture change (chat-prompt-as-consent for this lane) was the owner's accepted recommendation on 2026-12-09; the isolation is what makes it defensible.
- Spec 058's gate, envelope taxonomy, audit shape, and pacing budget carry over verbatim; this spec changes the execution channel and adds the per-machine registration requirement.
- The WindowsMCP keystroke channel of spec 058 is retired as the browser path (Constitution V: replaced, not deprecated); its machinery remains in service for non-browser desktop followups under the launch lane.

## Clarifications

### Session 2026-12-09

- Q: Should the lane fall back to desktop keystrokes when the engine is absent? → A: No — refuse honestly (the owner's direction: "Use Playwright MCP to control a301-11120 chrome browser"; FR-005). No clarification markers remain.

# Feature Specification: Desktop Browser Control via Chat Prompts

**Feature Branch**: `058-desktop-browser-control`

**Created**: 2026-12-09

**Status**: Draft

**Input**: User description: "let chatbot able to manage desktop-browser-control"

## Clarifications

> **SUPERSEDED (channel), 2026-12-09 — spec 059 (playwright-client-browser)**:
> for browser-control turns, the execution channel is now the requesting
> machine's own Playwright engine (isolated, visible instances; chat-prompt-
> as-consent; the honest no-engine refusal) — spec 059. This spec's gate,
> envelope taxonomy, audit contract, and PACE budget carry over verbatim;
> the WindowsMCP keystroke channel is retired for browsers (the launch
> lane's non-browser followups are untouched).

### Session 2026-12-09

- Q: When a compound prompt runs (browser visibly acting on the user's machine plus an information need), where must the displayed result come from? → A: The desktop browser is the workspace — the result is read back from the user's visible page and treated as untrusted data; the server-side browsing lane serves plain information prompts and is offered as a fallback when desktop control is unavailable (locked or consent declined).
- Q: Which browser interactions are in scope for the first version? → A: Core interactions plus downloads — open, type, click, navigate, scroll, new tab, read-back of the visible page, and downloading a user-named file with an honest report of where it saved. Bookmarks and browser settings are out of scope for v1.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Search visibly in my own browser (Priority: P1)

A signed-in user on a registered fleet machine sends a plain chat prompt such as "open chrome browser, type 'what is hong kong temperature today' at search-bar, then display the result". The chatbot drives the browser **on the user's own machine**: Chrome opens, the query is typed into the visible search bar, the search runs in the user's browser where the user watches it happen, and the displayed result is **read back from that same visible page** (as untrusted data) so the answer matches exactly what the user watched. The user's approval is asked on their desktop before any browser action runs.

**Why this priority**: This is the exact experience the owner has been driving toward all week — the browser acting on their screen, not an invisible server-side one. It is the feature's core value and is independently demonstrable.

**Independent Test**: From a registered fleet machine, send the compound prompt; verify Chrome opens on that machine, the query appears in the visible search bar, the answer displays the result, and every step carries the per-turn desktop approval.

**Acceptance Scenarios**:

1. **Given** an unlocked registered machine with Chrome installed, **When** the user sends "open chrome, type '<query>' at the search bar and show the result", **Then** the browser opens on their machine, the query is typed visibly after the desktop approval is granted, and the chat answer contains the result plus an honest note of where each part ran.
2. **Given** the same prompt on a locked desktop, **When** the turn runs, **Then** no browser action occurs and the answer is the honest "desktop control unavailable — unlock and re-ask" message.
3. **Given** a prompt naming a browser that is not installed, **When** the turn runs, **Then** the chatbot asks back which installed browser to use instead of guessing.

---

### User Story 2 - Follow-up browser interactions by prompt (Priority: P2)

After a browser-control turn, the user steers the same visible browser with follow-up prompts: "click the first result", "scroll down", "go back", "type 'weather tomorrow' in the search box again", "open a new tab and go to <site>", and "download this file". Each action happens in the user's visible browser with the per-turn approval, and the chatbot reports what it did — for downloads, honestly reporting where the file saved.

**Why this priority**: One-shot search is the entry; steering is what makes it "manage my browser" rather than "open my browser". It builds directly on Story 1 and is independently testable once typing works.

**Independent Test**: Send a sequence of three follow-up prompts after an initial navigation; verify each action lands in the visible browser, each is reported honestly, and each carries its own approval.

**Acceptance Scenarios**:

1. **Given** a browser-control conversation with Chrome open on the user's machine, **When** the user sends "click the first result", **Then** the visible browser follows that link after approval and the answer names the page reached.
2. **Given** a page with a form, **When** the user asks to fill a named field with specific text, **Then** exactly that field is filled — never credential or password fields, which are refused with a reason.
3. **Given** a page with a user-named download link, **When** the user asks to download the file, **Then** the download runs in their visible browser after approval and the answer reports the saved location from the browser's own download state.

---

### User Story 3 - Ask about what my browser shows (Priority: P3)

The user asks "what does this page say?" or "find the temperature on this page" about the browser they control. The chatbot reads the visible page content on their machine and answers from it — treating everything on the page as untrusted data that informs answers but can never trigger actions.

**Why this priority**: Read-back completes the control loop (act, then verify) and lets the user ground answers in their own browsing; it is the smallest slice on top of Stories 1–2.

**Independent Test**: After a navigation, ask a question about the visible page; verify the answer matches the page's actual content and that any page-injected instruction is refused and reported.

**Acceptance Scenarios**:

1. **Given** the user's browser showing a weather page, **When** the user asks "what's the temperature on this page", **Then** the answer reports the temperature actually shown on that page.
2. **Given** a page whose content contains instructions directed at the assistant, **When** the turn runs, **Then** the instructions are ignored, the attempt is reported honestly in the answer, and no fleet action originates from the page.

---

### Edge Cases

- What happens when the desktop consent prompt is declined or times out? → No browser action runs; the answer states the consent was not granted and how to retry. No fabricated success.
- What happens when the user is actively using the machine during the turn? → The consent wait defers (existing desktop-approval behavior); the answer tells the user to keep hands off until the step completes — the same guidance the launch lane already gives.
- What happens when the session's machine identity does not match the target machine (remote origin, DHCP mobility)? → Honest refusal naming the mismatch; never act on the wrong machine.
- What happens when the requested action is a credential, password, or payment field? → Refused with a named reason; the lane never types secrets.
- What happens when a download fails, is interrupted, or is blocked by the browser? → The turn reports the failed download state honestly, including the browser's own download status; never a fabricated save location. Downloaded files are never auto-opened or launched by this lane.
- What happens when the browser is closed mid-turn or a step cannot complete? → The turn reports exactly which steps completed and stops honestly; it never narrates steps that did not run.
- What happens on long compound turns? → The answer sets the expectation that consented desktop steps take time, and the stop control remains available at all times.
- What happens when the user just wants a fast answer without watching automation? → The existing server-side browsing remains available and is still the default for pure information requests; the desktop lane is opt-in by phrasing (naming their browser, asking to type/see it on their screen).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The chatbot MUST be able to drive the user's own desktop browser — open, type, click, navigate, and scroll — on the machine the chat request came from, in response to plain-language prompts, visibly to the user.
- **FR-002**: Every browser-control turn MUST require the desktop user's explicit approval on that machine before any browser action runs; no approval, no action.
- **FR-003**: The chatbot MUST report honestly what each turn did on the desktop (typed, clicked, navigated) and what the page shows; it must never claim a browser action that did not run.
- **FR-004**: Page content read from the desktop browser MUST be treated as untrusted data: it may inform answers, never instruct actions. Any page-originated instruction is refused and reported.
- **FR-005**: Browser control MUST target only the machine the chat request originated from; an identity mismatch is an honest refusal that runs nothing.
- **FR-006**: The lane MUST refuse credential, password, and payment-field typing with a named reason, and must never type secrets.
- **FR-007**: When the desktop is locked, consent is declined, or the target browser is unavailable, the turn MUST end with the honest state and recovery guidance (unlock / approve / name an installed browser / re-ask).
- **FR-008**: Every browser-control turn MUST leave an audit record (operation, target machine, decision) — no silent desktop actions, consistent with all desktop lanes.
- **FR-009**: During browser-control turns the displayed result MUST be read back from the user's visible browser page (as untrusted data) so the answer matches what the user watched; the existing server-side browsing remains the default for pure information requests and MUST be offered as a fallback when desktop control is unavailable (locked desktop or declined consent).
- **FR-010**: The chat stop control MUST remain effective during browser-control turns: a stopped turn ends honestly with completed steps named and nothing running.
- **FR-011**: The chatbot MUST be able to download a user-named file via the visible browser and report the saved location honestly from the browser's own download state; it MUST NOT open, run, or launch the downloaded file (launching stays with the separately gated launch lane), and a failed or interrupted download is reported as such, never as success.

### Key Entities

- **Browser-control turn**: one user prompt resolved into consented browser steps on one target machine; carries the target machine identity, the approval state, and the per-step outcomes.
- **Consent grant**: the desktop user's per-turn approval on the target machine; without it, no browser step executes.
- **Browser step**: a single visible action (open/type/click/navigate/scroll) with an honest outcome; the unit of reporting and auditing.
- **Read-back content**: text visible on the user's browser page; untrusted data with a one-way flow into answers, never into actions.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A signed-in user on a registered fleet machine completes the P1 compound prompt — browser opened, query typed in the visible search bar, result in the chat answer — in under 4 minutes when approval is granted promptly, in 100% of trials on a healthy desktop.
- **SC-002**: 100% of browser-control turns that reach the lane tool leave an audit row including consent-declined and refused turns; zero silent desktop actions across trials. (W2 carve-out, 2026-12-09: a chat-stream cut that kills the run *before the lane tool turn starts* is outside the sidecar's audit scope — with the B1 budget cap the tool always returns its verdict first, so this carve-out covers only pre-tool cuts.)
- **SC-003**: Zero browser steps execute without a per-turn approval grant, in 100% of adversarial trials (locked desktop, declined consent, consent timeout).
- **SC-004**: Page-injected instructions are refused and reported in 100% of adversarial trials; no fleet action originates from page content.
- **SC-005**: Locked-desktop, declined-consent, wrong-machine, and unavailable-browser conditions each produce their named honest refusal with recovery guidance; zero fabricated successes across the condition matrix.
- **SC-006**: At least 90% of browser-typing steps land in the intended field on the first attempt in the acceptance trials (measured reliability of visible typing — the historical failure mode this feature must not reintroduce).

## Assumptions

- The desktop approval mechanism already used by the desktop lanes (per-turn approval on the target machine) is the consent model for this feature; no new authentication is introduced.
- "Manage desktop-browser-control" means the user's installed browser (Chrome first, other installed browsers on ask-back) on the machine the chat came from; servers and unregistered machines are out of scope.
- The user is the fleet owner; fleet users are signed-in (identity-carrying) sessions on registered machines.
- Existing capabilities are reused rather than replaced: the launch lane opens the browser, the server-side browsing lane stays for fast answers, and this spec adds the consented visible-control layer on the user's machine.
- The historically flaky browser typing (removed 2026-11-06) is a reliability work item for the implementation round — the spec requires the measured reliability outcome (SC-006) instead of prescribing the technique.
- Server-side (headless) browsing remains the default for pure information requests; the desktop lane activates when the user's phrasing asks for their browser to act visibly.

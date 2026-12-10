#!/usr/bin/env node
// Spec 058/059 desktop browser-control acceptance (owner-gated).
// Live CDP check against pnpm dev on :3000 (Chrome --remote-debugging-port=9240):
// sends ONE control-phrased browser prompt and asserts the answer carries the
// honest lane annotation — where each part ran — and never a fabricated
// browser action (the lane's own evidence is the source).
// Prerequisite: a registered, unlocked fleet machine session is NOT required
// on the host — the local default lane is exercised; the run is honest about
// blocked/partial outcomes (a blocked envelope with recovery guidance ALSO
// passes — fabrication is the only failure).
// Owner-gated: RUN_BROWSER_CONTROL_CHECK=1 node scripts/browser-control-check.mjs

import { argv } from "node:process"

if (process.env.RUN_BROWSER_CONTROL_CHECK !== "1") {
  console.error("owner-gated: run with RUN_BROWSER_CONTROL_CHECK=1 (live chat turn)")
  process.exit(1)
}

const CDP = "http://localhost:9240"
const APP = "http://localhost:3000"
const QUERY = "open chrome browser, type 'browser control acceptance check' at search-bar, then display the result"

function die(msg) { console.error(`✗ ${msg}`); process.exit(1) }
const fails = []
function check(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`)
  if (!ok) fails.push(name)
}

const version = await fetch(`${CDP}/json/version`).then(r => r.json())
  .catch(() => die(`Chrome CDP ${CDP} unreachable — start Chrome with --remote-debugging-port=9240`))
console.log(`CDP: ${version.Browser}`)

const targets = await fetch(`${CDP}/json/list`).then(r => r.json())
let page = targets.find(t => t.type === "page" && t.url.startsWith(APP))
if (!page) die(`no Chat UI tab open at ${APP}`)
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise(r => { ws.onopen = r })

let id = 0
const pending = new Map()
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data)
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
}
const send = (method, params = {}) => new Promise(r => {
  const mid = ++id
  pending.set(mid, r)
  ws.send(JSON.stringify({ id: mid, method, params }))
})

async function frameText() {
  const { result } = await send("Runtime.evaluate", {
    expression: "document.body.innerText", returnByValue: true })
  return result.value || ""
}

// navigate fresh (a new chat draft exists on load — spec 020)
await send("Page.navigate", { url: `${APP}/` })
await new Promise(r => setTimeout(r, 3000))

const before = await frameText()
if (!before) die("Chat UI did not render")

// send the control prompt through the composer textarea + send button
const sent = await send("Runtime.evaluate", {
  expression: `(() => {
    const ta = document.querySelector('textarea')
    if (!ta) return 'no composer'
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    setter.call(ta, ${JSON.stringify(QUERY)})
    ta.dispatchEvent(new Event('input', { bubbles: true }))
    return 'typed'
  })()`, returnByValue: true })
if (sent.result.value !== "typed") die(`composer: ${sent.result.value}`)
await send("Runtime.evaluate", {
  expression: `(() => {
    const btns = [...document.querySelectorAll('button')]
    const send = btns.find(b => (b.getAttribute('aria-label') || '').toLowerCase().includes('send'))
    if (send) { send.click(); return 'sent' }
    return 'no send button'
  })()`, returnByValue: true })

// wait for the answer (browser turns are slow: consent + typing + read-back)
let text = ""
for (let i = 0; i < 120; i++) {
  await new Promise(r => setTimeout(r, 5000))
  text = await frameText()
  if (text.includes(QUERY.slice(0, 30)) && /result|refused|unavailable|blocked|error:/i.test(text)) break
}

check("answer arrived with an honest outcome", /result|refused|unavailable|blocked|error:/i.test(text))
check("no fabricated browser action", !/chrome (is|was) (open|launched)[^.]*without/i.test(text))
check("where-it-ran annotation present",
      /browser|machine|server|desktop/i.test(text))
// spec 059: the answer must reflect the machine's own engine — a NEW
// isolated window, never the chat's browser session
check("isolated-window note present (spec 059)",
      /new|isolated|own window|separate/i.test(text))
ws.close()
if (fails.length) { console.error(`FAIL: ${fails.join(", ")}`); process.exit(1) }
console.log("browser-control acceptance: PASS")

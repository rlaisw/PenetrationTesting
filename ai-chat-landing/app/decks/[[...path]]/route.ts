// Bug user-cannot-access-powerpoint-download-link: the sidecar serves deck
// completion pages on 28080 (WSL host only). Remote browsers cannot reach
// http://localhost:28080/decks/... — proxy same-origin. The catch-all passes
// the page and its relative slides/<file> assets straight through, so every
// link and <img> in the page resolves against THIS origin and none reference
// the loopback host. Only the validated deck-family shapes pass.
import { NextResponse } from "next/server"

const UPSTREAM = process.env.MCP_ACTION_UPSTREAM ?? "http://127.0.0.1:28080"
const SEGMENT = "[A-Za-z0-9][A-Za-z0-9_-]*"
const DECKS_RE = new RegExp(
  `^/decks/(${SEGMENT})/(${SEGMENT})(?:/slides/${SEGMENT}\\.(?:png|svg))?/?$`
)

export async function GET(req: Request) {
  const path = new URL(req.url).pathname
  if (!DECKS_RE.test(path)) {
    return NextResponse.json({ error: "not found" }, { status: 404 })
  }
  // Next 16 308-strips a trailing slash before this handler runs, but the
  // sidecar's canonical page route (/decks/<pid>/<stem>/) requires it —
  // proxying the unslashed form would 307 back and loop with Next's 308.
  // Normalize the page shape to the slashed upstream URL; slide assets
  // (…/slides/<file>) never carry a slash and pass through unchanged.
  const upstreamPath =
    /\/slides\/[^/]+$/.test(path) || path.endsWith("/") ? path : path + "/"
  try {
    const res = await fetch(`${UPSTREAM}${upstreamPath}`, {
      headers: { accept: req.headers.get("accept") ?? "*/*" },
      redirect: "manual",
    })
    if (res.status === 404) {
      return NextResponse.json({ error: "not found" }, { status: 404 })
    }
    const headers = new Headers()
    for (const name of ["content-type", "cache-control"]) {
      const value = res.headers.get(name)
      if (value) headers.set(name, value)
    }
    headers.set("cache-control", "no-store")
    // upstream redirects must never leak the loopback host (spec-052 lesson)
    const location = res.headers.get("location")
    if (location) {
      try {
        const upstreamUrl = new URL(location, UPSTREAM)
        headers.set("location", upstreamUrl.pathname + upstreamUrl.search)
      } catch {
        headers.set("location", location)
      }
    }
    const body = await res.arrayBuffer()
    return new NextResponse(body, { status: res.status, headers })
  } catch {
    return NextResponse.json({ error: "deck pages unavailable" }, { status: 502 })
  }
}
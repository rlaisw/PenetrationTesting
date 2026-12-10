// Bug user-cannot-access-powerpoint-download-link: the sidecar serves
// generated decks on 28080 (WSL host only). Remote browsers cannot reach
// http://localhost:28080/exports/... — proxy it same-origin. Only the
// validated .pptx export shape passes; anything else is a plain 404, and
// upstream validation (traversal-safe resolve_export) remains authoritative.
import { NextResponse } from "next/server"

const UPSTREAM = process.env.MCP_ACTION_UPSTREAM ?? "http://127.0.0.1:28080"
const SEGMENT = "[A-Za-z0-9][A-Za-z0-9_-]*"
const EXPORTS_RE = new RegExp(`^/exports/(${SEGMENT})/(${SEGMENT})\\.pptx$`)

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ project: string; file: string }> }
) {
  const { project, file } = await params
  const path = `/exports/${project}/${file}`
  if (!EXPORTS_RE.test(path)) {
    return NextResponse.json({ error: "not found" }, { status: 404 })
  }
  try {
    const res = await fetch(`${UPSTREAM}${path}`, {
      headers: { accept: "*/*" },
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
    return NextResponse.json({ error: "deck exports unavailable" }, { status: 502 })
  }
}
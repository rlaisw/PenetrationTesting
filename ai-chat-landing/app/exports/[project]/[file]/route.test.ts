// Bug user-cannot-access-powerpoint-download-link: the /exports proxy must
// serve the sidecar's generated .pptx same-origin — 404 anything outside
// the validated export shape, pass status/type through, no-store, and never
// leak the loopback host on a redirect (spec-052 lesson).
import { afterEach, describe, expect, it, vi } from "vitest"
import { GET } from "./route"

afterEach(() => {
  vi.unstubAllGlobals()
})

function get(project: string, file: string): Promise<Response> {
  return GET(new Request(`http://local/exports/${project}/${file}`), {
    params: Promise.resolve({ project, file }),
  })
}

describe("GET /exports/[project]/[file] (bug user-cannot-access-powerpoint-download-link)", () => {
  it("404s non-export shapes (no traversal, no listing)", async () => {
    for (const [p, f] of [
      ["p", "stem.txt"],
      ["p", "stem.pptx/../../etc"],
      ["../etc", "x.pptx"],
      ["p", "noext"],
    ] as const) {
      expect(await get(p, f)).toMatchObject({ status: 404 })
    }
  })

  it("proxies the .pptx upstream with no-store + bytes", async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]) // zip local-file header
    const fetchMock = vi.fn().mockResolvedValue(new Response(bytes, {
      status: 200,
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "cache-control": "public, max-age=3600",
      },
    }))
    vi.stubGlobal("fetch", fetchMock)
    const res = await get("dify_20261018", "dify_20261018_032504.pptx")
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    )
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes)
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:28080/exports/dify_20261018/dify_20261018_032504.pptx",
      expect.objectContaining({ redirect: "manual" }),
    )
  })

  it("maps an upstream 404 to a clean 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("gone", { status: 404 })))
    expect(await get("ghost", "nope.pptx")).toMatchObject({ status: 404 })
  })

  it("rewrites an upstream redirect Location to same-origin", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, {
      status: 307,
      headers: { location: "http://127.0.0.1:28080/exports/p/stem.pptx?x=1" },
    })))
    const res = await get("p", "stem.pptx")
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toBe("/exports/p/stem.pptx?x=1")
  })

  it("502s when the sidecar is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("refused")))
    expect(await get("p", "stem.pptx")).toMatchObject({ status: 502 })
  })
})
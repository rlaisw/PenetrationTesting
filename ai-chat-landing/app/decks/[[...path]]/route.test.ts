// Bug user-cannot-access-powerpoint-download-link: the /decks proxy serves
// the sidecar's completion pages + relative slide assets same-origin, so the
// page's own links resolve against this origin and never the loopback host —
// 404 anything outside the deck family, no-store, no leaked redirects
// (spec-052 lesson).
import { afterEach, describe, expect, it, vi } from "vitest"
import { GET } from "./route"

afterEach(() => {
  vi.unstubAllGlobals()
})

function get(path: string): Promise<Response> {
  return GET(new Request(`http://local${path}`))
}

describe("GET /decks/[[...path]] (bug user-cannot-access-powerpoint-download-link)", () => {
  it("404s non-deck shapes (no traversal, no listing)", async () => {
    for (const path of ["/decks", "/decks/onlyproject/", "/decks/p/stem/extra/",
      "/decks/p/stem/slides/..%2F..%2Fetc.svg", "/decks/p/stem/slides/"]) {
      expect(await get(path)).toMatchObject({ status: 404 })
    }
  })

  it("proxies the completion page and forwards content-type + no-store", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("<html>deck ready</html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    }))
    vi.stubGlobal("fetch", fetchMock)
    const res = await get("/decks/dify_20261018/dify_20261018_032504/")
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.text()).toContain("deck ready")
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:28080/decks/dify_20261018/dify_20261018_032504/",
      expect.objectContaining({ redirect: "manual" }),
    )
  })

  it("proxies a relative slide asset", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([0x89, 0x50]), {
      status: 200,
      headers: { "content-type": "image/png" },
    }))
    vi.stubGlobal("fetch", fetchMock)
    const res = await get("/decks/p1/stem1/slides/slide_001.png")
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("image/png")
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:28080/decks/p1/stem1/slides/slide_001.png",
      expect.anything(),
    )
  })

  it("normalizes an unslashed page path to the slashed upstream (no 307 loop)", async () => {
    // Next 16 308-strips the trailing slash before this handler runs; the
    // sidecar 307s an unslashed page back to its canonical form, which would
    // loop with Next's 308 forever. The route must fetch the slashed upstream
    // URL and answer 200 directly (bug user-cannot-access-powerpoint-download-link).
    const fetchMock = vi.fn().mockResolvedValue(new Response("<html>deck ready</html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    }))
    vi.stubGlobal("fetch", fetchMock)
    const res = await get("/decks/p1/stem1")
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:28080/decks/p1/stem1/",
      expect.anything(),
    )
  })

  it("maps an upstream 404 to a clean 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("gone", { status: 404 })))
    expect(await get("/decks/ghost/none/")).toMatchObject({ status: 404 })
  })

  it("rewrites an upstream redirect Location to same-origin", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, {
      status: 307,
      headers: { location: "http://127.0.0.1:28080/decks/p/stem/?x=1" },
    })))
    const res = await get("/decks/p/stem/")
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toBe("/decks/p/stem/?x=1")
  })

  it("502s when the sidecar is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("refused")))
    expect(await get("/decks/p/stem/")).toMatchObject({ status: 502 })
  })
})
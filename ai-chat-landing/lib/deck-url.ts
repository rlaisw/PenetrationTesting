export type DeckLink = {
  kind: "download" | "page"
  projectId: string
  stem: string
  downloadUrl: string
  pageUrl: string
}

const SEGMENT = "[A-Za-z0-9][A-Za-z0-9_-]*"
const EXPORTS_RE = new RegExp(`^/exports/(${SEGMENT})/(${SEGMENT})\\.pptx$`)
const DECKS_RE = new RegExp(`^/decks/(${SEGMENT})/(${SEGMENT})/?$`)

// Bug user-cannot-access-powerpoint-download-link: the sidecar bakes its
// loopback base (http://localhost:28080) into answer URLs, and 28080 is
// published on the WSL host only — every other browser resolves localhost to
// itself and the links die. Never trust the href's origin: rebuild the link
// same-origin as a relative path, served by the /exports and /decks proxy
// routes (spec 052 pattern).
export function parseDeckLink(href: string): DeckLink | null {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  const path = url.pathname
  const exports = EXPORTS_RE.exec(path)
  if (exports) {
    return {
      kind: "download",
      projectId: exports[1],
      stem: exports[2],
      downloadUrl: `/exports/${exports[1]}/${exports[2]}.pptx`,
      pageUrl: `/decks/${exports[1]}/${exports[2]}/`,
    }
  }
  const decks = DECKS_RE.exec(path)
  if (decks) {
    return {
      kind: "page",
      projectId: decks[1],
      stem: decks[2],
      downloadUrl: `/exports/${decks[1]}/${decks[2]}.pptx`,
      pageUrl: `/decks/${decks[1]}/${decks[2]}/`,
    }
  }
  return null
}
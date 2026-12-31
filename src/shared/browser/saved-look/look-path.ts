/** Every saved look lives here, so any workspace, repository or not, keeps its own. */
export const LOOKS_FOLDER = '.ceruden/looks'
const LOOK_FILE_SUFFIX = '.look.json'

export const isLookFile = (path: string): boolean => path.toLowerCase().endsWith(LOOK_FILE_SUFFIX)

/** The page a look came from, without anything after its path. */
export function lookSource(pageUrl: string): { name: string; from: string; path: string } | null {
  let url: URL
  try {
    url = new URL(pageUrl)
  } catch {
    return null
  }
  const local = url.protocol === 'file:'
  if (!local && url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null
  }
  const lastPart = url.pathname.split('/').findLast(Boolean) ?? 'page'
  const place = local ? lastPart.replace(/\.html?$/i, '') : `${url.host}${url.pathname}`
  const slug = place
    .replace(/^www\./, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
    .replace(/-$/, '')
  return {
    name: (local ? place : url.host.replace(/^www\./, '')).slice(0, 40) || 'page',
    from: (local ? lastPart : `${url.origin}${url.pathname}`).slice(0, 400),
    path: `${LOOKS_FOLDER}/${slug || 'page'}${LOOK_FILE_SUFFIX}`
  }
}

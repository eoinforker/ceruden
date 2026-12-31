import type { ComponentStackFrame } from './component-stack-frames'
import { isLibraryPath, readableSourcePath } from './original-source-position'
import type { SourceFetch } from './resolve-element-source'

export function isServerFrame(frame: ComponentStackFrame): boolean {
  return /^(?:about:\/\/React|rsc:\/\/React)\//.test(frame.url)
}

type MappedFrame = {
  file?: string | null
  line1?: number | null
  column1?: number | null
  lineNumber?: number | null
  column?: number | null
}

/** Server components only exist in the dev server's own files, so its own frame endpoint maps them. */
export async function resolveServerFrame(
  frame: ComponentStackFrame,
  pageUrl: string,
  fetchSource: SourceFetch,
  signal: AbortSignal
): Promise<string | null> {
  const response = await fetchSource(new URL('/__nextjs_original-stack-frames', pageUrl).href, {
    method: 'POST',
    signal,
    redirect: 'error',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      frames: [
        {
          file: frame.url,
          methodName: frame.method,
          arguments: [],
          line1: frame.line,
          column1: frame.column,
          lineNumber: frame.line,
          column: frame.column
        }
      ],
      isServer: true,
      isEdgeServer: false,
      isAppDirectory: true
    })
  })
  if (!response.ok) {
    return null
  }
  const results: unknown = await response.json()
  const mapped: MappedFrame | undefined = Array.isArray(results)
    ? results[0]?.value?.originalStackFrame
    : undefined
  const line = mapped?.line1 ?? mapped?.lineNumber
  if (typeof mapped?.file !== 'string' || typeof line !== 'number') {
    return null
  }
  const path = readableSourcePath(mapped.file, pageUrl)
  const column = mapped.column1 ?? mapped.column
  return path && !isLibraryPath(path)
    ? `${path}:${line}${typeof column === 'number' ? `:${column}` : ''}`
    : null
}

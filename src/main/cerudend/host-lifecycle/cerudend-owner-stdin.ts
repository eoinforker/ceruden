import type { CerudendShutdownTrigger } from './cerudend-lifecycle'

/** The owner holds the other end of stdin, so even its crash is seen at once and without polling. */
export function stopWithOwner(
  requestShutdown: CerudendShutdownTrigger,
  input: NodeJS.ReadableStream = process.stdin
): void {
  const stop = (): void => {
    requestShutdown('owner gone')
  }
  input.once('end', stop).once('close', stop).once('error', stop).resume()
}

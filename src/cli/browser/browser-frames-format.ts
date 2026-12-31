import type { BrowserFramesResult } from '../../shared/browser/runtime/runtime-browser-inspect-contracts'
import type { RuntimeRpcSuccess } from '../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { writeCliScreenshotTempFile } from '../screenshots/cli-screenshot-temp-file'
import { BROWSER_SCREENSHOT_TEMP_DIR } from './browser-format'

export type SavedBrowserFrames = Omit<BrowserFramesResult, 'sheet'> & {
  sheet?: { path: string; expiresAt: string; width: number; height: number; columns: number }
}

// Animating these makes the browser lay the page out again on every frame.
const LAYOUT_PROPERTIES =
  /^(width|height|(min|max)(Width|Height)|top|right|bottom|left|inset.*|margin.*|padding.*|fontSize|lineHeight|gap|flexBasis|grid.*|border.*Width)$/

export function saveBrowserFrames(
  response: RuntimeRpcSuccess<BrowserFramesResult>
): RuntimeRpcSuccess<SavedBrowserFrames> {
  const { sheet, ...result } = response.result
  if (!sheet) {
    return { ...response, result }
  }
  const { data, ...size } = sheet
  const saved = writeCliScreenshotTempFile(BROWSER_SCREENSHOT_TEMP_DIR, response.id, data, 'png')
  return { ...response, result: { ...result, sheet: { ...size, ...saved } } }
}

export function formatFrames(result: SavedBrowserFrames): string {
  if (!result.sheet) {
    return [
      'Nothing to step through: no CSS or Web Animations motion was found.',
      'Try --reload for motion that plays as the page opens, or --click / --hover for motion a person starts.',
      'Motion a script draws itself, such as canvas, cannot be stepped.'
    ].join('\n')
  }
  const lines = [
    `Frames saved to ${result.sheet.path}`,
    `Read left to right, top to bottom, ${result.sheet.columns} to a row: ${result.frames.join(', ')} ms`,
    `${result.total} ${result.total === 1 ? 'animation' : 'animations'} over ${Math.round(result.spanMs)} ms:`
  ]
  for (const animation of result.animations) {
    const { target, name, durationMs, startMs, easing, loops, properties } = animation
    const layout = properties.filter((property) => LAYOUT_PROPERTIES.test(property))
    lines.push(
      `- ${target} ${name}: ${durationMs} ms from ${startMs} ms, ${easing}${loops ? ', loops' : ''} (${properties.join(', ')})${layout.length > 0 ? ` [${layout.join(', ')} can stutter; transform is smoother]` : ''}`
    )
  }
  if (result.total > result.animations.length) {
    lines.push(`...and ${result.total - result.animations.length} more`)
  }
  return lines.join('\n')
}

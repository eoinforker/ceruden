import { withoutFlattenedMarks } from '../markdown/flattened-markdown-marks'
import { markdownPlainLine } from '../markdown/markdown-plain-line'

/** A chat's last message as its row's one muted line: links keep their label, code ticks, emphasis,
 *  heading and list marks drop, and table rows go, so the line reads as plain words. */
export function botChatPreviewText(markdown: string): string {
  const line = markdown
    .split('\n')
    .filter((row) => !/^\s*\|/.test(row))
    .map(markdownPlainLine)
    .join(' ')
    .replace(/`+/g, '')
    .replace(/\s+/g, ' ')
  return withoutFlattenedMarks(line).trim()
}

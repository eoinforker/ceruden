import type { LookFile } from './look-file'
import { LOOKS_FOLDER } from './look-path'

/** A note on one part of a look, or on all of it when `part` is null. */
export type LookComment = {
  id: string
  /** Where the part sits in the file, such as "colors.accent". */
  part: string | null
  label: string
  text: string
}

const FILE_RULES = [
  'How the file works:',
  '- The last entry in `versions` is the current look. Leave every earlier version exactly as it is.',
  '- Add one new version at the end: copy the last one, give it a new `id`, set `"by": "agent"`, set `savedAt` to the current time in ISO format, and say what changed in one short plain sentence in `note`.',
  '- Colors are six digit hex. Sizes are numbers in pixels. `lineHeight` and letter `spacing` are relative to the font size. `family` is one font name.',
  '- `pieces` point at colors, sizes, corners, shadows and type by `id`, so keep those ids or update both ends.',
  '- Keep the file valid JSON with the same fields. The open board shows your version as soon as you save.'
].join('\n')

export function formatLookCommentsPrompt(
  path: string,
  look: Pick<LookFile, 'name'>,
  comments: readonly LookComment[],
  shownVersion: string
): string {
  if (comments.length === 0) {
    return ''
  }
  const notes = comments.map(({ part, label, text }) => {
    const place = part ? `${label} (\`${part}\`)` : label
    return `- ${place}: ${text.replace(/\s+/g, ' ').trim()}`
  })
  return [
    `Make the next version of the saved look "${look.name}" in \`${path}\`.`,
    `My comments are on version \`${shownVersion}\`:\n${notes.join('\n')}`,
    FILE_RULES,
    'Change only that file, and only what the comments ask for.'
  ].join('\n\n')
}

export function formatUseLookPrompt(path: string, shownVersion: string): string {
  return [
    `Use the saved look in \`${path}\` in this project. Take version \`${shownVersion}\` from \`versions\`.`,
    [
      'Do this:',
      '1. Find where this project already keeps its colors, type, spacing, corner radii and shadows: theme files, CSS variables, a Tailwind config or token files. If it has more than one, tell me which one you picked.',
      '2. Map the look onto the names that are already there. Keep those names, so existing screens pick it up. Add a new token only when nothing fits.',
      '3. If the project has a dark theme, work out matching dark values and keep text at 4.5:1 contrast or better.',
      '4. Match buttons, fields and cards to `pieces` through the shared components, not screen by screen.',
      '5. Fonts are named only. Do not download or bundle one unless I say its licence is fine; use the closest font the project already has.'
    ].join('\n'),
    `Leave everything in \`${LOOKS_FOLDER}\` as it is. When you finish, list what you changed and anything that did not map cleanly.`
  ].join('\n\n')
}

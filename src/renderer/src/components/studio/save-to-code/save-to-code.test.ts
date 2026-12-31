import { describe, expect, it } from 'vitest'
import { countComponentUses } from './component-usage'
import { applySplices, planElementEdit, type ElementEditRequest } from './jsx-literal-edit'
import { planStudioSave } from './plan-studio-save'
import { parseReactSource } from './react-source'
import type { SourceAccess } from './source-access'
import { editClassList } from './tailwind-class-edit'
import type { TailwindSetup } from './tailwind-utilities'

const TAILWIND: TailwindSetup = { major: 4, customised: new Set(), remPx: 16 }

/** Edits the element that starts at the first `<` marked with `@`. */
function edit(marked: string, request: Partial<ElementEditRequest>): string {
  const at = marked.indexOf('@')
  const code = marked.replace('@', '')
  const before = code.slice(0, at).split('\n')
  const source = parseReactSource(code, 'App.tsx')
  if (!source) {
    throw new Error('Test source does not parse')
  }
  const plan = planElementEdit(source, {
    line: before.length,
    column: (before.at(-1)?.length ?? 0) + 1,
    tagName: 'button',
    pageClasses: 'px-4 py-2 md:p-8 hover:p-1 text-sm leading-6',
    styles: {},
    tailwind: TAILWIND,
    ...request
  })
  return plan.ok ? applySplices(code, plan.splices) : plan.refusal.code
}

const FOUR_SIDES = {
  paddingTop: '24px',
  paddingRight: '24px',
  paddingBottom: '24px',
  paddingLeft: '24px'
}

describe('planElementEdit', () => {
  it('replaces only the conflicting classes and leaves every other byte alone', () => {
    expect(
      edit(
        "const A = () => (\r\n\t@<button\r\n\t\tclassName='px-4  py-2 text-sm hover:p-1' disabled>Go</button>\r\n)\r\n",
        { styles: FOUR_SIDES }
      )
    ).toBe(
      "const A = () => (\r\n\t<button\r\n\t\tclassName='p-6 text-sm hover:p-1' disabled>Go</button>\r\n)\r\n"
    )
  })

  it.each([
    [{ paddingLeft: '24px', paddingRight: '24px' }, 'px-6 py-2'],
    [{ paddingTop: '13px' }, 'px-4 py-2 pt-[13px]'],
    [{ marginTop: '-8px' }, 'px-4 py-2 -mt-2'],
    [{ color: 'rgb(1, 2, 3)' }, 'px-4 py-2 text-[rgb(1,2,3)]'],
    [{ color: 'red' }, 'px-4 py-2 text-[color:red]'],
    [{ fontSize: '18px', fontWeight: '600' }, 'px-4 py-2 text-lg font-semibold']
  ])('writes %o as Tailwind classes', (styles, classes) => {
    expect(edit('const A = () => @<button className="px-4 py-2" />', { styles })).toBe(
      `const A = () => <button className="${classes}" />`
    )
  })

  it('uses exact values where the project redefines the scale', () => {
    const tailwind: TailwindSetup = { ...TAILWIND, customised: new Set(['spacing']) }
    expect(
      edit('const A = () => @<button className="px-4 py-2" />', { styles: FOUR_SIDES, tailwind })
    ).toBe('const A = () => <button className="p-[24px]" />')
  })

  it('escapes new words for the place they are written in', () => {
    const text = { previous: 'Go now', value: 'a < b {c} "d"' }
    expect(edit('const A = () => @<button>\n  Go now\n</button>', { text })).toBe(
      'const A = () => <button>\n  a &lt; b &#123;c&#125; "d"\n</button>'
    )
    expect(edit('const A = () => @<button>{"Go now"}</button>', { text })).toBe(
      'const A = () => <button>{"a < b {c} \\"d\\""}</button>'
    )
  })

  it.each([
    ['@<button className={cn("px-4")} />', { styles: FOUR_SIDES }, 'computed-class'],
    ['@<button className={`px-4 ${x}`} />', { styles: FOUR_SIDES }, 'computed-class'],
    ['@<button className="px-4" {...props} />', { styles: FOUR_SIDES }, 'computed-class'],
    ['@<button className="px-4 md:p-8" />', { styles: FOUR_SIDES }, 'variant'],
    ['@<button style={{ padding: 4 }} />', { styles: FOUR_SIDES }, 'inline-style'],
    ['@<button className="px-4" />', { styles: FOUR_SIDES, tailwind: null }, 'no-tailwind'],
    ['@<button className="px-4" />', { styles: { transform: 'none' } }, 'unsupported'],
    ['@<button className="px-9" />', { styles: FOUR_SIDES }, 'stale'],
    ['@<a className="px-4" />', { styles: FOUR_SIDES }, 'stale'],
    ['@<Button className="px-4" />', { styles: FOUR_SIDES }, 'component-tag'],
    ['@<button>{label}</button>', { text: { previous: 'Go', value: 'x' } }, 'computed-text'],
    ['@<button>Hi {name}</button>', { text: { previous: 'Hi A', value: 'x' } }, 'computed-text'],
    ['@<button>Other</button>', { text: { previous: 'Go', value: 'x' } }, 'stale'],
    [' @ <button />', { styles: FOUR_SIDES }, 'stale']
  ])('refuses %s', (jsx, request, code) => {
    expect(edit(`const A = () => ${jsx}`, request)).toBe(code)
  })
})

it('keeps an explicit line height when the text size changes', () => {
  expect(editClassList('text-sm leading-6', ['text-lg'])).toEqual({
    ok: true,
    classes: 'text-lg leading-6'
  })
})

const CARD = 'export function Card() {\n  return <div className="p-4">Hi</div>\n}\n'

function workspace(files: Record<string, string>): SourceAccess {
  return {
    list: async (name) => Object.keys(files).filter((path) => path.endsWith(name)),
    search: async (_pattern, include) =>
      include.includes('tsx') ? Object.keys(files).filter((path) => path.endsWith('.tsx')) : [],
    read: async (path) => {
      const content = files[path]
      if (content === undefined) {
        throw new Error('missing')
      }
      return { relativePath: path, content }
    },
    write: async () => true,
    hasUnsavedEdits: () => false
  }
}

function planCard(files: Record<string, string>, source: string) {
  return planStudioSave({
    access: workspace(files),
    edits: [{ targetId: 'a', selector: 'div', label: 'div', styles: { paddingTop: '8px' } }],
    sourceOf: () => ({ source, sameSourceCount: 1 }),
    pageElement: () => ({ tagName: 'div', classes: 'p-4' }),
    remPx: 16
  })
}

describe('planStudioSave', () => {
  const manifest = '{"dependencies":{"tailwindcss":"^4.1.0"}}'

  it('counts every place that renders a shared component', async () => {
    const plan = await planCard(
      {
        'package.json': manifest,
        'src/Card.tsx': CARD,
        'src/App.tsx':
          "import { Card as C } from './Card'\nexport const A = () => <><C /><C /></>\n",
        'src/Other.tsx': "import { Card } from './other/Card'\nexport const B = () => <Card />\n",
        'src/other/Card.tsx': 'export const Card = () => <p />\n'
      },
      'src/Card.tsx:2:10'
    )
    expect(plan.shared).toEqual([{ kind: 'component', name: 'Card', count: 2 }])
    expect(plan.files[0]?.after).toBe(CARD.replace('"p-4"', '"p-4 pt-2"'))
  })

  it.each([
    ['src/Card.tsx:2:10', 'ambiguous-file'],
    ['/elsewhere/src/Card.tsx:2:10', 'other-folder'],
    ['../src/Card.tsx:2:10', 'missing-file'],
    ['src/Card.tsx', 'no-place'],
    ['src/Card.vue:2:10', 'not-react']
  ])('refuses %s', async (source, code) => {
    const plan = await planCard(
      { 'package.json': manifest, 'a/src/Card.tsx': CARD, 'b/src/Card.tsx': CARD },
      source
    )
    expect(plan.files).toEqual([])
    expect(plan.refused[0]?.refusal.code).toBe(code)
  })
})

it('counts a component used only in its own file', async () => {
  const code = 'const Row = () => <li />\nexport const List = () => <><Row /><Row /><Row /></>\n'
  const source = parseReactSource(code, 'List.tsx')
  expect(
    source &&
      (await countComponentUses({
        component: 'Row',
        target: 'List.tsx',
        source,
        files: [],
        read: async () => null
      }))
  ).toBe(3)
})

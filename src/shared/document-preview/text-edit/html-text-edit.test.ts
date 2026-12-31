import { expect, it } from 'vitest'
import { decodeHtmlEntities } from '../../text/html-entities'
import { applyHtmlTextSplice, invertHtmlTextSplice, planHtmlTextEdit } from './html-text-edit'

function edit(
  source: string,
  text: string,
  newText: string,
  place: { index?: number; count?: number; before?: string[]; after?: string[] } = {},
  keepSpaces = false
): string {
  const plan = planHtmlTextEdit({
    source,
    target: { text, index: 0, count: 1, before: [], after: [], ...place },
    newText,
    keepSpaces,
    // The browser also reads these legacy names without a semicolon.
    decode: (reference) =>
      reference === '&lt' ? '<' : reference === '&copy' ? '©' : decodeHtmlEntities(reference)
  })
  if (!plan.ok) {
    return plan.reason
  }
  const saved = applyHtmlTextSplice(source, plan.splice)
  expect(saved && applyHtmlTextSplice(saved, invertHtmlTextSplice(plan.splice))).toBe(source)
  return saved ?? 'stale'
}

it('changes only the typed characters and keeps line endings, wrapping and entities', () => {
  expect(
    edit(
      '<p class="a"  >\r\n    Fast &amp; simple,\r\n    caf&#233; &mdash; today\r\n</p>\r\n',
      'Fast & simple, café — today',
      'Fast & simple, café — tomorrow'
    )
  ).toBe('<p class="a"  >\r\n    Fast &amp; simple,\r\n    caf&#233; &mdash; tomorrow\r\n</p>\r\n')
})

it('never reads scripts, styles, comments, templates, fields or attributes as page text', () => {
  const source = [
    '<title>Total</title><style>/* Total */</style>',
    '<script>const a = "<p>Total</p>"; <!-- <script> Total </script> --></script>',
    '<!-- <p>Total</p> --><template><p>Total</p></template><textarea>Total</textarea>',
    '<noscript>Total</noscript><img alt=\'>Total<\' title=Total data-x="</p>Total">',
    '<p>Total</p>'
  ].join('\n')
  expect(edit(source, 'Total', 'Sum')).toBe(`${source.slice(0, -'Total</p>'.length)}Sum</p>`)
})

it('picks repeated text by position, and refuses when the page and the file disagree', () => {
  const rows = '<tr><td>Ann<td>0<tr><td>Bo<td>0'
  expect(edit(rows, '0', '7', { index: 1, count: 2, before: ['Bo'] })).toBe(
    '<tr><td>Ann<td>0<tr><td>Bo<td>7'
  )
  // A page script sorted the rows: the counts still agree, the neighbours do not.
  expect(edit(rows, '0', '7', { index: 1, count: 2, before: ['Ann'] })).toBe('ambiguous')
  expect(edit(rows, '0', '7', { index: 1, count: 3, before: ['Bo'] })).toBe('ambiguous')
  expect(edit(rows, '0', '7')).toBe('ambiguous')
})

it('edits one side of mixed inline children', () => {
  const source = '<p>Hello <b>big</b> world</p>'
  expect(edit(source, 'world', 'planet')).toBe('<p>Hello <b>big</b> planet</p>')
  expect(edit(source, 'Hello', 'Hi there ')).toBe('<p>Hi there <b>big</b> world</p>')
  expect(edit('<p>Hello<b>big</b></p>', 'Hello', 'Hello ')).toBe('<p>Hello <b>big</b></p>')
  expect(edit(source, 'world', '')).toBe('<p>Hello <b>big</b> </p>')
})

it('refuses text that is no longer in the file', () => {
  expect(edit('<p>New words</p>', 'Old words', 'Mine')).toBe('not-found')
})

it('writes typed markup as text, also beside a bare ampersand or bracket', () => {
  expect(edit('<p>Hi</p>', 'Hi', 'Hi <b>&amp;</b>\u00a0x')).toBe(
    '<p>Hi &lt;b&gt;&amp;amp;&lt;/b&gt;&nbsp;x</p>'
  )
  expect(edit('<p>A& b</p>', 'A& b', 'A&lt; b')).toBe('<p>A&amp;lt; b</p>')
  expect(edit('<p>1 < b</p>', '1 < b', '1 <b')).toBe('<p>1 &lt;b</p>')
})

it('keeps line breaks in preformatted text', () => {
  expect(edit('<pre>one\r\n  two</pre>', 'one two', 'one\n  2\nthree', {}, true)).toBe(
    '<pre>one\r\n  2\r\nthree</pre>'
  )
})

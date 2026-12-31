import { describe, expect, it } from 'vitest'
import {
  buildImportedChatCapturedText,
  detectImportedChatSource,
  formatImportedChatMarkdown,
  formatIsoTimestamp,
  IMPORTED_CHAT_LIMITS,
  looksLikeMarkdownTranscript,
  MAX_TIMESTAMP_MS,
  normalizeTimestamp,
  parseChatGptJson,
  parseGeminiTakeoutHtml,
  parseImportedChats,
  parseJsonlTranscript,
  stripHtmlBounded,
  type ImportedChatSourceOption
} from '../index'

const FIXED_NOW = Date.parse('2026-12-18T12:00:00.000Z')

describe('imported-chats parsers', () => {
  it('parses ChatGPT mapping tree from current_node, skips hidden nodes, and breaks cycles', () => {
    const node = (
      id: string,
      parent: string | null,
      children: string[],
      role?: string,
      text?: string,
      extra: Record<string, unknown> = {}
    ) => ({
      id,
      parent,
      children,
      message: role ? { author: { role }, content: { parts: [text ?? ''] }, ...extra } : null
    })
    const raw = JSON.stringify([
      {
        conversation_id: 'cgpt-1',
        title: 'Debug login loop',
        create_time: 1700000000,
        update_time: 1700000120,
        current_node: 'n3',
        mapping: {
          root: node('root', null, ['n1']),
          hidden: node('hidden', 'root', [], 'system', 'secret', {
            metadata: { is_visually_hidden_from_conversation: true }
          }),
          n1: node('n1', 'root', ['n2', 'alt'], 'user', 'Why does login redirect twice?', {
            create_time: 1700000010
          }),
          alt: node('alt', 'n1', [], 'assistant', 'Old abandoned branch'),
          n2: node('n2', 'n1', ['n3'], 'assistant', 'Check SameSite.', {
            create_time: 1700000020,
            metadata: { model_slug: 'gpt-4o' }
          }),
          n3: node('n3', 'n2', [], 'user', 'Setting Lax fixed it.', { create_time: 1700000030 })
        }
      }
    ])
    expect(detectImportedChatSource(raw, 'conversations.json')).toBe('chatgpt')
    const result = parseImportedChats(raw, { now: FIXED_NOW })
    expect(result.errors).toEqual([])
    expect(result.chats).toHaveLength(1)
    expect(result.chats[0].source).toBe('chatgpt')
    expect(result.chats[0].sourceLabel).toBe('ChatGPT')
    expect(result.chats[0].model).toBe('gpt-4o')
    expect(result.chats[0].messages.map((m) => m.text)).toEqual([
      'Why does login redirect twice?',
      'Check SameSite.',
      'Setting Lax fixed it.'
    ])

    const cyclic = {
      id: 'cyc',
      title: 'Cyclic',
      current_node: 'a',
      mapping: {
        a: node('a', 'b', ['b'], 'user', 'hi'),
        b: node('b', 'a', ['a'], 'assistant', 'loop')
      }
    }
    const cyclicResult = parseChatGptJson(cyclic, { now: FIXED_NOW })
    expect(cyclicResult.chats).toHaveLength(1)
    expect(cyclicResult.chats[0].messages).toHaveLength(2)
  })

  it('parses Claude chat_messages with content blocks and text fallback', () => {
    const raw = JSON.stringify([
      {
        uuid: 'cl-1',
        name: 'Refactor parser',
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:05:00Z',
        chat_messages: [
          { sender: 'human', text: 'Split into modules', created_at: '2026-12-01T10:00:00Z' },
          {
            sender: 'assistant',
            text: 'fallback',
            content: [
              { type: 'thinking', text: 'internal reasoning' },
              { type: 'text', text: 'Here is the split plan.' }
            ]
          }
        ]
      }
    ])
    const result = parseImportedChats(raw, { now: FIXED_NOW })
    expect(result.detectedSource).toBe('claude')
    expect(result.chats[0].messages).toEqual([
      { role: 'user', text: 'Split into modules', timestamp: Date.parse('2026-12-01T10:00:00Z') },
      { role: 'assistant', text: 'Here is the split plan.' }
    ])
  })

  it('parses Gemini Takeout JSON and HTML while stripping scripts without execution', () => {
    const jsonRaw = JSON.stringify([
      {
        header: 'Gemini Apps',
        title: 'Prompted Explain WebAuthn',
        time: '2026-12-02T08:00:00.000Z',
        safeHtmlItem: [
          {
            html: '<p>WebAuthn uses &amp; verifies passkeys.</p><script>throw 1</script><p>Done.</p>'
          }
        ]
      }
    ])
    const jsonRes = parseImportedChats(jsonRaw, { fileName: 'MyActivity.json', now: FIXED_NOW })
    expect(jsonRes.detectedSource).toBe('gemini')
    expect(jsonRes.chats[0].messages).toHaveLength(2)
    expect(jsonRes.chats[0].messages[0].text).toBe('Explain WebAuthn')
    expect(jsonRes.chats[0].messages[1].text).toBe('WebAuthn uses & verifies passkeys.\nDone.')
    expect(jsonRes.chats[0].messages[1].text).not.toContain('throw')

    const htmlRaw = `<!doctype html><html><head><style>body{color:red}</style></head><body>
      <div class="outer-cell mdl-cell"><div class="header-cell">Gemini Apps</div>
      <div class="content-cell">Prompted List two colors<br>Dec 2, 2026, 8:00:00 AM UTC<br><ul><li>Blue</li><li>Green &#x2713;</li></ul><script>alert(1)</script></div>
      <div class="content-cell">Products:<br>Gemini Apps</div></div>
    </body></html>`
    const htmlRes = parseImportedChats(htmlRaw, { fileName: 'MyActivity.html', now: FIXED_NOW })
    expect(htmlRes.detectedSource).toBe('gemini')
    expect(htmlRes.chats).toHaveLength(1)
    expect(htmlRes.chats[0].messages[0].text).toBe('List two colors')
    expect(htmlRes.chats[0].messages[1].text).toContain('- Blue')
    expect(htmlRes.chats[0].messages[1].text).toContain('- Green ✓')
    expect(htmlRes.chats[0].messages[1].text).not.toContain('alert')
    expect(stripHtmlBounded('<p>hi<unclosed')).toBe('hi')
  })

  it('parses Grok web JSON and Perplexity JSON/Markdown', () => {
    const grokRaw = JSON.stringify({
      conversations: [
        {
          conversation: {
            id: 'g-1',
            title: 'Rust lifetimes',
            create_time: { $date: { $numberLong: '1700000000000' } }
          },
          responses: [
            { response: { sender: 'human', message: 'What is a lifetime?' } },
            { response: { sender: 'assistant', model: 'grok-3', message: 'A borrow scope.' } }
          ]
        }
      ]
    })
    const grok = parseImportedChats(grokRaw, { now: FIXED_NOW })
    expect(grok.detectedSource).toBe('grok')
    expect(grok.chats[0].model).toBe('grok-3')
    expect(grok.chats[0].createdAt).toBe(1700000000000)

    const pplxRaw = JSON.stringify({
      uuid: 'p-1',
      thread_title: 'SQLite WAL',
      entries: [
        {
          query_str: 'How does WAL work?',
          display_model: 'sonar-pro',
          blocks: [{ markdown_block: { answer: 'Writes go to a write-ahead log.' } }]
        }
      ]
    })
    const pplx = parseImportedChats(pplxRaw, { now: FIXED_NOW })
    expect(pplx.detectedSource).toBe('perplexity')
    expect(pplx.chats[0].messages[1].text).toBe('Writes go to a write-ahead log.')

    const pplxMd =
      'Source: https://www.perplexity.ai/search/abc\n\n## User\nHi\n\n## Assistant\nHello'
    const pplxMdRes = parseImportedChats(pplxMd, { fileName: 'thread.md', now: FIXED_NOW })
    expect(pplxMdRes.detectedSource).toBe('perplexity')
  })

  it('parses LibreChat, TypingMind, OpenRouter, and JSONL exports', () => {
    const libre = parseImportedChats(
      JSON.stringify({
        conversationId: 'lc-1',
        endpoint: 'openAI',
        title: 'Libre',
        messages: [
          {
            messageId: 'm1',
            isCreatedByUser: true,
            text: 'First',
            children: [
              { messageId: 'm2a', isCreatedByUser: false, text: 'Retry 1' },
              { messageId: 'm2b', isCreatedByUser: false, text: 'Retry 2' }
            ]
          }
        ]
      }),
      { now: FIXED_NOW }
    )
    expect(libre.detectedSource).toBe('librechat')
    expect(libre.chats[0].messages.map((m) => m.text)).toEqual(['First', 'Retry 2'])

    const typing = parseImportedChats(
      JSON.stringify({
        data: {
          chats: [
            { chatID: 'tm-1', chatTitle: 'Typing', messages: [{ role: 'user', content: 'Hey' }] }
          ]
        }
      }),
      { now: FIXED_NOW }
    )
    expect(typing.detectedSource).toBe('typingmind')
    expect(typing.chats[0].title).toBe('Typing')

    const openrouter = parseImportedChats(
      JSON.stringify({
        version: 1,
        characters: { u1: { type: 'user' }, a1: { type: 'model' } },
        messages: {
          b: { characterId: 'a1', content: 'World', createdAt: 2000 },
          a: { characterId: 'u1', content: 'Hello', createdAt: 1000 }
        }
      }),
      { now: FIXED_NOW }
    )
    expect(openrouter.detectedSource).toBe('openrouter')
    expect(openrouter.chats[0].messages.map((m) => `${m.role}:${m.text}`)).toEqual([
      'user:Hello',
      'assistant:World'
    ])

    const jsonl = parseImportedChats(
      [
        JSON.stringify({ conversation_id: 'c1', role: 'user', content: 'One' }),
        'not json',
        JSON.stringify({ conversation_id: 'c1', role: 'assistant', content: 'Two' }),
        JSON.stringify({ title: 'Inline', messages: [{ role: 'user', content: 'Three' }] })
      ].join('\n'),
      { fileName: 'export.jsonl', now: FIXED_NOW }
    )
    expect(jsonl.detectedSource).toBe('jsonl')
    expect(jsonl.chats).toHaveLength(2)
    expect(jsonl.errors[0]).toContain('Skipped 1')
  })

  it('parses Markdown transcripts ignoring fenced code markers, plain text, and source overrides', () => {
    const md = [
      '---',
      'title: Code example',
      'model: claude-sonnet',
      '---',
      '## User',
      'Show markdown example:',
      '```markdown',
      '## Assistant',
      'Not a split',
      '```',
      '**Assistant:** Here it is.'
    ].join('\n')
    const parsed = parseImportedChats(md, { fileName: 'chat.md', now: FIXED_NOW })
    expect(parsed.detectedSource).toBe('markdown')
    expect(parsed.chats[0].title).toBe('Code example')
    expect(parsed.chats[0].messages).toHaveLength(2)
    expect(parsed.chats[0].messages[0].text).toContain('Not a split')
    expect(parsed.chats[0].messages[1].text).toBe('Here it is.')

    const forced = parseImportedChats(md, { source: 'text', now: FIXED_NOW })
    expect(forced.detectedSource).toBe('text')
    expect(forced.chats[0].source).toBe('text')

    const plain = parseImportedChats('You: Ping\nAssistant: Pong', { now: FIXED_NOW })
    expect(plain.chats[0].messages).toEqual([
      { role: 'user', text: 'Ping' },
      { role: 'assistant', text: 'Pong' }
    ])

    const formatted = formatImportedChatMarkdown(parsed.chats[0])
    expect(formatted).toContain('# Code example')
    expect(formatted).toContain('## User')
    expect(formatted).toContain('## Assistant')
    const clipped = buildImportedChatCapturedText([{ role: 'user', text: 'x'.repeat(1000) }], 300)
    expect(clipped.startsWith('[earlier messages omitted]')).toBe(true)
    expect(clipped.length).toBeLessThanOrEqual(300)
  })

  it('handles adversarial whitespace and outer-cell patterns in linear time', () => {
    const startHtml = performance.now()
    expect(stripHtmlBounded(`${' '.repeat(25_000)}x   \t\ny\t  `)).toBe('x\ny')
    expect(performance.now() - startHtml).toBeLessThan(200)

    const startMd = performance.now()
    expect(looksLikeMarkdownTranscript(`## User${' '.repeat(25_000)}!`)).toBe(false)
    expect(looksLikeMarkdownTranscript('## User   :\nHello')).toBe(true)
    expect(performance.now() - startMd).toBeLessThan(200)

    const startGemini = performance.now()
    const adversarial = `<!doctype html><div>${'a'.repeat(200_000)}${'outer-cell '.repeat(1_000)}`
    expect(parseGeminiTakeoutHtml(adversarial, { now: FIXED_NOW }).chats).toEqual([])
    expect(performance.now() - startGemini).toBeLessThan(500)

    const unclosedDiv = `<div ${'a'.repeat(200_000)}${'outer-cell '.repeat(1_000)}`
    expect(parseGeminiTakeoutHtml(unclosedDiv, { now: FIXED_NOW }).chats).toEqual([])
  })

  it('preserves UTF-16 alignment around Turkish İ, blocks HTML edge tags/entities, and skips CSS outer-cell rules', () => {
    const turkish = `${'İ'.repeat(20)}<script>alert(1)</script><p>hi</p>`
    expect(stripHtmlBounded(turkish)).toBe(`${'İ'.repeat(20)}hi`)

    expect(stripHtmlBounded('<script>bad</scriptfoo>still-bad</script>ok')).toBe('ok')
    expect(stripHtmlBounded('<iframe src="x">nope</iframe><template>hidden</template>keep')).toBe(
      'keep'
    )
    expect(stripHtmlBounded('&toString; &constructor; &amp;')).toBe('&toString; &constructor; &')

    const geminiHtml = `<!doctype html><html><head><style>.outer-cell{margin:0}.outer-cell{padding:0}</style></head><body>
      ${'İ'.repeat(50)}
      <div class="outer-cell">Prompted First<br>Jan 1, 1969, 1:00:00 AM UTC<br>Reply mentions .outer-cell safely</div>
      <div class="outer-cell">Prompted Second<br>Dec 2, 2026, 8:00:00 AM UTC<br>Done</div>
    </body></html>`
    const two = parseGeminiTakeoutHtml(geminiHtml, { maxConversations: 2, now: FIXED_NOW })
    expect(two.truncated).toBe(false)
    expect(two.chats.map((chat) => chat.title)).toEqual(['First', 'Second'])
    expect(two.chats[0].messages[0].timestamp).toBeUndefined()
    expect(two.chats[0].messages[1].text).toContain('outer-cell')

    const one = parseGeminiTakeoutHtml(geminiHtml, { maxConversations: 1, now: FIXED_NOW })
    expect(one.truncated).toBe(true)
    expect(one.chats.map((chat) => chat.title)).toEqual(['First'])

    const htmForced = parseImportedChats(geminiHtml, {
      source: 'gemini',
      fileName: 'MyActivity.HTM',
      now: FIXED_NOW
    })
    expect(htmForced.chats).toHaveLength(2)
  })

  it('bounds timestamps and unwraps $date iteratively without stack overflow', () => {
    expect(normalizeTimestamp(MAX_TIMESTAMP_MS)).toBe(MAX_TIMESTAMP_MS)
    expect(normalizeTimestamp(MAX_TIMESTAMP_MS + 1)).toBeUndefined()
    expect(normalizeTimestamp(1e16)).toBeUndefined()
    expect(normalizeTimestamp('1700000000000000000')).toBeUndefined()
    expect(normalizeTimestamp(-1)).toBeUndefined()
    expect(normalizeTimestamp(0)).toBeUndefined()
    expect(normalizeTimestamp(Number.NaN)).toBeUndefined()
    expect(normalizeTimestamp(Number.POSITIVE_INFINITY)).toBeUndefined()
    expect(normalizeTimestamp('1899-01-01T00:00:00Z')).toBeUndefined()
    expect(normalizeTimestamp({ $date: { $numberLong: '1700000000000' } })).toBe(1700000000000)

    let deeplyNested: unknown = 1700000000
    for (let i = 0; i < 20_000; i++) {
      deeplyNested = { $date: deeplyNested }
    }
    expect(normalizeTimestamp(deeplyNested)).toBeUndefined()

    expect(formatIsoTimestamp(1e16)).toBe('')
    expect(formatIsoTimestamp(Number.NaN)).toBe('')
    const parsed = parseImportedChats(
      JSON.stringify([
        {
          id: 'bad-ts',
          title: 'Future',
          create_time: 1e20,
          chat_messages: [{ sender: 'human', text: 'Hi', created_at: '1700000000000000000' }]
        }
      ]),
      { now: FIXED_NOW }
    )
    expect(parsed.chats).toHaveLength(1)
    expect(parsed.chats[0].createdAt).toBe(FIXED_NOW)
    expect(() => formatImportedChatMarkdown(parsed.chats[0])).not.toThrow()
  })

  it('retains trailing messages on huge ChatGPT chains, tolerates null numeric keys, and guards proto keys', () => {
    const total = IMPORTED_CHAT_LIMITS.maxMessagesPerChat + 5_000
    const mapping: Record<string, unknown> = { '0': null }
    for (let i = 0; i < total; i++) {
      mapping[`n${i}`] = {
        id: `n${i}`,
        parent: i === 0 ? null : `n${i - 1}`,
        children: i + 1 < total ? [`n${i + 1}`] : [],
        message: {
          author: { role: i % 2 === 0 ? 'user' : 'assistant' },
          content: { parts: [`msg-${i}`] }
        }
      }
    }
    const raw = JSON.stringify({
      id: 'long-chain',
      title: 'Long',
      current_node: `n${total - 1}`,
      mapping
    })
    expect(detectImportedChatSource(raw, 'conversations.json')).toBe('chatgpt')
    const parsed = parseImportedChats(raw, { now: FIXED_NOW })
    expect(parsed.chats).toHaveLength(1)
    expect(parsed.chats[0].messages).toHaveLength(IMPORTED_CHAT_LIMITS.maxMessagesPerChat)
    expect(parsed.chats[0].messages[0].text).toBe('msg-5000')
    expect(parsed.chats[0].messages.at(-1)?.text).toBe(`msg-${total - 1}`)

    const openrouterProto = parseImportedChats(
      '{"version":1,"characters":{},"messages":{"a":{"characterId":"__proto__","content":"Ignored"}}}',
      { now: FIXED_NOW }
    )
    expect(openrouterProto.chats).toEqual([])
  })

  it('rejects unknown sources, handles inline backticks and Query headings, and caps JSONL with grouped buckets', () => {
    for (const badSource of ['bogus', '']) {
      const res = parseImportedChats('{"a":1}', {
        source: badSource as unknown as ImportedChatSourceOption,
        now: FIXED_NOW
      })
      expect(res.chats).toEqual([])
      expect(res.detectedSource).toBeNull()
      expect(res.errors[0]).toContain('Unsupported import source')
    }

    const md = ['## Query', '```npm test```', '## Assistant', 'All green.'].join('\n')
    const mdParsed = parseImportedChats(md, { fileName: 'q.md', now: FIXED_NOW })
    expect(mdParsed.chats[0].messages).toEqual([
      { role: 'user', text: '```npm test```' },
      { role: 'assistant', text: 'All green.' }
    ])

    const jsonl = [
      JSON.stringify({ conversation_id: 'g1', role: 'user', content: 'Keep grouped' }),
      JSON.stringify({ conversation_id: 'g2', role: 'user', content: 'Second grouped' }),
      JSON.stringify({
        title: 'Embedded',
        messages: [{ role: 'user', content: 'Should truncate' }]
      })
    ].join('\n')
    const capped = parseJsonlTranscript(jsonl, { maxConversations: 2, now: FIXED_NOW })
    expect(capped.truncated).toBe(true)
    expect(capped.chats.map((chat) => chat.id)).toEqual(['g1', 'g2'])
  })
})

import { strToU8, zipSync } from 'fflate'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IMPORTED_CHAT_LIMITS, type ImportedChat } from '../../../shared/imported-chats'
import { createIngestBatchState, ingestParsedChats } from '../ingest'
import { readImportedChatsManifest } from '../manifest'
import { createImportedChatsStore } from '../store'

describe('imported-chats store and archive security', () => {
  let workDir: string
  let storeDir: string

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'ceruden-imported-chats-'))
    storeDir = join(workDir, 'store')
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('writes private 0o700 dir and 0o600 files, deduplicates by SHA-256, and reads/deletes', async () => {
    const store = createImportedChatsStore({ rootDir: storeDir })
    const first = await store.importText({
      text: '## User\nHello world\n\n## Assistant\nHi there',
      fileName: 'greeting.md'
    })
    expect(first.importedCount).toBe(1)
    expect(first.duplicateCount).toBe(0)
    const item = first.imported[0]
    expect(item.contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(item.transcriptPath).toBe(join(storeDir, `${item.id}.md`))

    if (process.platform !== 'win32') {
      const dirMode = (await stat(storeDir)).mode & 0o777
      const mdMode = (await stat(item.transcriptPath)).mode & 0o777
      const manifestMode = (await stat(join(storeDir, 'manifest.json'))).mode & 0o777
      expect(dirMode).toBe(0o700)
      expect(mdMode).toBe(0o600)
      expect(manifestMode).toBe(0o600)
    }

    const dup = await store.importText({
      text: '## User\nHello world\n\n## Assistant\nHi there',
      fileName: 'greeting.md'
    })
    expect(dup.importedCount).toBe(0)
    expect(dup.duplicateCount).toBe(1)

    const listed = await store.list({ query: 'hello' })
    expect(listed).toHaveLength(1)
    expect(await store.list({ query: 'nonexistent-xyz' })).toEqual([])

    const detail = await store.read(item.id)
    expect(detail).not.toBeNull()
    expect(detail?.markdown).toContain('# greeting')
    expect(detail?.capturedText).toContain('Hi there')

    const removed = await store.remove(item.id)
    expect(removed).toEqual({ deleted: true })
    expect(await store.list()).toEqual([])
    await expect(readFile(item.transcriptPath, 'utf8')).rejects.toThrow()
  })

  it('streams ZIP archives, ignores non-text and __MACOSX entries, and handles stored + deflated', async () => {
    const store = createImportedChatsStore({ rootDir: storeDir })
    const bigStored = `## User\n${'alpha '.repeat(60_000)}\n\n## Assistant\nomega`
    const zipBytes = zipSync({
      'conversations.json': [
        strToU8(
          JSON.stringify([
            { uuid: 'c1', name: 'Claude chat', chat_messages: [{ sender: 'human', text: 'Hi' }] }
          ])
        ),
        { level: 6 }
      ],
      'user.json': [strToU8(JSON.stringify({ id: 'u1', email: 'a@example.com' })), { level: 6 }],
      'notes/big.md': [strToU8(bigStored), { level: 0 }],
      'image.png': [new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { level: 0 }],
      '__MACOSX/._conversations.json': [strToU8('junk'), { level: 0 }]
    })
    const zipPath = join(workDir, 'export.zip')
    await writeFile(zipPath, zipBytes)

    const result = await store.importFiles([zipPath])
    expect(result.importedCount).toBe(2)
    expect(result.errors).toEqual([])
    const bigItem = result.imported.find((entry) => entry.title === 'big')
    expect(bigItem).toBeDefined()
    const bigDetail = bigItem ? await store.read(bigItem.id) : null
    expect(bigDetail?.markdown).toContain('omega')
  })

  it('rejects ZIP path traversal, absolute paths, backslashes, entry cap, and member size cap', async () => {
    const store = createImportedChatsStore({
      rootDir: storeDir,
      archiveLimits: { maxMemberBytes: 1024 }
    })

    for (const badName of ['../evil.json', '/etc/passwd.txt', 'dir\\evil.md', 'C:/win.txt']) {
      const zipPath = join(workDir, `bad-${encodeURIComponent(badName)}.zip`)
      await writeFile(zipPath, zipSync({ [badName]: strToU8('hello') }))
      const res = await store.importFiles([zipPath])
      expect(res.importedCount).toBe(0)
      expect(res.errors.length).toBeGreaterThan(0)
    }

    const tooMany: Record<string, Uint8Array> = {}
    for (let i = 0; i < 501; i++) {
      tooMany[`f${i}.txt`] = strToU8('x')
    }
    const manyPath = join(workDir, 'many.zip')
    await writeFile(manyPath, zipSync(tooMany, { level: 0 }))
    const manyRes = await store.importFiles([manyPath])
    expect(manyRes.errors[0]).toContain('500-entry')

    const bombPath = join(workDir, 'bomb.zip')
    await writeFile(bombPath, zipSync({ 'big.txt': strToU8('a'.repeat(50_000)) }, { level: 9 }))
    const bombRes = await store.importFiles([bombPath])
    expect(bombRes.importedCount).toBe(0)
    expect(bombRes.errors[0]).toContain('uncompressed size limit')
  })

  it('enforces per-chat 4 MB cap, paste cap, and blocks path traversal / symlinks on read and delete', async () => {
    const store = createImportedChatsStore({ rootDir: storeDir, maxPasteBytes: 1024 })
    const bigPaste = await store.importText({ text: 'a'.repeat(2048) })
    expect(bigPaste.importedCount).toBe(0)
    expect(bigPaste.errors[0]).toContain('limit')

    const chatCapStore = createImportedChatsStore({ rootDir: storeDir })
    const hugePath = join(workDir, 'huge.txt')
    await writeFile(hugePath, 'z'.repeat(4 * 1024 * 1024 + 500), 'utf8')
    const hugeRes = await chatCapStore.importFiles([hugePath])
    expect(hugeRes.importedCount).toBe(0)
    expect(hugeRes.skippedCount).toBe(1)
    expect(hugeRes.errors[0]).toContain('4 MB')

    const seeded = await chatCapStore.importText({ text: '## User\nKeep me' })
    const id = seeded.imported[0].id
    for (const badId of [
      '../manifest',
      '../../etc/passwd',
      'a/b',
      'a\\b',
      '.',
      '..',
      '',
      `${id}.md`
    ]) {
      expect(await chatCapStore.read(badId)).toBeNull()
      expect(await chatCapStore.remove(badId)).toEqual({ deleted: false })
    }

    const outside = join(workDir, 'secret.txt')
    await writeFile(outside, 'top-secret', 'utf8')
    await rm(join(storeDir, `${id}.md`))
    await symlink(outside, join(storeDir, `${id}.md`))
    expect(await chatCapStore.read(id)).toBeNull()
    expect(await chatCapStore.remove(id)).toEqual({ deleted: false })
    expect(await readFile(outside, 'utf8')).toBe('top-secret')
  })

  it('rejects spoofed-header, data-descriptor, cumulative, and queued-byte ZIP caps while preserving chunk-spanning entries', async () => {
    const buildSingleDeflateZip = (
      name: string,
      payload: Buffer,
      options: { spoofSize?: number; dataDescriptor?: boolean } = {}
    ): Buffer => {
      const nameBuf = Buffer.from(name)
      const comp = deflateRawSync(payload, { level: 9 })
      const checksum = crc32(payload) >>> 0
      const useDd = options.dataDescriptor === true
      const flags = useDd ? 0x0008 : 0
      const claimedSize = options.spoofSize ?? payload.length
      const lfh = Buffer.alloc(30 + nameBuf.length)
      lfh.writeUInt32LE(0x04034b50, 0)
      lfh.writeUInt16LE(20, 4)
      lfh.writeUInt16LE(flags, 6)
      lfh.writeUInt16LE(8, 8)
      lfh.writeUInt32LE(useDd ? 0 : checksum, 14)
      lfh.writeUInt32LE(useDd ? 0 : comp.length, 18)
      lfh.writeUInt32LE(useDd ? 0 : claimedSize, 22)
      lfh.writeUInt16LE(nameBuf.length, 26)
      nameBuf.copy(lfh, 30)
      const dd = useDd ? Buffer.alloc(16) : Buffer.alloc(0)
      if (useDd) {
        dd.writeUInt32LE(0x08074b50, 0)
        dd.writeUInt32LE(checksum, 4)
        dd.writeUInt32LE(comp.length, 8)
        dd.writeUInt32LE(payload.length, 12)
      }
      const cdh = Buffer.alloc(46 + nameBuf.length)
      cdh.writeUInt32LE(0x02014b50, 0)
      cdh.writeUInt16LE(20, 4)
      cdh.writeUInt16LE(20, 6)
      cdh.writeUInt16LE(flags, 8)
      cdh.writeUInt16LE(8, 10)
      cdh.writeUInt32LE(checksum, 16)
      cdh.writeUInt32LE(comp.length, 20)
      cdh.writeUInt32LE(claimedSize, 24)
      cdh.writeUInt16LE(nameBuf.length, 28)
      nameBuf.copy(cdh, 46)
      const eocd = Buffer.alloc(22)
      eocd.writeUInt32LE(0x06054b50, 0)
      eocd.writeUInt16LE(1, 8)
      eocd.writeUInt16LE(1, 10)
      eocd.writeUInt32LE(cdh.length, 12)
      eocd.writeUInt32LE(lfh.length + comp.length + dd.length, 16)
      return Buffer.concat([lfh, comp, dd, cdh, eocd])
    }

    const cappedStore = createImportedChatsStore({
      rootDir: storeDir,
      archiveLimits: {
        maxMemberBytes: 4096,
        maxArchiveUncompressedBytes: 6000,
        maxQueuedBytes: 5000
      }
    })
    const spoofPath = join(workDir, 'spoof.zip')
    await writeFile(
      spoofPath,
      buildSingleDeflateZip('a.txt', Buffer.alloc(50_000), { spoofSize: 8 })
    )
    expect((await cappedStore.importFiles([spoofPath])).errors[0]).toContain(
      'uncompressed size limit'
    )

    const ddPath = join(workDir, 'dd.zip')
    await writeFile(
      ddPath,
      buildSingleDeflateZip('a.txt', Buffer.alloc(50_000), { dataDescriptor: true })
    )
    expect((await cappedStore.importFiles([ddPath])).errors[0]).toContain('uncompressed size limit')

    const multiPath = join(workDir, 'multi.zip')
    await writeFile(
      multiPath,
      zipSync(
        {
          'a.txt': [strToU8('a'.repeat(3500)), { level: 9 }],
          'b.txt': [strToU8('b'.repeat(3500)), { level: 9 }]
        },
        { level: 9 }
      )
    )
    expect((await cappedStore.importFiles([multiPath])).errors[0]).toContain(
      'total uncompressed size limit'
    )

    const queuedStore = createImportedChatsStore({
      rootDir: join(workDir, 'queued'),
      archiveLimits: {
        maxMemberBytes: 4096,
        maxArchiveUncompressedBytes: 50_000,
        maxQueuedBytes: 5000
      }
    })
    expect((await queuedStore.importFiles([multiPath])).errors[0]).toContain(
      'too much uncompressed data'
    )

    // Exact 500 stored entries span multiple 8 KB read chunks; none may be dropped by buffer aliasing.
    const exact500: Record<string, Uint8Array> = {}
    for (let i = 0; i < 500; i++) {
      exact500[`f${i}.txt`] = strToU8(`msg-${i}`)
    }
    const boundaryPath = join(workDir, 'exact500.zip')
    await writeFile(boundaryPath, zipSync(exact500, { level: 0 }))
    const boundaryStore = createImportedChatsStore({ rootDir: join(workDir, 'boundary') })
    const boundaryRes = await boundaryStore.importFiles([boundaryPath])
    expect(boundaryRes.errors).toEqual([])
    expect(boundaryRes.importedCount).toBe(500)
  })

  it('suppresses ChatGPT companion errors, allows >500 ignored attachments, and reports empty/corrupt ZIPs', async () => {
    const store = createImportedChatsStore({ rootDir: storeDir })
    const chatGptPayload = JSON.stringify([
      {
        conversation_id: 'cg-1',
        title: 'Real chat',
        current_node: 'n1',
        mapping: {
          n1: {
            id: 'n1',
            parent: null,
            children: [],
            message: { author: { role: 'user' }, content: { parts: ['Hello'] } }
          }
        }
      }
    ])
    const entries: Record<string, Uint8Array> = {
      'conversations.json': strToU8(chatGptPayload),
      'chat.html': strToU8('<!doctype html><html><body>ChatGPT export</body></html>'),
      'user.json': strToU8(JSON.stringify({ id: 'u1' }))
    }
    for (let i = 0; i < 550; i++) {
      entries[`att-${i}.png`] = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    }
    const zipPath = join(workDir, 'chatgpt.zip')
    await writeFile(zipPath, zipSync(entries, { level: 0 }))

    const autoRes = await store.importFiles([zipPath])
    expect(autoRes.errors).toEqual([])
    expect(autoRes.importedCount).toBe(1)

    const forcedStore = createImportedChatsStore({ rootDir: join(workDir, 'forced') })
    const forcedRes = await forcedStore.importFiles([zipPath], { source: 'chatgpt' })
    expect(forcedRes.errors).toEqual([])
    expect(forcedRes.importedCount).toBe(1)

    for (const [fileName, bytes, expected] of [
      ['empty.zip', Buffer.alloc(0), 'empty or not a valid ZIP'],
      ['garbage.zip', Buffer.from('not a zip at all'), 'empty or not a valid ZIP'],
      ['trunc.zip', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]), 'empty or not a valid ZIP'],
      [
        'only-png.zip',
        Buffer.from(zipSync({ 'a.png': new Uint8Array([1]) })),
        'no supported chat files'
      ]
    ] as const) {
      const badPath = join(workDir, fileName)
      await writeFile(badPath, bytes)
      const res = await store.importFiles([badPath])
      expect(res.importedCount).toBe(0)
      expect(res.errors[0]).toContain(expected)
    }

    const fullZip = Buffer.from(zipSync({ 'note.txt': strToU8('hello world from truncated zip') }))
    const midTruncPath = join(workDir, 'mid-trunc.zip')
    await writeFile(midTruncPath, fullZip.subarray(0, 48))
    const midRes = await store.importFiles([midTruncPath])
    expect(midRes.importedCount).toBe(0)
    expect(midRes.errors[0]).toMatch(/invalid zip data|ended unexpectedly/i)
  })

  it('does not spend maxConversations on duplicates, avoids double truncation counts, and caps query length', async () => {
    const store = createImportedChatsStore({ rootDir: storeDir, maxConversations: 3 })
    const makePayload = (count: number): string =>
      JSON.stringify(
        Array.from({ length: count }, (_, i) => ({
          uuid: `c-${i}`,
          name: `Chat ${i}`,
          chat_messages: [{ sender: 'human', text: `Body ${i}` }]
        }))
      )

    const first = await store.importText({ text: makePayload(5) })
    expect(first.importedCount).toBe(3)
    expect(first.truncatedCount).toBe(1)

    const second = await store.importText({ text: makePayload(5) })
    expect(second.duplicateCount).toBe(3)
    expect(second.importedCount).toBe(2)
    expect(second.truncatedCount).toBe(0)

    const exactStore = createImportedChatsStore({
      rootDir: join(workDir, 'exact'),
      maxConversations: 3
    })
    expect((await exactStore.importText({ text: makePayload(3) })).truncatedCount).toBe(0)

    const overByOneStore = createImportedChatsStore({
      rootDir: join(workDir, 'over'),
      maxConversations: 3
    })
    expect((await overByOneStore.importText({ text: makePayload(4) })).truncatedCount).toBe(1)

    const longQuery = `${'chat 0'.padEnd(IMPORTED_CHAT_LIMITS.maxQueryChars, ' ')}ignored-tail`
    expect((await store.list({ query: longQuery })).map((chat) => chat.title)).toEqual(['Chat 0'])
  })

  it('backs up corrupt manifests, filters invalid timestamps, ignores symlinked manifests, and isolates per-chat errors', async () => {
    await mkdir(storeDir, { recursive: true })
    await writeFile(join(storeDir, 'manifest.json'), '{not-valid-json', 'utf8')
    const store = createImportedChatsStore({ rootDir: storeDir })
    const imported = await store.importText({ text: '## User\nRecovered' })
    expect(imported.importedCount).toBe(1)
    const files = await readdir(storeDir)
    const backups = files.filter(
      (name) => name.startsWith('manifest.json.') && name.endsWith('.corrupt')
    )
    expect(backups).toHaveLength(1)
    expect(await readFile(join(storeDir, backups[0]), 'utf8')).toBe('{not-valid-json')

    const validEntry = imported.imported[0]
    await writeFile(
      join(storeDir, 'manifest.json'),
      JSON.stringify({
        version: 1,
        chats: [validEntry, { ...validEntry, id: 'bad', updatedAt: 1e20 }]
      }),
      'utf8'
    )
    expect((await store.list()).map((chat) => chat.id)).toEqual([validEntry.id])

    const symDir = join(workDir, 'sym-store')
    await mkdir(symDir, { recursive: true })
    const outside = join(workDir, 'outside.json')
    await writeFile(outside, JSON.stringify({ version: 1, chats: [validEntry] }), 'utf8')
    await symlink(outside, join(symDir, 'manifest.json'))
    const symStore = createImportedChatsStore({ rootDir: symDir })
    expect(await symStore.list()).toEqual([])
    await symStore.importText({ text: '## User\nFresh' })
    expect(await readFile(outside, 'utf8')).toContain(validEntry.id)

    const isoDir = join(workDir, 'iso-store')
    await mkdir(isoDir, { recursive: true })
    const manifest = await readImportedChatsManifest(isoDir)
    const state = createIngestBatchState()
    const baseChat = (id: string, title: string): ImportedChat => ({
      id,
      source: 'markdown',
      sourceLabel: 'Markdown',
      title,
      createdAt: Date.parse('2026-12-18T12:00:00.000Z'),
      updatedAt: Date.parse('2026-12-18T12:00:00.000Z'),
      messages: [{ role: 'user', text: title }],
      contentHash: id
    })
    const brokenChat = { ...baseChat('bad', 'Boom'), title: null } as unknown as ImportedChat
    await ingestParsedChats(
      isoDir,
      manifest,
      new Set(),
      [baseChat('g1', 'Good 1'), brokenChat, baseChat('g2', 'Good 2')],
      state,
      {
        maxConversations: 10,
        maxChatBytes: IMPORTED_CHAT_LIMITS.maxChatBytes
      }
    )
    expect(state.imported.map((chat) => chat.title)).toEqual(['Good 1', 'Good 2'])
    expect(state.skippedCount).toBe(1)
    expect((await readdir(isoDir)).filter((name) => name.endsWith('.md'))).toHaveLength(2)
  })
})

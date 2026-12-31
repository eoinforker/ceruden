import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { OwnBackgroundFiles } from './own-background-files'

describe('OwnBackgroundFiles', () => {
  let root: string
  let files: OwnBackgroundFiles

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'own-background-'))
    await mkdir(join(root, 'backgrounds'))
    await writeFile(join(root, 'secret.mp4'), 'secret')
    await writeFile(join(root, 'backgrounds', 'planted.mp4'), 'planted')
    files = new OwnBackgroundFiles(join(root, 'backgrounds'))
  })

  it('serves a video it stored by range, and forgets it once discarded', async () => {
    await writeFile(join(root, 'Holiday.MP4'), '0123456789')
    const url = `ceruden-background://own/${await files.addVideo(join(root, 'Holiday.MP4'))}`
    const part = await files.respond(new Request(url, { headers: { range: 'bytes=2-5' } }))
    expect(part.status).toBe(206)
    expect(part.headers.get('content-type')).toBe('video/mp4')
    expect(await part.text()).toBe('2345')
    await files.discard(url.split('/').at(-1)!)
    expect((await files.respond(new Request(url))).status).toBe(404)
  })

  it('serves and deletes nothing it did not name itself', async () => {
    for (const name of ['../secret.mp4', '..%2Fsecret.mp4', 'planted.mp4', '']) {
      const response = await files.respond(new Request(`ceruden-background://own/${name}`))
      expect(response.status).toBe(404)
      await files.discard(name)
    }
    expect(await readdir(root)).toContain('secret.mp4')
    expect(await readdir(join(root, 'backgrounds'))).toEqual(['planted.mp4'])
  })

  it('refuses bytes that are not a picture', async () => {
    await expect(files.addImage(Buffer.from('<svg onload="x"/>'))).rejects.toThrow()
    await expect(files.addVideo(join(root, 'secret.html'))).rejects.toThrow()
  })
})

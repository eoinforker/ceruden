import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, open, rm, stat, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { ownBackgroundMimeType } from '../../shared/appearance/own-background'
import { readPluginImageHeader } from '../../shared/plugins/images/plugin-image-format'
import { createMediaRangeResponse } from '../media/media-range-response'

export const OWN_BACKGROUND_VIDEO_MAX_BYTES = 200 * 1024 * 1024
const SAVED_IMAGE_MAX_BYTES = 12 * 1024 * 1024

export class OwnBackgroundFiles {
  constructor(private readonly dir: string) {}

  async addVideo(source: string): Promise<string> {
    const fileName = `${randomUUID()}${extname(source).toLowerCase()}`
    const target = this.pathOf(fileName)
    if (!target) {
      throw new Error('Unsupported background video')
    }
    await mkdir(this.dir, { recursive: true })
    try {
      await copyFile(source, target)
    } catch (error) {
      await rm(target, { force: true })
      throw error
    }
    return fileName
  }

  /** `bytes` is the shrunk copy the renderer drew, so only its own format is accepted. */
  async addImage(bytes: Uint8Array): Promise<string> {
    const info = bytes.byteLength <= SAVED_IMAGE_MAX_BYTES ? readPluginImageHeader(bytes) : null
    if (!info || typeof info === 'string' || info.format !== 'webp') {
      throw new Error('Unsupported background image')
    }
    const fileName = `${randomUUID()}.webp`
    await mkdir(this.dir, { recursive: true })
    await writeFile(join(this.dir, fileName), bytes)
    return fileName
  }

  async discard(fileName: string): Promise<void> {
    const path = this.pathOf(fileName)
    if (path) {
      await rm(path, { force: true })
    }
  }

  async respond(request: Request): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405 })
    }
    const url = new URL(request.url)
    const fileName = url.pathname.slice(1)
    const path = url.host === 'own' ? this.pathOf(fileName) : null
    const mimeType = ownBackgroundMimeType(fileName)
    if (!path || !mimeType) {
      return new Response(null, { status: 404 })
    }
    try {
      const { size } = await stat(path)
      const handle = await open(path, 'r')
      const response = await createMediaRangeResponse(request, mimeType, {
        size,
        read: async (offset, length) => {
          const buffer = Buffer.alloc(length)
          const { bytesRead } = await handle.read(buffer, 0, length, offset)
          return buffer.subarray(0, bytesRead)
        },
        close: () => handle.close()
      })
      response.headers.set('X-Content-Type-Options', 'nosniff')
      return response
    } catch {
      return new Response(null, { status: 404 })
    }
  }

  private pathOf(fileName: string): string | null {
    return ownBackgroundMimeType(fileName) ? join(this.dir, fileName) : null
  }
}

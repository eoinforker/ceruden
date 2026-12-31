import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import type {
  BrowserEvalResult,
  BrowserScreenshotResult
} from '../../shared/browser/runtime/runtime-browser-contracts'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { getPresentStringFlag, getRequiredStringFlag } from '../arguments/flags'
import type { CommandHandler } from '../dispatch/dispatch'
import { toWslCallerPath } from '../hosts/wsl-caller-distro'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { getBrowserCommandTarget } from './browser-command-target'
import { getOptionalElementTargetFlag } from './browser-interact-flags'
import {
  createWalkthrough,
  readWalkthrough,
  WALKTHROUGH_MAX_STEPS,
  walkthroughFolder,
  writeWalkthrough,
  type WalkthroughStep
} from './walkthrough/walkthrough-files'
import { walkthroughPage, walkthroughSummary } from './walkthrough/walkthrough-page'

const Size = lazyZodSchema(() =>
  z.object({ width: z.number().positive(), height: z.number().positive() })
)
const Box = lazyZodSchema(() =>
  z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
)
const SIZE_SCRIPT = 'JSON.stringify({ width: innerWidth, height: innerHeight })'

type CommandArgs = Parameters<CommandHandler>[0]

function printLocal<TResult>(
  result: TResult,
  json: boolean,
  format: (value: TResult) => string
): void {
  printResult({ id: 'local', ok: true, result, _meta: { runtimeId: 'local' } }, json, format)
}

function resultFlag(flags: CommandArgs['flags']): WalkthroughStep['result'] {
  if (flags.has('passed') && flags.has('failed')) {
    throw new RuntimeClientError('invalid_argument', 'Use --passed or --failed, not both')
  }
  return flags.has('passed') ? 'passed' : flags.has('failed') ? 'failed' : undefined
}

/** A point is a nicety: the element may be gone once the step has happened. */
async function pointAt(
  { client }: CommandArgs,
  element: string | undefined,
  target: Awaited<ReturnType<typeof getBrowserCommandTarget>>,
  size: { width: number; height: number }
): Promise<WalkthroughStep['point']> {
  if (!element) {
    return undefined
  }
  const answer = await client
    .call<unknown>('browser.get', { what: 'box', selector: element, ...target })
    .catch(() => null)
  const box = Box.safeParse(answer?.result)
  if (!box.success) {
    return undefined
  }
  const x = (box.data.x + box.data.width / 2) / size.width
  const y = (box.data.y + box.data.height / 2) / size.height
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : undefined
}

export const BROWSER_WALKTHROUGH_HANDLERS: Record<string, CommandHandler> = {
  'walkthrough start': async ({ flags, json }) => {
    const id = createWalkthrough(walkthroughFolder().path, getRequiredStringFlag(flags, 'title'))
    printLocal({ id }, json, () => `Walkthrough started: ${id}`)
  },
  'walkthrough step': async (args) => {
    const { flags, client, cwd, json } = args
    const id = getRequiredStringFlag(flags, 'id')
    const text = getRequiredStringFlag(flags, 'text')
    const result = resultFlag(flags)
    const folder = walkthroughFolder().path
    const walkthrough = readWalkthrough(folder, id)
    if (walkthrough.steps.length >= WALKTHROUGH_MAX_STEPS) {
      throw new RuntimeClientError(
        'invalid_argument',
        `A walkthrough holds ${WALKTHROUGH_MAX_STEPS} steps. Finish this one and start another.`
      )
    }
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const shot = await client.call<BrowserScreenshotResult>('browser.screenshot', {
      format: 'jpeg',
      ...target
    })
    const measured = await client.call<BrowserEvalResult>('browser.eval', {
      expression: SIZE_SCRIPT,
      ...target
    })
    const size = Size.parse(JSON.parse(String(measured.result.result)))
    const element = getOptionalElementTargetFlag(flags)
    const point = await pointAt(args, element, target, size)
    const number = walkthrough.steps.length + 1
    const image = `walkthrough-${id}-${String(number).padStart(2, '0')}.${shot.result.format === 'png' ? 'png' : 'jpg'}`
    writeFileSync(join(folder, image), Buffer.from(shot.result.data, 'base64'), { mode: 0o600 })
    const note = getPresentStringFlag(flags, 'note')
    writeWalkthrough(folder, id, {
      ...walkthrough,
      steps: [...walkthrough.steps, { text, note, result, image, ...size, point }]
    })
    const path = toWslCallerPath(join(folder, image))
    printLocal({ id, step: number, path, pointer: point !== undefined }, json, () =>
      [
        `Step ${number} added. Picture: ${path}`,
        ...(element && !point ? ["That element isn't on screen now, so no pointer is shown."] : [])
      ].join('\n')
    )
  },
  'walkthrough finish': async ({ flags, cwd, json }) => {
    const id = getRequiredStringFlag(flags, 'id')
    const folder = walkthroughFolder()
    const walkthrough = readWalkthrough(folder.path, id)
    if (walkthrough.steps.length === 0) {
      throw new RuntimeClientError('invalid_argument', 'This walkthrough has no steps yet')
    }
    const embed = (image: string) =>
      `data:image/${image.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(join(folder.path, image)).toString('base64')}`
    const file = `walkthrough-${id}.html`
    const saved = join(folder.path, file)
    // Pictures stay beside a chat's page: the chat refuses pages over 512 KB.
    const page = walkthroughPage(walkthrough, folder.inChat ? (image) => image : embed)
    writeFileSync(saved, page, { mode: 0o600 })
    const out = getPresentStringFlag(flags, 'out')
    if (out) {
      writeFileSync(resolve(cwd, out), walkthroughPage(walkthrough, embed))
    }
    const path = toWslCallerPath(out ? resolve(cwd, out) : saved)
    const summary = walkthroughSummary(walkthrough.steps)
    const title = walkthrough.title.replaceAll(/["\\\p{Cc}]/gu, ' ').slice(0, 100)
    const show = folder.inChat ? `::ceruden-visual{file="${file}" title="${title}"}` : undefined
    printLocal({ id, path, summary, show }, json, () =>
      [
        `${summary}. Saved to ${path}`,
        ...(show ? ['Put this on its own line in your reply to show it:', show] : [])
      ].join('\n')
    )
  }
}

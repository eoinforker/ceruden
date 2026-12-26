import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'
import { stopTree } from './process-footprint.mjs'

const CHAT = '[data-native-chat-root="true"]'
const LAUNCH_TIMEOUT_MS = 60_000

/** Launches the app and times it from the spawn until its sidebar has painted. */
export async function launchApp({ executable, args, port, env, failurePicture }) {
  const startedAt = performance.now()
  const child = spawn(executable, [`--remote-debugging-port=${port}`, ...args], {
    env,
    stdio: ['ignore', 'ignore', 'pipe']
  })
  let said = ''
  child.stderr.on('data', (chunk) => (said = `${said}${chunk}`.slice(-3000)))
  // The app's helpers outlive it holding this pipe, which would keep this program running.
  child.stderr.unref()
  let browser
  let shown
  const page = await untilReady(async () => {
    browser ??= await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
    const pages = browser.contexts().flatMap((context) => context.pages())
    shown = pages.find((candidate) => candidate.url().includes('renderer/index.html')) ?? shown
    await shown.getByRole('button', { name: 'New bot' }).first().waitFor({ timeout: 250 })
    return shown
  }).catch(async (error) => {
    const window = shown?.evaluate(() => [document.visibilityState, document.body.innerText])
    const noAnswer = new Promise((resolve) => setTimeout(resolve, 5000, 'gave no answer'))
    console.error('The window:', await Promise.race([window, noAnswer]).catch(String))
    console.error('The app said:', said)
    await shown?.screenshot({ path: failurePicture, timeout: 5000 }).catch(() => {})
    // Left running, it would keep this program from ending.
    stopTree(child.pid)
    throw error
  })
  const readyMs = performance.now() - startedAt
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  // A hidden window paints no frames without a listener; a visible one isn't slowed by this size.
  session.on('Page.screencastFrame', ({ sessionId }) => {
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 10, maxWidth: 64 })
  const quit = async () => {
    const exited = new Promise((resolve) => child.once('exit', resolve))
    // A normal quit: after two kills the next launch would be a recovery.
    await browser
      .newBrowserCDPSession()
      .then((session) => session.send('Browser.close'))
      .catch(() => {})
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 8000))])
    stopTree(child.pid)
    await browser.close().catch(() => {})
  }
  return { page, pid: child.pid, startedAt, readyMs, quit }
}

/** Times the launch until the chat left open has the cursor, so typing is accepted. */
export async function typingAcceptedMs({ page, startedAt }) {
  await page.waitForFunction(
    (chat) =>
      document.activeElement?.closest(chat) &&
      document.activeElement.matches('textarea,[contenteditable]'),
    CHAT,
    { polling: 'raf', timeout: LAUNCH_TIMEOUT_MS }
  )
  return performance.now() - startedAt
}

async function untilReady(attempt) {
  const deadline = performance.now() + LAUNCH_TIMEOUT_MS
  for (;;) {
    try {
      return await attempt()
    } catch (error) {
      if (performance.now() > deadline) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
  }
}

/** Finishes first-run setup and adds a project, through the same calls the setup screens make. */
export async function setUp(page, folder) {
  await page.evaluate(async (path) => {
    const { flowVersion } = await window.api.onboarding.get()
    await window.api.onboarding.update({
      flowVersion,
      closedAt: Date.now(),
      outcome: 'completed',
      lastCompletedStep: 4
    })
    // The first-run tips and announcements would sit over the first chat.
    await window.api.ui.set({
      contextualToursAutoEligible: false,
      contextualToursSeenIds: ['projects-collapse-all', 'workspace-agent-sessions', 'app-rail']
    })
    await window.api.settings.set({ nativeChatProviders: { claude: true } })
    await window.api.repos.add({ path })
  }, folder)
}

/** Clicks Claude in the new tab menu and times it until the new chat's message box has the cursor. */
export async function openChat(page) {
  await page.locator('[aria-label="New tab"]').filter({ visible: true }).first().click()
  const item = page.getByRole('menuitem', { name: 'Claude' }).first()
  await item.waitFor()
  return item.evaluate(async (element, chat) => {
    const before = document.activeElement?.closest(chat)
    const startedAt = performance.now()
    element.click()
    while (performance.now() - startedAt < 10_000) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const root = document.activeElement?.closest(chat)
      if (root && root !== before && document.activeElement.matches('textarea,[contenteditable]')) {
        return performance.now() - startedAt
      }
    }
    const holder = document.activeElement?.outerHTML.slice(0, 300)
    throw new Error(`the new chat never took the cursor, which is in ${holder}`)
  }, CHAT)
}

/** Types "hi" and times Enter until the reply's first word is on screen. */
export async function sayHi(page) {
  await page.keyboard.type('hi', { delay: 120 })
  await page.waitForTimeout(1500)
  await page.evaluate((chat) => {
    const root = document.activeElement.closest(chat)
    window.__firstWord = new Promise((resolve) => {
      window.addEventListener(
        'keydown',
        (event) => {
          const poll = () =>
            root.innerText.includes('Hello.')
              ? resolve(performance.now() - event.timeStamp)
              : requestAnimationFrame(poll)
          poll()
        },
        { capture: true, once: true }
      )
    })
  }, CHAT)
  await page.keyboard.press('Enter')
  return page.evaluate(() =>
    Promise.race([
      window.__firstWord,
      new Promise((_, reject) => setTimeout(() => reject(new Error('no reply in 15 s')), 15_000))
    ])
  )
}

export async function askForLongReply(page) {
  await page.keyboard.type('STREAM')
  await page.keyboard.press('Enter')
}

/** Times each key from the press until the frame after it has painted. */
export async function typingDelays(page, keys) {
  await page.evaluate(() => {
    window.__delays = []
    window.addEventListener(
      'keydown',
      (event) =>
        requestAnimationFrame(() => {
          const { port1, port2 } = new MessageChannel()
          port1.onmessage = () => window.__delays.push(performance.now() - event.timeStamp)
          port2.postMessage(0)
        }),
      { capture: true }
    )
  })
  for (let index = 0; index < keys; index += 1) {
    await page.keyboard.press('abcdefghij'[index % 10])
    await page.waitForTimeout(90)
  }
  return page.evaluate(() => window.__delays)
}

import { execPath } from 'node:process'

const APP = '/Applications/Ceruden.app'
const FAST = 'ceruden-chat-window'
const DATA = ['~/Library/Application Support/ceruden', '~/.ceruden']
const CLOSE = `try { require('child_process').execFileSync('killall', ['-TERM', '${FAST}']) } catch {}`
const wait = (ms) => ({ kind: 'wait', ms })
const click = (point) => [{ kind: 'click', point }]

/** The window as it opens, and the size the suite times it at. */
export const OPENED = { w: 1180, h: 780 }
export const TIMED = { w: 1600, h: 1000 }
/** The newest and the second newest chat in the sidebar of a window with one project. */
export const NEWEST_CHAT = { x: 150, y: 251 }
export const SECOND_CHAT = { x: 150, y: 281 }
export const MESSAGES = { x: 290, y: 45, w: 1300, h: 795 }

/** Where to look for the message box: it is centred, and its first line keeps its distance from the bottom. */
export function boxNear({ w, h }) {
  return { x: 281 + Math.max(0, (w - 281 - 736) / 2), y: h - 143, w: Math.min(736, w - 290), h: 34 }
}

/** How the suite drives the fast window; `measured` holds where a typed line sits at both sizes. */
export function oneAppProfile({ version, bundleSha256, measured }) {
  return {
    schema: 1,
    ade: 'ceruden',
    app: {
      path: APP,
      version,
      bundleSha256,
      processNames: [
        FAST,
        'Ceruden',
        'Ceruden Helper',
        'Ceruden Helper (Renderer)',
        'Ceruden Helper (GPU)',
        'Ceruden Helper (Plugin)'
      ]
    },
    window: TIMED,
    calibration: {
      appName: 'Ceruden',
      bundleId: 'com.ceruden.app',
      composerRect: measured.composerRect,
      activeComposerRect: measured.activeComposerRect,
      launchComposerRect: measured.launchComposerRect,
      threadRect: MESSAGES,
      focusClick: null,
      masks: [],
      drive: 'cli',
      dataDirs: DATA,
      launchAgents: []
    },
    login: { kind: 'agent-cli', files: [], signIn: null },
    reset: { seeds: ['Library/Application Support/ceruden'], jsonKeys: [] },
    steps: {
      afterLaunch: [wait(4000)],
      // The starting point already holds this project, because an open window does not notice one added elsewhere.
      openProject: [
        {
          kind: 'run',
          argv: [
            `${APP}/Contents/Resources/bin/ceru`,
            'repo',
            'add',
            '--path',
            '${worktree}',
            '--json'
          ],
          timeoutMs: 60_000
        },
        wait(1000)
      ],
      configure: { claude: [], codex: [] },
      // Two programs share the app's name, so asking for it by name can reach the wrong one.
      quit: [{ kind: 'run', argv: [execPath, '-e', CLOSE], timeoutMs: 10_000 }]
    },
    timed: {
      launch: [{ kind: 'open', bundleId: 'com.ceruden.app' }],
      newThread: [{ kind: 'keys', combo: 'cmd+n' }],
      send: [{ kind: 'enter' }],
      longThread: click(NEWEST_CHAT),
      shortThread: click(SECOND_CHAT)
    },
    waitDone: { cwd: 'worktree', idleFallback: false },
    processes: {
      vendorDirs: DATA,
      launchAgentLabels: [],
      teamId: null,
      agentExecutables: ['claude', 'codex']
    },
    orchestrationTrigger: {
      notCalibrated: 'the rehearsal covers speed, memory and request size only'
    },
    notes: [`Measured on build ${version} at 1600 x 1000 points.`]
  }
}

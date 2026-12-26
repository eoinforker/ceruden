const APP = '/Applications/Ceruden.app'
const COMMAND = `${APP}/Contents/Resources/bin/ceru`
const run = (...args) => ({ kind: 'run', argv: [COMMAND, ...args, '--json'], timeoutMs: 60_000 })
const wait = (ms) => ({ kind: 'wait', ms })
const keys = (combo) => ({ kind: 'keys', combo })

/** How the suite drives Ceruden; `measured` holds where its message box and messages sit in a 1600 by 1000 window. */
export function suiteProfile({ version, bundleSha256, measured }) {
  return {
    schema: 1,
    ade: 'ceruden',
    app: {
      path: APP,
      version,
      bundleSha256,
      processNames: [
        'Ceruden',
        'Ceruden Helper',
        'Ceruden Helper (Renderer)',
        'Ceruden Helper (GPU)',
        'Ceruden Helper (Plugin)'
      ]
    },
    window: { w: 1600, h: 1000 },
    calibration: {
      appName: 'Ceruden',
      bundleId: 'com.ceruden.app',
      composerRect: measured.composerRect,
      activeComposerRect: measured.activeComposerRect,
      launchComposerRect: null,
      threadRect: measured.threadRect,
      focusClick: null,
      masks: [],
      drive: 'cli',
      dataDirs: ['~/Library/Application Support/ceruden', '~/.ceruden'],
      launchAgents: []
    },
    login: { kind: 'agent-cli', files: [], signIn: null },
    reset: { seeds: ['Library/Application Support/ceruden'], jsonKeys: [] },
    steps: {
      afterLaunch: [wait(2500)],
      openProject: [
        run('repo', 'add', '--path', '${worktree}'),
        run('worktree', 'activate', '--worktree', 'path:${worktree}'),
        wait(2000)
      ],
      configure: { claude: [], codex: [] },
      quit: []
    },
    timed: {
      launch: [{ kind: 'open', bundleId: 'com.ceruden.app' }],
      newThread: [keys('cmd+alt+t')],
      send: [{ kind: 'enter' }],
      // Tab 1 is the project's terminal and tab 2 the first seeded chat; the long chat is last, one step back from tab 1.
      longThread: [keys('ctrl+1'), keys('cmd+shift+[')],
      shortThread: [keys('ctrl+2')]
    },
    waitDone: { cwd: 'worktree', idleFallback: false },
    processes: {
      vendorDirs: ['~/Library/Application Support/ceruden', '~/.ceruden'],
      launchAgentLabels: [],
      teamId: null,
      agentExecutables: ['claude', 'codex']
    },
    orchestrationTrigger: { notCalibrated: 'the rehearsal covers speed and memory only' },
    notes: [`Measured on build ${version} at 1600 x 1000 points.`]
  }
}

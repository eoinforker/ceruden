// What a person does with the installed one-app test build, and what is running, on Linux and on Windows.
import { execFile, execFileSync, spawn } from 'node:child_process'
import { readFileSync, readdirSync, readlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const FAST = 'ceruden-chat-window'
const run = (program, ...args) => execFileSync(program, args, { encoding: 'utf8' })

export const desktop = process.platform === 'win32' ? windows() : linux()

/** The window, the full app behind it, that app opened by itself, and all that belongs to the two. */
export function running() {
  const all = desktop.processes()
  const main = all.filter(
    (one) =>
      /[\\/](Ceruden\.exe|ceruden-ide)$/i.test(one.exe) && !/ --type=|-entry\.js/.test(one.command)
  )
  return {
    fast: all.find((one) => path.basename(one.exe).startsWith(FAST)),
    behind: main.find((one) => one.command.includes('--behind-fast-window')),
    alone: main.find((one) => !one.command.includes('--behind-fast-window')),
    // Terminals outlive Ceruden on purpose.
    left: all.filter((one) => !/daemon/.test(one.command + one.exe)),
    daemons: all.filter((one) => /daemon/.test(one.command + one.exe)).length
  }
}

function linux() {
  const image = process.env.ONE_APP_IMAGE
  const place = image ? '/tmp/.mount_' : '/opt/Ceruden/'
  const open = (...given) => {
    const [program, args] = image ? [image, given] : ['gtk-launch', ['ceruden-ide', ...given]]
    spawn(program, args, { detached: true, stdio: 'ignore', cwd: homedir() }).unref()
  }
  const windowOf = (pid) =>
    run('wmctrl', '-lpx')
      .split('\n')
      .map((line) => line.split(/\s+/))
      .find((line) => Number(line[2]) === pid)
  return {
    from: () =>
      image ||
      /^Exec=.*/m.exec(readFileSync('/usr/share/applications/ceruden-ide.desktop', 'utf8'))[0],
    async open() {
      const from = Date.now()
      open()
      for (;;) {
        const { fast } = running()
        if (fast && windowOf(fast.pid)) {
          return { from, shownMs: Date.now() - from }
        }
        if (Date.now() - from > 30_000) {
          throw new Error('the fast window did not open')
        }
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
    },
    press: () => open(),
    link: (url) => open(url),
    /** The name a Linux desktop groups the window by, which is the menu entry's. */
    identity: (pid) => windowOf(pid)?.[3],
    close: (pid) => run('wmctrl', '-ic', windowOf(pid)[0]),
    cli: () =>
      run(
        path.join(path.dirname(running().behind.exe), 'resources/bin/ceruden-ide'),
        '--version'
      ).trim(),
    picture: (file) => run('import', '-window', 'root', file),
    processes: () =>
      readdirSync('/proc')
        .filter((name) => /^\d+$/.test(name))
        .flatMap((pid) => {
          try {
            const exe = readlinkSync(`/proc/${pid}/exe`)
            const command = readFileSync(`/proc/${pid}/cmdline`, 'utf8')
              .replaceAll('\0', ' ')
              .trimEnd()
            return exe.startsWith(place) ? [{ pid: Number(pid), exe, command }] : []
          } catch {
            return []
          }
        })
  }
}

function windows() {
  const ask = (script) =>
    run(
      'powershell.exe',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$ErrorActionPreference = 'Stop'\n${script}`
    )
  const link = path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Ceruden.lnk')
  const from = () =>
    ask(`(New-Object -ComObject WScript.Shell).CreateShortcut('${link}').TargetPath`).trim()
  const root = path.dirname(from())
  return {
    from,
    async open() {
      const said = ask(`$from = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        Start-Process '${link}'
        while (-not (Get-Process ${FAST} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })) {
          if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - $from -gt 60000) { throw 'the fast window did not open' }
          Start-Sleep -Milliseconds 10
        }
        "$from $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"`)
      const [start, shown] = said.trim().split(' ').map(Number)
      return { from: start, shownMs: shown - start }
    },
    press: () => ask(`Start-Process '${link}'`),
    link: (url) => ask(`Start-Process '${url}'`),
    identity: () => null,
    close: (pid) =>
      ask(`if (-not (Get-Process -Id ${pid}).CloseMainWindow()) { throw 'no window to close' }`),
    cli: () => run(path.join(root, 'resources/bin/ceru.exe'), '--version').trim(),
    picture: (file) =>
      ask(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
        $screen = [Windows.Forms.SystemInformation]::VirtualScreen
        $image = New-Object Drawing.Bitmap $screen.Width, $screen.Height
        [Drawing.Graphics]::FromImage($image).CopyFromScreen($screen.Location, [Drawing.Point]::Empty, $screen.Size)
        $image.Save('${file}')`),
    processes: () =>
      JSON.parse(
        ask(`ConvertTo-Json -Compress @(Get-CimInstance Win32_Process |
          Where-Object { $_.ExecutablePath -like '${root}\\*' -or $_.ExecutablePath -like "$env:LOCALAPPDATA\\Ceruden\\*" } |
          ForEach-Object { @{ pid = $_.ProcessId; exe = $_.ExecutablePath; command = "$($_.CommandLine)"; mb = $_.PrivatePageCount / 1MB } })`)
      )
  }
}

/** The window's own button: opens the full app (through the AppImage when running from one so its FUSE mount outlives the fast window). */
export function openFull({ exe, command }) {
  const given = command.includes('--no-sandbox') ? ['--no-sandbox'] : []
  if (process.env.ONE_APP_IMAGE) {
    spawn(process.env.ONE_APP_IMAGE, given, {
      detached: true,
      stdio: 'ignore',
      cwd: homedir(),
      env: { ...process.env, CERUDEN_FULL_WINDOW: '1' }
    }).unref()
    return
  }
  execFile(exe, given, { cwd: homedir() }, () => {})
}

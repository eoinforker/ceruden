import os from 'node:os'

const NAMES = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }
const totals = () =>
  os.cpus().map(({ times }) => {
    const all = Object.values(times).reduce((sum, value) => sum + value, 0)
    return { all, idle: times.idle }
  })

/** @type {import('ceruden/worker').Activate} */
export default function activate(ceruden) {
  let before = totals()

  ceruden.panels.handle('system.read', () => {
    const now = totals()
    const cores = now.map(({ all, idle }, index) => {
      const last = before[index] ?? { all: 0, idle: 0 }
      const span = all - last.all
      return span > 0 ? Math.round(100 * (1 - (idle - last.idle) / span)) : 0
    })
    before = now
    return {
      cpu: Math.round(cores.reduce((sum, value) => sum + value, 0) / Math.max(1, cores.length)),
      cores,
      model: os.cpus()[0]?.model.trim() ?? 'Unknown',
      memoryUsed: os.totalmem() - os.freemem(),
      memoryTotal: os.totalmem(),
      load: os.loadavg(),
      startedAt: Date.now() - os.uptime() * 1000,
      host: os.hostname(),
      system: NAMES[os.platform()] ?? os.platform()
    }
  })
}

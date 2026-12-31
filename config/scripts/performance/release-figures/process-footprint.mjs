import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const run = (command, args) => execFileSync(command, args, { encoding: 'utf8' })

function processTable() {
  return run('ps', ['-axo', 'pid=,ppid=,time=,command='])
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line))
    .filter(Boolean)
    .map((match) => ({ pid: +match[1], ppid: +match[2], command: match[4] }))
}

function descendants(rootPid) {
  const table = processTable()
  const tree = table.filter((row) => row.pid === rootPid)
  for (const parent of tree) {
    tree.push(...table.filter((row) => row.ppid === parent.pid))
  }
  return tree
}

/** Private memory as each system's own monitor counts it: phys_footprint on macOS, proportional set size on Linux. */
function memoryMb(pid) {
  try {
    if (process.platform === 'linux') {
      return +/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1] / 1024
    }
    const text = run('footprint', ['-f', 'bytes', '-p', String(pid)])
    return +/phys_footprint:\s*(\d+)/.exec(text)[1] / 1024 ** 2
  } catch {
    return null
  }
}

/** Memory of the app and, apart from it, of the agents it runs. `unread` counts processes that could not be read. */
export function readFootprint(rootPid) {
  const totals = { appMb: 0, agentsMb: 0, unread: 0 }
  const agents = new Set()
  for (const { pid, ppid, command } of descendants(rootPid)) {
    if (agents.has(ppid) || /ceruden-provider-exec|\/claude(\s|$)/.test(command)) {
      agents.add(pid)
    }
    const used = memoryMb(pid)
    if (used === null) {
      totals.unread += 1
    } else {
      totals[agents.has(pid) ? 'agentsMb' : 'appMb'] += used
    }
  }
  return {
    appMb: Math.round(totals.appMb),
    agentsMb: Math.round(totals.agentsMb),
    unread: totals.unread
  }
}

/** Stops the app and everything it started. */
export function stopTree(rootPid) {
  for (const { pid } of descendants(rootPid).toReversed()) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {}
  }
}

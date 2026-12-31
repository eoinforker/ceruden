const NAMES = {
  claude: 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  gemini: 'Gemini',
  grok: 'Grok',
  opencode: 'OpenCode'
}
const GROUP = { blocked: 'needs', waiting: 'needs', working: 'working', done: 'done' }

/** @type {import('ceruden/worker').Activate} */
export default function activate(ceruden) {
  ceruden.panels.handle('board.read', async () => {
    const { workspaces } = await ceruden.host.call('workspace.list', { includeStatus: true })
    const busy = workspaces.filter(({ status }) => status?.terminalCount > 0)
    const found = await Promise.all(
      busy.map(async ({ id, name }) => {
        // A workspace can close between the two calls.
        const { agents } = await ceruden.host
          .call('agents.list', { workspaceId: id })
          .catch(() => ({ agents: [] }))
        return agents.map((agent, index) => ({
          key: agent.terminalId ?? `${id}:${index}`,
          title: agent.task?.title ?? agent.title ?? name,
          agent: NAMES[agent.agent] ?? agent.agent ?? 'Agent',
          workspace: name,
          workspaceId: id,
          terminalId: agent.terminalId,
          state: GROUP[agent.state],
          since: agent.stateStartedAt
        }))
      })
    )
    return { rows: found.flat().toSorted((a, b) => a.since - b.since) }
  })

  ceruden.panels.handle('board.show', async ({ terminalId, workspaceId }) => {
    await (terminalId
      ? ceruden.host.call('terminal.focus', { terminalId })
      : ceruden.host.call('workspace.open', { workspaceId }))
    return null
  })
}

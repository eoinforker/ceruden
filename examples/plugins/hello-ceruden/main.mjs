// Sample plugin runs in a lazily forked plain-Node worker; its default export receives commands, events and capability-gated host API.
export default function activate(ceruden) {
  ceruden.commands.register('hello-ping', async () => {
    const stored = await ceruden.host.call('storage.get', { key: 'pings' })
    const count = (typeof stored?.value === 'number' ? stored.value : 0) + 1
    await ceruden.host.call('storage.set', { key: 'pings', value: count })
    // A string result is shown as-is in Ceruden; objects are shown as JSON.
    return count === 1 ? 'Pong! First ping.' : `Pong! ${count} pings so far.`
  })

  ceruden.events.on('workspace.created', async (payload) => {
    ceruden.log(`${payload.kind} created: ${payload.workspaceId} at ${payload.path}`)
    await ceruden.host.call('notifications.show', {
      title: 'Workspace created',
      body: payload.path
    })
  })

  ceruden.events.on('agent.status.changed', (payload) => {
    ceruden.log(`agent status: ${payload.state} in ${payload.workspaceId ?? 'unknown workspace'}`)
  })
}

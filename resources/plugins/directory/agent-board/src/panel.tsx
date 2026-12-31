import {
  Badge,
  Callout,
  EmptyState,
  Heading,
  IconButton,
  List,
  ListItem,
  RelativeTime,
  Row,
  Stack,
  atom,
  on,
  plugin,
  read,
  set,
  type BoardRow,
  type PanelContext
} from 'ceruden'

const rows = atom<BoardRow[] | null>(null)
const failed = atom<string | null>(null)

const GROUPS = [
  { state: 'needs', title: 'Needs you', tone: 'warning', icon: 'bell' },
  { state: 'working', title: 'Working', tone: 'accent', icon: 'activity' },
  { state: 'done', title: 'Done', tone: 'success', icon: 'check' }
] as const

async function refresh(): Promise<void> {
  try {
    set(rows, (await plugin.request('board.read', null)).rows)
    set(failed, null)
  } catch (error) {
    set(failed, error instanceof Error ? error.message : String(error))
  }
}

export function setup(ctx: PanelContext): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => void refresh(), 250)
  }
  ctx.subscriptions.push(
    on('agent.status.changed', soon),
    on('workspace.changed', soon),
    on('workspace.removed', soon),
    { dispose: () => clearTimeout(timer) }
  )
  void refresh()
}

export default function Panel() {
  const list = read(rows)
  const error = read(failed)
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>Agents</Heading>
        <IconButton icon="refresh" label="Refresh" onPress={() => void refresh()} />
      </Row>
      {error ? (
        <Callout tone="danger" title="Could not read the agents" icon="error">
          {error}
        </Callout>
      ) : null}
      {list?.length === 0 ? (
        <EmptyState
          icon="bot"
          title="No agents running"
          description="Start one in any workspace and it shows up here."
        />
      ) : null}
      {GROUPS.map(({ state, title, tone, icon }) => {
        const group = (list ?? []).filter((row) => row.state === state)
        return group.length === 0 ? null : (
          <Stack key={state} gap="xs">
            <Row justify="between">
              <Heading level={2}>{title}</Heading>
              <Badge tone={tone}>{group.length}</Badge>
            </Row>
            <List label={title}>
              {group.map((row) => (
                <ListItem
                  key={row.key}
                  icon={icon}
                  title={row.title}
                  description={
                    row.title === row.workspace ? row.agent : `${row.agent} in ${row.workspace}`
                  }
                  onPress={() =>
                    void plugin.request('board.show', {
                      terminalId: row.terminalId,
                      workspaceId: row.workspaceId
                    })
                  }
                >
                  <RelativeTime at={row.since} format="duration" muted />
                </ListItem>
              ))}
            </List>
          </Stack>
        )
      })}
    </Stack>
  )
}

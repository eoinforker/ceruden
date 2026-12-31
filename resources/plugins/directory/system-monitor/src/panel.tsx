import {
  Badge,
  Callout,
  Card,
  Grid,
  Heading,
  KeyValue,
  Progress,
  RelativeTime,
  Row,
  Skeleton,
  Stack,
  Text,
  atom,
  plugin,
  read,
  set,
  type PanelContext
} from 'ceruden'
import type { SystemReading } from './protocol'

const reading = atom<SystemReading | null>(null)
const failed = atom<string | null>(null)

const gigabytes = (bytes: number): string => (bytes / 1024 ** 3).toFixed(1)
const toneFor = (percent: number) =>
  percent > 90 ? 'danger' : percent > 70 ? 'warning' : 'success'

export function setup(ctx: PanelContext): void {
  const refresh = async (): Promise<void> => {
    if (!read(ctx.visible)) {
      return
    }
    try {
      set(reading, await plugin.request('system.read', null))
      set(failed, null)
    } catch (error) {
      set(failed, error instanceof Error ? error.message : String(error))
    }
  }
  const timer = setInterval(() => void refresh(), 2000)
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) })
  void refresh()
}

function Meter({ title, percent, detail }: { title: string; percent: number; detail: string }) {
  return (
    <Card title={title}>
      <Stack gap="sm">
        <Row justify="between">
          <Text muted size="xs">
            {detail}
          </Text>
          <Badge tone={toneFor(percent)}>{percent}%</Badge>
        </Row>
        <Progress label={title} labelHidden value={percent} />
      </Stack>
    </Card>
  )
}

export default function Panel() {
  const now = read(reading)
  const error = read(failed)
  if (error) {
    return (
      <Callout tone="danger" title="Could not read this computer" icon="error">
        {error}
      </Callout>
    )
  }
  if (!now) {
    return <Skeleton lines={6} />
  }
  const memory = Math.round((100 * now.memoryUsed) / now.memoryTotal)
  const cores = now.cores.map((percent, index) => ({ label: `Core ${index + 1}`, percent }))
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>{now.host}</Heading>
        <Text muted size="xs">
          {now.system}
        </Text>
      </Row>
      <Meter title="Processor" percent={now.cpu} detail={`${now.cores.length} cores`} />
      <Meter
        title="Memory"
        percent={memory}
        detail={`${gigabytes(now.memoryUsed)} of ${gigabytes(now.memoryTotal)} GB`}
      />
      <Card title="Cores">
        <Grid columns={2} gap="sm">
          {cores.map(({ label, percent }) => (
            <Progress key={label} label={label} value={percent} />
          ))}
        </Grid>
      </Card>
      <KeyValue
        label="Details"
        items={[
          { label: 'Chip', value: now.model },
          { label: 'Load', value: now.load.map((value) => value.toFixed(2)).join('  ') }
        ]}
      />
      <Text muted size="xs">
        Started <RelativeTime at={now.startedAt} format="long" muted />
      </Text>
    </Stack>
  )
}

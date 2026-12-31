import {
  Badge,
  Button,
  Callout,
  Code,
  CodeView,
  Input,
  KeyValue,
  RelativeTime,
  Row,
  Select,
  Stack,
  Text,
  Textarea,
  atom,
  read,
  set
} from 'ceruden'
import {
  CODECS,
  contrast,
  formatJson,
  jwtExpiry,
  minifyJson,
  readJwt,
  readTime,
  type Result
} from './convert'

const json = atom('')
const compact = atom(false)
const jwt = atom('')
const pastedAt = atom(Date.now())
const codec = atom('base64-encode')
const text = atom('')
const time = atom('')
const ids = atom<string[]>([crypto.randomUUID()])
const front = atom('#f4f0e6')
const back = atom('#0b0f13')

function Output({ result, language }: { result: Result; language?: string }) {
  return result.ok ? (
    <CodeView label="Result" code={result.text} language={language} wrap maxHeight="lg" />
  ) : (
    <Callout tone="danger" title="That did not parse" icon="error">
      <Text>{result.text}</Text>
    </Callout>
  )
}

export function JsonTool() {
  const source = read(json)
  return (
    <Stack gap="sm">
      <Textarea
        label="JSON"
        labelHidden
        rows={6}
        placeholder="Paste JSON"
        value={source}
        onChange={(value) => set(json, value)}
      />
      <Row gap="xs">
        <Button
          size="sm"
          variant={read(compact) ? 'ghost' : 'outline'}
          onPress={() => set(compact, false)}
        >
          Pretty
        </Button>
        <Button
          size="sm"
          variant={read(compact) ? 'outline' : 'ghost'}
          onPress={() => set(compact, true)}
        >
          Compact
        </Button>
      </Row>
      {source.trim() ? (
        <Output language="json" result={read(compact) ? minifyJson(source) : formatJson(source)} />
      ) : null}
    </Stack>
  )
}

export function JwtTool() {
  const token = read(jwt)
  const expiry = jwtExpiry(token)
  const now = read(pastedAt)
  return (
    <Stack gap="sm">
      <Textarea
        label="Token"
        labelHidden
        rows={4}
        placeholder="Paste a JWT"
        value={token}
        onChange={(value) => {
          set(pastedAt, Date.now())
          set(jwt, value)
        }}
      />
      {expiry === null ? null : (
        <Row gap="xs">
          <Badge tone={expiry > now ? 'success' : 'danger'}>
            {expiry > now ? 'Valid until' : 'Expired'}
          </Badge>
          <Text size="xs" muted>
            {new Date(expiry).toLocaleString()}
          </Text>
        </Row>
      )}
      {token.trim() ? <Output language="json" result={readJwt(token)} /> : null}
      <Text size="xs" muted>
        Reads the token only. The signature is not checked.
      </Text>
    </Stack>
  )
}

export function CodecTool() {
  const chosen = CODECS[read(codec)]
  return (
    <Stack gap="sm">
      <Select
        label="Convert"
        labelHidden
        value={read(codec)}
        options={Object.entries(CODECS).map(([value, { label }]) => ({ value, label }))}
        onChange={(value) => set(codec, value)}
      />
      <Textarea
        label="Text"
        labelHidden
        rows={4}
        placeholder="Type or paste text"
        value={read(text)}
        onChange={(value) => set(text, value)}
      />
      {read(text) && chosen ? <Output result={chosen.convert(read(text))} /> : null}
    </Stack>
  )
}

export function IdTool() {
  const date = readTime(read(time))
  return (
    <Stack gap="md">
      <Stack gap="sm">
        <Row justify="between">
          <Text weight="medium">UUIDs</Text>
          <Button
            size="sm"
            icon="refresh"
            variant="outline"
            onPress={() =>
              set(
                ids,
                Array.from({ length: 5 }, () => crypto.randomUUID())
              )
            }
          >
            Make five
          </Button>
        </Row>
        <CodeView label="UUIDs" code={read(ids).join('\n')} />
      </Stack>
      <Stack gap="sm">
        <Row justify="between">
          <Text weight="medium">Time</Text>
          <Button
            size="sm"
            variant="outline"
            onPress={() => set(time, String(Math.floor(Date.now() / 1000)))}
          >
            Now
          </Button>
        </Row>
        <Input
          label="Timestamp or date"
          labelHidden
          placeholder="1767225600 or 2026-01-01"
          value={read(time)}
          invalid={read(time) !== '' && !date}
          onChange={(value) => set(time, value)}
        />
        {date ? (
          <Stack gap="xs">
            <KeyValue
              label="Time"
              items={[
                { label: 'Unix', value: String(Math.floor(date.getTime() / 1000)), code: true },
                { label: 'UTC', value: date.toISOString(), code: true },
                { label: 'Here', value: date.toLocaleString() }
              ]}
            />
            <RelativeTime at={date.getTime()} format="long" muted />
          </Stack>
        ) : null}
      </Stack>
    </Stack>
  )
}

const RULES = [
  { label: 'Body text (AA)', floor: 4.5 },
  { label: 'Large text (AA)', floor: 3 },
  { label: 'Body text (AAA)', floor: 7 }
]

export function ContrastTool() {
  const ratio = contrast(read(front), read(back))
  return (
    <Stack gap="sm">
      <Input label="Text color" value={read(front)} onChange={(value) => set(front, value)} />
      <Input label="Background" value={read(back)} onChange={(value) => set(back, value)} />
      {ratio === null ? (
        <Text muted>
          Use hex colors such as <Code>#17a0df</Code>.
        </Text>
      ) : (
        <Stack gap="sm">
          <Text weight="semibold">{ratio.toFixed(2)} to 1</Text>
          {RULES.map(({ label, floor }) => (
            <Row key={label} justify="between">
              <Text>{label}</Text>
              <Badge tone={ratio >= floor ? 'success' : 'danger'}>
                {ratio >= floor ? 'Pass' : 'Fail'}
              </Badge>
            </Row>
          ))}
        </Stack>
      )}
    </Stack>
  )
}

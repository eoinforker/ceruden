import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  Heading,
  IconButton,
  Input,
  Markdown,
  Progress,
  Row,
  Separator,
  Stack,
  Textarea,
  read,
  set
} from 'ceruden'
import { add, clearDone, doneCount, draft, editing, items, note, toggle } from './pad'

function Note() {
  const text = read(note)
  if (read(editing)) {
    return (
      <Textarea
        label="Note"
        labelHidden
        rows={12}
        placeholder="Markdown works here"
        value={text}
        onChange={(value) => set(note, value)}
        onSubmit={() => set(editing, false)}
      />
    )
  }
  return text.trim() ? (
    <Markdown content={text} />
  ) : (
    <EmptyState
      icon="file-text"
      title="No note yet"
      description="Write down what this branch is for."
    >
      <Button variant="outline" onPress={() => set(editing, true)}>
        Write a note
      </Button>
    </EmptyState>
  )
}

export default function Panel() {
  const list = read(items)
  const done = read(doneCount)
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>Note</Heading>
        <Button
          size="sm"
          variant="ghost"
          icon={read(editing) ? 'check' : 'edit'}
          onPress={() => set(editing, !read(editing))}
        >
          {read(editing) ? 'Done' : 'Edit'}
        </Button>
      </Row>
      <Note />
      <Separator />
      <Row justify="between">
        <Heading>Checklist</Heading>
        {list.length > 0 ? (
          <Badge tone={done === list.length ? 'success' : 'neutral'}>
            {done} of {list.length}
          </Badge>
        ) : null}
      </Row>
      {list.length > 0 ? (
        <Progress label="Done" labelHidden value={Math.round((100 * done) / list.length)} />
      ) : null}
      <Stack gap="sm">
        {list.map((item) => (
          <Checkbox
            key={item.id}
            label={item.title}
            checked={item.done}
            onChange={() => toggle(item.id)}
          />
        ))}
      </Stack>
      <Row gap="xs">
        <Input
          label="New item"
          labelHidden
          placeholder="Add an item"
          value={read(draft)}
          onChange={(value) => set(draft, value)}
          onSubmit={add}
        />
        <IconButton icon="add" label="Add item" onPress={add} disabled={!read(draft).trim()} />
      </Row>
      {done > 0 ? (
        <Button size="sm" variant="ghost" onPress={clearDone}>
          Clear done
        </Button>
      ) : null}
    </Stack>
  )
}

import { Stack, Tab, Tabs, atom, read, set } from 'ceruden'
import { CodecTool, ContrastTool, IdTool, JsonTool, JwtTool } from './tools'

const tab = atom('tab', 'json', { persist: 'plugin' })

export default function Panel() {
  return (
    <Stack gap="md">
      <Tabs label="Tools" value={read(tab)} onChange={(value) => set(tab, value)}>
        <Tab value="json" label="JSON">
          <JsonTool />
        </Tab>
        <Tab value="jwt" label="JWT">
          <JwtTool />
        </Tab>
        <Tab value="text" label="Text">
          <CodecTool />
        </Tab>
        <Tab value="ids" label="IDs">
          <IdTool />
        </Tab>
        <Tab value="contrast" label="Contrast">
          <ContrastTool />
        </Tab>
      </Tabs>
    </Stack>
  )
}

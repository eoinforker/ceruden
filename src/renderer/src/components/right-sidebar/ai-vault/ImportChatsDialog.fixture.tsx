import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { ImportedChatSummary } from '../../../../../shared/imported-chats/types'
import { ImportChatsDialog } from './ImportChatsDialog'
import { ImportedChatsSection } from './ImportedChatsSection'

const SAMPLE_CHATS: ImportedChatSummary[] = [
  {
    id: 'sample-chatgpt-1',
    source: 'chatgpt',
    sourceLabel: 'ChatGPT',
    title: 'Design streaming ZIP parser with strict size caps',
    model: 'gpt-4o',
    createdAt: Date.parse('2026-12-18T18:00:00.000Z'),
    updatedAt: Date.parse('2026-12-18T18:20:00.000Z'),
    importedAt: Date.parse('2026-12-18T22:00:00.000Z'),
    messageCount: 8,
    turnCount: 4,
    preview: 'How should we validate ZIP entry paths before inflating chunks?',
    lastPrompt: 'Add a guard against backslash paths as well.',
    lastAssistantMessage:
      'Reject any entry containing backslashes, leading slashes, or .. segments.',
    contentHash: 'a'.repeat(64),
    transcriptPath: '/tmp/imported-chats/sample-chatgpt-1.md'
  },
  {
    id: 'sample-claude-2',
    source: 'claude',
    sourceLabel: 'Claude',
    title: 'Migrate session search to profile store',
    model: 'claude-sonnet-4-5',
    createdAt: Date.parse('2026-12-17T10:00:00.000Z'),
    updatedAt: Date.parse('2026-12-17T10:15:00.000Z'),
    importedAt: Date.parse('2026-12-18T22:00:00.000Z'),
    messageCount: 2,
    turnCount: 1,
    preview: 'Should imported chats live inside agent-session-domain.db?',
    lastPrompt: 'Should imported chats live inside agent-session-domain.db?',
    lastAssistantMessage:
      'Keep them in a standalone profile folder to avoid coupling to providers.',
    contentHash: 'b'.repeat(64),
    transcriptPath: '/tmp/imported-chats/sample-claude-2.md'
  }
]

export const fileTab = defineFixture({
  width: 560,
  render: () => (
    <div className="h-[460px] bg-background">
      <ImportChatsDialog open onOpenChange={() => {}} initialTab="file" />
    </div>
  )
})

export const pasteTab = defineFixture({
  width: 560,
  render: () => (
    <div className="h-[520px] bg-background">
      <ImportChatsDialog
        open
        onOpenChange={() => {}}
        initialTab="paste"
        initialPasteText={
          '## User\nSummarize the migration steps.\n\n## Assistant\n1. Create store.'
        }
      />
    </div>
  )
})

export const withSummary = defineFixture({
  width: 560,
  render: () => (
    <div className="h-[520px] bg-background">
      <ImportChatsDialog
        open
        onOpenChange={() => {}}
        initialTab="file"
        initialResult={{
          imported: SAMPLE_CHATS,
          importedCount: 2,
          duplicateCount: 3,
          skippedCount: 1,
          truncatedCount: 0,
          errors: ['Skipped "Huge transcript": exceeds the 4 MB chat limit.']
        }}
      />
    </div>
  )
})

export const sidebarSection = defineFixture({
  width: 340,
  render: () => (
    <div className="bg-sidebar">
      <ImportedChatsSection
        query=""
        revision={0}
        activeWorktreeId="wt-1"
        activeWorktreePath="/tmp/repo"
        initialChats={SAMPLE_CHATS}
      />
    </div>
  )
})

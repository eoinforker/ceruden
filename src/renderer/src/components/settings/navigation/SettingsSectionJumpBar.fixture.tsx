import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { useTranslate } from '@/i18n/use-translate'
import { buildSettingsNavigationMetadata } from './build-settings-navigation-metadata'
import {
  buildSettingsPageNavGroups,
  buildSettingsPageRows,
  findSettingsPageRow
} from './settings-pages'
import { SettingsHeader } from './SettingsHeader'
import { SettingsSectionJumpBar } from './SettingsSectionJumpBar'
import { SettingsSidebar } from './SettingsSidebar'

function ConnectionsJumpBarDemo(): React.JSX.Element {
  const t = useTranslate()
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null)
  const sections = buildSettingsNavigationMetadata(
    { repos: [], isMac: true, isWindows: false, isWebClient: false, mcpServersAvailable: true },
    t
  )
  const pageRows = buildSettingsPageRows(sections, t)
  const activePageRow = findSettingsPageRow(pageRows, 'servers')

  return (
    <div className="flex h-[560px] overflow-hidden bg-background text-foreground">
      <SettingsSidebar
        activeSectionId="servers"
        settings={null}
        pageGroups={buildSettingsPageNavGroups(pageRows, t)}
        pageRows={pageRows}
        repoSections={[]}
        projectTree={[]}
        searchCandidates={[]}
        searchAutoFocus={false}
        onBack={() => {}}
        onSelectSection={() => {}}
        onOpenSearchResult={() => {}}
      />
      <div className="flex min-w-0 flex-1 flex-col bg-background">
        <SettingsHeader
          title={activePageRow?.title ?? 'Connections & advanced'}
          scrollElement={scrollElement}
          onParent={() => {}}
          onClose={() => {}}
        />
        <div ref={setScrollElement} className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek">
          {activePageRow && activePageRow.jumpAnchors.length > 1 ? (
            <SettingsSectionJumpBar
              pageId={activePageRow.id}
              anchors={activePageRow.jumpAnchors}
              activeSectionId="servers"
              scrollElement={scrollElement}
            />
          ) : null}
          {activePageRow ? (
            <div className="mx-auto flex w-full max-w-[784px] flex-col gap-10 px-8 py-6">
              {activePageRow.members.slice(0, 6).map((section) => (
                <section key={section.id} data-settings-section={section.id} className="space-y-2">
                  <h2 className="text-xl font-semibold text-foreground">{section.title}</h2>
                  <p className="text-sm text-muted-foreground">{section.description}</p>
                  <div className="rounded-xl border border-border bg-card px-5 py-4 text-xs text-muted-foreground">
                    Settings group for {section.title}
                  </div>
                </section>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export const connections = defineFixture({
  width: 960,
  render: () => <ConnectionsJumpBarDemo />
})

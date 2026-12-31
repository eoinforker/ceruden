import React from 'react'
import { Cloud } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cloudComputerName } from '@/runtime/ephemeral-vm/cloud-computer-copy'
import { CLOUD_COMPUTER_RECIPE_ID } from '../../../../../shared/cloud-computer/cloud-computer'
import { HostRowIcon } from '../../host-picker/host-row-icon'
import { RunTargetRow } from './RunTargetComboboxRow'
import { RecipesSubmenuRow } from './RunTargetSubmenus'
import type {
  EphemeralVmRecipeOption,
  RunTargetHostOption,
  RunTargetRowModel
} from './run-target-options'

/** The scrolling rows of the run-target picker; Add host is pinned below them. */
export default function RunTargetRowList({
  rows,
  armedKey,
  listId,
  selectedHostId,
  selectedRecipeId,
  matchedRecipes,
  recipesOpen,
  cloudComputerDetail,
  onArm,
  onRecipesOpenChange,
  onSelectHost,
  onSelectRecipe,
  onSelectCloudComputer
}: {
  rows: readonly RunTargetRowModel[]
  armedKey: string | null
  listId: string
  selectedHostId: string | null
  selectedRecipeId: string | null
  matchedRecipes: readonly EphemeralVmRecipeOption[]
  recipesOpen: boolean
  cloudComputerDetail: string
  onArm: (key: string, submenu: 'recipes' | null) => void
  onRecipesOpenChange: (open: boolean) => void
  onSelectHost: (option: RunTargetHostOption) => void
  onSelectRecipe: (recipeId: string) => void
  onSelectCloudComputer: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const labelCounts = new Map<string, number>()
  for (const row of rows) {
    if (row.kind === 'host') {
      labelCounts.set(row.option.label, (labelCounts.get(row.option.label) ?? 0) + 1)
    }
  }

  return (
    <>
      {rows.map((row) => {
        if (row.kind === 'add-host' || row.kind === 'manage-hosts') {
          return null
        }
        const armed = armedKey === row.key
        const optionId = armed ? `${listId}-armed` : undefined
        if (row.kind === 'host') {
          const { option } = row
          const select = () => onSelectHost(option)
          return (
            <RunTargetRow
              key={row.key}
              icon={option.icon ?? <HostRowIcon hostId={option.hostId} />}
              label={option.label}
              detail={option.detail}
              description={option.description}
              armed={armed}
              current={option.id === selectedHostId}
              dimmed={!option.available}
              disabled={!option.onSelect && !option.trailing}
              stacked={(labelCounts.get(option.label) ?? 0) > 1}
              optionId={optionId}
              onArm={() => onArm(row.key, null)}
              onCommit={select}
              trailing={option.trailing?.(select)}
            />
          )
        }
        if (row.kind === 'cloud-computer') {
          return (
            <RunTargetRow
              key={row.key}
              icon={<Cloud className="size-3.5 shrink-0 text-muted-foreground" />}
              label={cloudComputerName(t)}
              detail={cloudComputerDetail}
              armed={armed}
              current={selectedRecipeId === CLOUD_COMPUTER_RECIPE_ID}
              optionId={optionId}
              onArm={() => onArm(row.key, null)}
              onCommit={onSelectCloudComputer}
            />
          )
        }
        return (
          <RecipesSubmenuRow
            key={row.key}
            open={recipesOpen}
            onOpenChange={onRecipesOpenChange}
            armed={armed}
            optionId={optionId}
            recipes={matchedRecipes}
            selectedRecipeId={selectedRecipeId}
            onArm={() => onArm(row.key, 'recipes')}
            onSelectRecipe={onSelectRecipe}
          />
        )
      })}
    </>
  )
}

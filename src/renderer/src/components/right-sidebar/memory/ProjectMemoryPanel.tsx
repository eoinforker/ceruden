import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import {
  endProjectMemoryClaim,
  readProjectMemory,
  removeProjectMemory,
  saveProjectMemory,
  type ProjectMemoryHome
} from '@/runtime/project-memory-client'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import type { ProjectMemoryFound } from '../../../../../shared/project-memory/project-memory-results'
import { physicalWorkspaceOf } from '../../../../../shared/workspace/identity/person-workspace-key'
import { useWorktreeGitOwnerTarget } from '../source-control/sync/worktree-git-owner-target'
import { EMPTY_MEMORY_DRAFT } from './ProjectMemoryComposer'
import { ProjectMemoryView } from './ProjectMemoryView'

const REFRESH_MS = 4_000

export default function ProjectMemoryPanel({
  isVisible
}: {
  isVisible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const worktreeId = useActiveWorktree()?.id ?? null
  const target = useWorktreeGitOwnerTarget(worktreeId)
  const home = useMemo<ProjectMemoryHome | null>(
    () =>
      target && worktreeId ? { target, worktree: `id:${physicalWorkspaceOf(worktreeId)}` } : null,
    [target, worktreeId]
  )
  return home ? (
    <ProjectMemoryOf
      key={`${home.target.kind === 'environment' ? home.target.environmentId : ''} ${home.worktree}`}
      home={home}
      isVisible={isVisible}
    />
  ) : (
    <div className="flex flex-1 flex-col items-center justify-center px-4 text-center text-xs text-muted-foreground">
      <p>{t('projectMemory.unavailable', 'Open a workspace to view project memory.')}</p>
    </div>
  )
}

function ProjectMemoryOf({
  home,
  isVisible
}: {
  home: ProjectMemoryHome
  isVisible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const [read, setRead] = useState<{ found: ProjectMemoryFound; now: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState(EMPTY_MEMORY_DRAFT)
  const [saving, setSaving] = useState(false)

  const refresh = useCallback(
    () =>
      readProjectMemory(home).then(
        (found) => {
          if (!mountedRef.current) {
            return
          }
          setRead({ found, now: Date.now() })
          setFailed(false)
        },
        () => {
          if (mountedRef.current) {
            setFailed(true)
          }
        }
      ),
    [home, mountedRef]
  )

  useEffect(() => {
    if (!isVisible) {
      return
    }
    return installWindowVisibilityInterval({
      run: () => void refresh(),
      intervalMs: REFRESH_MS,
      slowWhileUnfocused: true
    })
  }, [isVisible, refresh])

  const change = (run: Promise<unknown>): void => {
    void run
      .catch((error: unknown) =>
        toast.error(t('projectMemory.failed', 'That was not saved'), {
          description: error instanceof Error ? error.message : undefined
        })
      )
      .then(() => (mountedRef.current ? refresh() : undefined))
  }

  const save = (): void => {
    if (saving || !draft.text.trim()) {
      return
    }
    setSaving(true)
    change(
      saveProjectMemory(home, { ...draft, topic: draft.topic.trim(), text: draft.text.trim() })
        .then((result) => {
          if (!mountedRef.current) {
            return
          }
          if ('added' in result) {
            setDraft(EMPTY_MEMORY_DRAFT)
            return
          }
          const { standing } = result
          toast.error(
            result.refused === 'full'
              ? t('projectMemory.full', 'This project is full. Remove something old first.')
              : t('projectMemory.alreadyDecided', 'That topic is already decided'),
            standing
              ? {
                  description: standing.text,
                  action: {
                    label: t('projectMemory.replace', 'Replace it'),
                    onClick: () => setDraft((current) => ({ ...current, replaces: standing.id }))
                  }
                }
              : undefined
          )
        })
        .finally(() => {
          if (mountedRef.current) {
            setSaving(false)
          }
        })
    )
  }

  if (!read) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-muted-foreground">
        {failed ? (
          <>
            <p>{t('projectMemory.unreadable', "This project's memory could not be read.")}</p>
            <Button variant="outline" size="sm" onClick={() => void refresh()}>
              {t('projectMemory.tryAgain', 'Try again')}
            </Button>
          </>
        ) : (
          <LoadingSpinner className="size-4" />
        )}
      </div>
    )
  }
  return (
    <ProjectMemoryView
      found={read.found}
      now={read.now}
      draft={draft}
      saving={saving}
      onDraft={setDraft}
      onSave={save}
      onEdit={(record) =>
        setDraft({ topic: record.topic ?? '', text: record.text, replaces: record.id })
      }
      onRemove={(record) => change(removeProjectMemory(home, record.id))}
      onEnd={(record) => change(endProjectMemoryClaim(home, record.id))}
    />
  )
}

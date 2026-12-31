import React, { useCallback, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { EphemeralVmWorkspaceRuntime } from '@/store/slices/ephemeral-vm/ephemeral-vm-lifecycle'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import {
  getRepoExecutionHostId,
  isRuntimeOwnedSshTargetId,
  normalizeExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { countOpenRepoTerminalTabs } from '@/store/repos/repo-worktree-ids'
import { worktreeBelongsToHost } from '@/store/repos/repo-host-identity'
import { getRecipeVmSshTargetForHost } from '@/runtime/ephemeral-vm/recipe-vm-managed-host'
import { RemovalUnsavedFilesNotice } from './RemovalUnsavedFilesNotice'
import { confirmUnsavedDiscard } from '@/store/slices/worktrees/teardown/removed-workspace-unsaved-files'
import { projectRemovalTargets } from './removal-unsaved-files'
import {
  selectDetectedWorktreesByRepo,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { appStoreActions } from '@/store/actions'

// NUL cannot occur in project names, so translated name-token splitting is unambiguous.
const NAME_TOKEN = '\u0000'

function vmRemovalDescription(
  removal: EphemeralVmWorkspaceRuntime['removal'],
  t: Translate
): string {
  if (removal === 'keeps-vm') {
    return t(
      'auto.components.sidebar.RemoveFolderDialog.vmKept',
      'This only removes {{name}} from Ceruden. Its VM keeps running, so delete it with your provider when you’re done.',
      { name: NAME_TOKEN }
    )
  }
  return removal === 'deletes-vm'
    ? t(
        'auto.components.sidebar.RemoveFolderDialog.vmDeleted',
        'This removes {{name}} from Ceruden and deletes its VM and the files on it. Push anything you want to keep first.',
        { name: NAME_TOKEN }
      )
    : t(
        'auto.components.sidebar.RemoveFolderDialog.vmMayBeDeleted',
        'This removes {{name}} from Ceruden and may delete its VM and the files on it. Push anything you want to keep first.',
        { name: NAME_TOKEN }
      )
}

const RemoveFolderDialog = React.memo(function RemoveFolderDialog() {
  const t = useTranslate()
  useUiLanguageRevision()
  const activeModal = useAppStoreKey('activeModal')
  const modalData = useAppStoreKey('modalData')
  const closeModal = appStoreActions.closeModal
  const removeProject = appStoreActions.removeProject

  const isOpen = activeModal === 'confirm-remove-folder'
  const repoId = typeof modalData.repoId === 'string' ? modalData.repoId : ''
  const displayName = typeof modalData.displayName === 'string' ? modalData.displayName : ''
  const hostId =
    typeof modalData.hostId === 'string' ? normalizeExecutionHostId(modalData.hostId) : null

  // Remote files remain on the named host’s disk; ghost-host labels explain where recovery is possible.
  const sshConnectionId = useAppStoreKey(
    'repos',
    (repos) =>
      repos
        .find((repo) => repo.id === repoId && (!hostId || getRepoExecutionHostId(repo) === hostId))
        ?.connectionId?.trim() ?? null
  )
  const sshHostLabel = useAppStoreFields(['sshTargetLabels', 'removedSshTargetLabels'], (s) => {
    if (!sshConnectionId) {
      return null
    }
    return (
      s.sshTargetLabels.get(sshConnectionId) ??
      s.removedSshTargetLabels.get(sshConnectionId) ??
      sshConnectionId
    )
  })

  const onRecipeVmServer = useAppStore(
    (s) =>
      getRecipeVmSshTargetForHost(s.runtimeEnvironments, hostId) !== null ||
      (selectWorktreesByRepo(s)[repoId] ?? []).some(
        (worktree) =>
          worktree.hostId === hostId && worktree.ephemeralVmCheckoutMode === 'provisioned-root'
      )
  )

  const worktreesByRepo = useAppStore((s) => selectWorktreesByRepo(s))
  const detectedWorktreesByRepo = useAppStore((s) => selectDetectedWorktreesByRepo(s))
  const vmRemoval = useAppStoreKey('ephemeralVmRuntimesByWorkspaceId', (runtimes) => {
    const removals = new Set(
      (worktreesByRepo[repoId] ?? [])
        .filter((worktree) => worktree.hostId === hostId)
        .map((worktree) => runtimes[worktree.id]?.removal)
        .filter((removal) => removal !== undefined)
    )
    return removals.size === 1 ? [...removals][0] : undefined
  })
  const onVm = onRecipeVmServer || isRuntimeOwnedSshTargetId(sshConnectionId)
  const onCloudComputer = onVm && vmRemoval === 'cloud-computer'

  const unsavedTargets = useMemo(
    () =>
      projectRemovalTargets(
        { worktreesByRepo, detectedWorktreesByRepo },
        repoId ? [{ repoId, hostId }] : []
      ),
    [detectedWorktreesByRepo, hostId, repoId, worktreesByRepo]
  )

  // The main checkout is the project itself; every other row on this host leaves Ceruden with it (#17645).
  const linkedWorkspaceCount = useMemo(
    () =>
      hostId
        ? (worktreesByRepo[repoId] ?? []).filter(
            (worktree) => !worktree.isMainWorktree && worktreeBelongsToHost(worktree, hostId)
          ).length
        : 0,
    [hostId, repoId, worktreesByRepo]
  )
  const linkedWorkspaceWarning =
    linkedWorkspaceCount === 0
      ? null
      : t(
          'auto.components.sidebar.RemoveFolderDialog.linkedWorkspaceWarning',
          '{{count}} workspaces in this project will also be removed from Ceruden.',
          {
            count: linkedWorkspaceCount,
            defaultValue_one:
              '{{count}} workspace in this project will also be removed from Ceruden.'
          }
        )

  const openTerminalCount = useAppStore((s) =>
    repoId && hostId ? countOpenRepoTerminalTabs(s, repoId, hostId) : 0
  )
  const openTerminalWarning =
    openTerminalCount === 0
      ? null
      : t(
          'auto.components.sidebar.RemoveFolderDialog.openTerminalWarning',
          '{{count}} open terminals in this project will be closed.',
          {
            count: openTerminalCount,
            defaultValue_one: '{{count}} open terminal in this project will be closed.'
          }
        )

  // Translate the whole sentence for reorderable locales, then restore emphasis at the name sentinel.
  const description = onCloudComputer
    ? t(
        'cloudComputer.delete.description',
        'This deletes {{name}}’s cloud computer and every file on it. Push anything you want to keep first.',
        { name: NAME_TOKEN }
      )
    : onVm
      ? vmRemovalDescription(vmRemoval, t)
      : sshHostLabel
        ? t(
            'auto.components.sidebar.RemoveFolderDialog.removeDescriptionSsh',
            'This only removes {{name}} from Ceruden. Its files stay on {{host}}, re-add that SSH host to recover it.',
            { name: NAME_TOKEN, host: sshHostLabel }
          )
        : t(
            'auto.components.sidebar.RemoveFolderDialog.removeDescriptionLocal',
            'This only removes {{name}} from Ceruden. It is still on your disk.',
            { name: NAME_TOKEN }
          )
  const [descriptionBeforeName, descriptionAfterName] = description.split(NAME_TOKEN)

  const handleConfirm = useCallback(() => {
    // Require the opener’s host so same-ID rows on other hosts cannot be removed.
    if (repoId && hostId) {
      void removeProject(repoId, {
        hostId,
        errorFeedback: 'toast',
        confirmedDiscards: confirmUnsavedDiscard(useAppStore.getState, unsavedTargets)
      })
    }
    closeModal()
  }, [closeModal, hostId, removeProject, repoId, unsavedTargets])

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        closeModal()
      }
    },
    [closeModal]
  )

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent surface="security" className="max-w-sm sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-sm">
            {onCloudComputer
              ? t('cloudComputer.delete.title', 'Delete cloud computer?')
              : t('auto.components.sidebar.RemoveFolderDialog.removeProject', 'Remove project?')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {descriptionBeforeName}
            <span className="break-all font-medium text-foreground">{displayName}</span>
            {descriptionAfterName}
          </DialogDescription>
          {linkedWorkspaceWarning ? (
            <p className="text-xs font-medium text-foreground">{linkedWorkspaceWarning}</p>
          ) : null}
          {openTerminalWarning ? (
            <p className="text-xs font-medium text-foreground">{openTerminalWarning}</p>
          ) : null}
        </DialogHeader>
        <RemovalUnsavedFilesNotice targets={unsavedTargets} enabled={isOpen} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => handleOpenChange(false)}>
            {t('auto.components.sidebar.RemoveFolderDialog.d36883e046', 'Cancel')}
          </Button>
          <Button variant="destructive" onClick={handleConfirm}>
            {onCloudComputer
              ? t('common.delete', 'Delete')
              : t('auto.components.sidebar.RemoveFolderDialog.4dc5b5065b', 'Remove')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
})

export default RemoveFolderDialog

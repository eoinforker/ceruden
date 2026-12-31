import { ModalBoundary } from '@/app-shell/root-surfaces/app-root-surface-boundaries'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStoreKey } from '@/store/use-app-store-keys'

const CerudenYamlTrustDialog = lazy(() => import('./CerudenYamlTrustDialog'))

/** Mounted at the app root so trust prompts work from Settings and toasts when the sidebar is unmounted. */
export function CerudenYamlTrustDialogHost(): React.JSX.Element | null {
  const open = useAppStoreKey(
    'activeModal',
    (activeModal) => activeModal === 'confirm-ceruden-yaml-hooks'
  )
  return open ? (
    <ModalBoundary boundaryId="modal.ceruden-yaml-trust" resetKey>
      <CerudenYamlTrustDialog />
    </ModalBoundary>
  ) : null
}

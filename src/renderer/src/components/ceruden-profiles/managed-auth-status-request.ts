import { useEffect } from 'react'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'

export function useManagedAuthStatus() {
  const authStatus = useAppStoreKey('cerudenProfileAuthStatus')
  const authStatusError = useAppStoreKey('cerudenProfileAuthStatusError')
  const retrying = useAppStoreKey('cerudenProfileAuthStatusLoading')

  useEffect(() => {
    if (authStatus === null && !authStatusError) {
      void appStoreActions.fetchCerudenProfileAuthStatus('initial')
    }
  }, [authStatus, authStatusError])

  return {
    authStatus,
    authStatusError,
    retrying,
    retry: () => {
      void appStoreActions.fetchCerudenProfileAuthStatus('retry')
    }
  }
}

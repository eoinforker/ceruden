// @protected-copy scope=file
import type { Translate } from '@/i18n/use-translate'
import { HOST_COPY } from '../../../../shared/host-copy/host-copy'

/** A Ceruden account sign-in failure in the UI language; null for any other code or a
 *  message missing its parameters, so the caller shows the host's English. */
export function cerudenAccountRefusalText(
  code: string,
  t: Translate,
  params?: Record<string, string>
): string | null {
  switch (code) {
    case 'cerudenAccountCertificateFailed':
      return typeof params?.code === 'string'
        ? t('hostCopy.cerudenAccountCertificateFailed', HOST_COPY.cerudenAccountCertificateFailed, {
            code: params.code
          })
        : null
    case 'cerudenAccountOrgPolicyInvalid':
      return typeof params?.error === 'string'
        ? t('hostCopy.cerudenAccountOrgPolicyInvalid', HOST_COPY.cerudenAccountOrgPolicyInvalid, {
            error: params.error
          })
        : null
    case 'cerudenAccountOrgNotApproved':
      return t('hostCopy.cerudenAccountOrgNotApproved', HOST_COPY.cerudenAccountOrgNotApproved)
    default:
      return null
  }
}

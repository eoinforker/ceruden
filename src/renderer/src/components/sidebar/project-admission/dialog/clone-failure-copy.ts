import type { Translate } from '@/i18n/use-translate'

export type CloneFailureCopy = {
  message: string
  /** What Git said, when `message` replaces it. */
  detail: string | null
}

const ADDRESS_NOT_FOUND =
  /repository .*(?:not found|does not exist)|repository not found|does not appear to be a git repository|returned error: 404|unable to find remote helper|protocol .* is not supported/i
const SIGN_IN_NEEDED =
  /could not read (?:username|password)|authentication failed|terminal prompts disabled|returned error: 40[13]|permission denied \([^)]*publickey/i
const UNREACHABLE =
  /could not resolve host|couldn't connect to server|failed to connect to|connection (?:timed out|refused)|network is unreachable/i
const FOLDER_NOT_WRITABLE =
  /could not create (?:work tree|leading directories)|cannot mkdir|eacces|eperm|erofs/i
const DISK_FULL = /no space left on device|enospc/i

export function describeCloneFailure(error: string, t: Translate): CloneFailureCopy {
  const detail = error.replace(/^Clone failed:\s*/i, '').replace(/^(?:fatal|error):\s*/i, '')
  if (DISK_FULL.test(error)) {
    return { message: t('clone.failure.diskFull', 'The disk is full. Free some space.'), detail }
  }
  if (FOLDER_NOT_WRITABLE.test(error)) {
    return {
      message: t(
        'clone.failure.folder',
        'Can’t save to that parent folder. Choose one you can write to.'
      ),
      detail
    }
  }
  // Git blames access for every other HTTP failure, so this one yields to the more exact causes.
  const unreachable =
    UNREACHABLE.test(error) ||
    (/unable to access '/i.test(error) &&
      !SIGN_IN_NEEDED.test(error) &&
      !ADDRESS_NOT_FOUND.test(error))
  if (unreachable) {
    return {
      message: t(
        'clone.failure.unreachable',
        'Couldn’t reach that address. Check it for typos, and check your connection.'
      ),
      detail
    }
  }
  if (SIGN_IN_NEEDED.test(error)) {
    return {
      message: t(
        'clone.failure.signIn',
        'That repository is private or doesn’t exist. Check the address, and that Git is signed in to an account that can open it.'
      ),
      detail
    }
  }
  if (ADDRESS_NOT_FOUND.test(error)) {
    return {
      message: t(
        'clone.failure.notFound',
        'No repository at that address. Check it for typos, and that you have access.'
      ),
      detail
    }
  }
  return { message: detail, detail: null }
}

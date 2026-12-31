import type { CerudenRuntimeService } from '../../ceruden-runtime'

export const availableRevealWorkspace: CerudenRuntimeService['prepareStructuredAgentSessionRevealWorkspace'] =
  async () => ({
    current: () => true,
    check: () => {},
    release: Object.assign(() => {}, { isCurrent: () => true })
  })

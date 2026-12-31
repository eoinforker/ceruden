import type { SkillInstallDestination } from '../../../shared/skills/installation/skill-install-contract'
import type { CerudenRuntimeService } from '../../runtime/ceruden-runtime'

export async function classifySkillCloudInstallTarget(
  runtime: CerudenRuntimeService,
  input: { environmentId?: string; destination: SkillInstallDestination }
): Promise<'local' | 'remote'> {
  return input.environmentId || (await runtime.skillInstallDestinationUsesSsh(input.destination))
    ? 'remote'
    : 'local'
}

import { describe, expect, it } from 'vitest'
import {
  buildAwsOidcTrustPolicyJson,
  buildProjectOidcClaims,
  CERUDEN_CLOUD_OIDC_AUDIENCE,
  CERUDEN_CLOUD_OIDC_ISSUER,
  resolveProjectCloudOidcIssuer
} from './project-cloud-oidc-contract'
import { buildAwsOidcCliSetupScript } from './aws-secrets-permissions-policy'
import {
  resolveCloudSnapshotBuildPolicy,
  unifyLegacyCloudProject
} from './project-cloud-target-adapter'

describe('Project Cloud OIDC contract & snapshot hygiene', () => {
  it('mints short-lived principal-scoped OIDC claims and least-privilege AWS trust policy without upstream defaults', () => {
    expect(CERUDEN_CLOUD_OIDC_ISSUER).toBe('')
    expect(resolveProjectCloudOidcIssuer({})).toBe('')
    expect(
      resolveProjectCloudOidcIssuer({
        PERIENT_CLOUD_OIDC_ISSUER: 'https://oidc.ceruden.example'
      })
    ).toBe('https://oidc.ceruden.example')

    const defaultClaims = buildProjectOidcClaims({
      orgId: 'org_acme',
      projectId: 'proj_123',
      principalKind: 'bot',
      principalId: 'bot_deploy',
      nowSeconds: 1_700_000_000
    })
    expect(defaultClaims.iss).toBe('')
    expect(defaultClaims.aud).toBe(CERUDEN_CLOUD_OIDC_AUDIENCE)
    expect(defaultClaims.sub).toBe('org:org_acme:project:proj_123:principal:bot:bot_deploy')
    expect(defaultClaims.exp - defaultClaims.iat).toBe(300)

    const defaultPolicy = JSON.parse(
      buildAwsOidcTrustPolicyJson({
        orgId: 'org_acme',
        projectId: 'proj_123',
        awsAccountId: '123456789012'
      })
    )
    expect(defaultPolicy.Statement[0].Principal.Federated).toBe(
      'arn:aws:iam::123456789012:oidc-provider/<YOUR_OIDC_ISSUER_HOST>'
    )
    expect(defaultPolicy.Statement[0].Condition.StringLike['<YOUR_OIDC_ISSUER_HOST>:sub']).toBe(
      'org:org_acme:project:proj_123:principal:*'
    )

    const configuredPolicy = JSON.parse(
      buildAwsOidcTrustPolicyJson({
        orgId: 'org_acme',
        projectId: 'proj_123',
        awsAccountId: '123456789012',
        issuer: 'https://oidc.ceruden.example'
      })
    )
    expect(configuredPolicy.Statement[0].Principal.Federated).toBe(
      'arn:aws:iam::123456789012:oidc-provider/oidc.ceruden.example'
    )
    expect(configuredPolicy.Statement[0].Condition.StringLike['oidc.ceruden.example:sub']).toBe(
      'org:org_acme:project:proj_123:principal:*'
    )

    const setupScript = buildAwsOidcCliSetupScript({
      projectId: 'proj_123',
      awsAccountId: '123456789012'
    })
    expect(setupScript).toContain('--url "<YOUR_OIDC_ISSUER_URL>"')
    expect(setupScript).not.toContain('ceruden.com')
  })

  it('excludes runtime-only secrets from snapshot builds and preserves initialize script', () => {
    const project = unifyLegacyCloudProject({
      environment: {
        id: 'env_1',
        name: 'Acme Cloud',
        repos: [{ url: 'https://github.com/acme/api.git' }],
        installScript: 'pnpm install --frozen-lockfile',
        envVarNames: ['NPM_TOKEN']
      }
    })
    project.config = {
      ...project.config,
      secretDeclarations: [
        { name: 'NPM_TOKEN', required: true, stage: 'build' },
        { name: 'BUILD_AND_RUN', required: true, stage: 'both' },
        { name: 'PROD_DB_URL', required: true, stage: 'runtime' },
        { name: 'DEFAULT_RUNTIME_SECRET', required: true }
      ]
    }
    const buildPolicy = resolveCloudSnapshotBuildPolicy({ project })
    expect(buildPolicy.initializeScript).toBe('pnpm install --frozen-lockfile')
    expect(buildPolicy.allowedBuildSecretNames).toEqual(['NPM_TOKEN', 'BUILD_AND_RUN'])
  })
})

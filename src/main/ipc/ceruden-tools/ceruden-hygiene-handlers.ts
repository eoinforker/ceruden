// Clean-room MIT IPC handlers for Ceruden security/IP hygiene audits and SARIF 2.1.0 export.
import type { CerudenHygieneAuditSummary } from '../../../preload/api/ceruden-tools/ceruden-tools-api'
import {
  auditBrandIpHygiene,
  formatBrandIpAuditMarkdown,
  loadWorkspaceSecurityFindings,
  type BrandIpCheck,
  type SecurityFinding
} from '../../security-hygiene/security-hygiene'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import {
  resolveValidatedWorkspaceDir,
  type WorkspacePathAuthorizer
} from './ceruden-studio-fs-handlers'

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readWorkspacePathArg(rawArgs: unknown, label: string): string {
  if (!isRecord(rawArgs) || typeof rawArgs.workspacePath !== 'string') {
    throw new Error(`${label} requires a workspacePath string.`)
  }
  return rawArgs.workspacePath
}

function checkToSarifLevel(status: BrandIpCheck['status']): 'error' | 'warning' | 'note' {
  return status === 'fail' ? 'error' : status === 'warn' ? 'warning' : 'note'
}

function findingToSarifLevel(severity: SecurityFinding['severity']): 'error' | 'warning' | 'note' {
  if (severity === 'critical' || severity === 'high') {
    return 'error'
  }
  return severity === 'medium' ? 'warning' : 'note'
}

async function runHygieneAudit(
  rawArgs: unknown,
  authorizeWorkspacePath: WorkspacePathAuthorizer
): Promise<CerudenHygieneAuditSummary> {
  const workspacePath = await resolveValidatedWorkspaceDir(
    readWorkspacePathArg(rawArgs, 'Hygiene audit'),
    authorizeWorkspacePath
  )
  const audit = await auditBrandIpHygiene(workspacePath)
  return {
    workspacePath,
    target: audit.target,
    scannedFiles: audit.scannedFiles,
    truncated: audit.truncated,
    score: audit.score,
    counts: audit.counts,
    checks: audit.checks,
    ...(audit.designSignals ? { designSignals: audit.designSignals } : {}),
    ...(audit.note ? { note: audit.note } : {}),
    markdown: formatBrandIpAuditMarkdown(audit)
  }
}

async function exportHygieneSarif(
  rawArgs: unknown,
  authorizeWorkspacePath: WorkspacePathAuthorizer
): Promise<{ sarifJson: string; findingCount: number }> {
  const workspacePath = await resolveValidatedWorkspaceDir(
    readWorkspacePathArg(rawArgs, 'SARIF export'),
    authorizeWorkspacePath
  )
  const [audit, loaded] = await Promise.all([
    auditBrandIpHygiene(workspacePath),
    loadWorkspaceSecurityFindings(workspacePath)
  ])

  const rulesMap = new Map<string, Record<string, unknown>>()
  const results: Record<string, unknown>[] = []

  for (const check of audit.checks) {
    if (check.status === 'pass') {
      continue
    }
    const ruleId = `ceruden.hygiene.${check.id}`
    if (!rulesMap.has(ruleId)) {
      rulesMap.set(ruleId, {
        id: ruleId,
        name: check.label,
        shortDescription: { text: check.label },
        ...(check.remediation ? { help: { text: check.remediation } } : {}),
        properties: { tags: ['security', 'hygiene', check.category] }
      })
    }
    const locations = (check.locations && check.locations.length > 0 ? check.locations : ['.']).map(
      (loc) => ({
        physicalLocation: {
          artifactLocation: { uri: loc.replace(/\\/g, '/'), uriBaseId: '%SRCROOT%' }
        }
      })
    )
    results.push({
      ruleId,
      level: checkToSarifLevel(check.status),
      message: { text: check.detail },
      locations,
      properties: {
        category: check.category,
        ...(check.remediation ? { remediation: check.remediation } : {})
      }
    })
  }

  for (const finding of loaded.findings) {
    if (!rulesMap.has(finding.ruleId)) {
      rulesMap.set(finding.ruleId, {
        id: finding.ruleId,
        name: finding.ruleId,
        shortDescription: { text: finding.title },
        ...(finding.remediation ? { help: { text: finding.remediation } } : {}),
        properties: { tags: [...finding.tags] }
      })
    }
    results.push({
      ruleId: finding.ruleId,
      level: findingToSarifLevel(finding.severity),
      message: { text: finding.summary },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: finding.file, uriBaseId: '%SRCROOT%' },
            ...(finding.startLine !== undefined
              ? {
                  region: {
                    startLine: finding.startLine,
                    ...(finding.endLine !== undefined ? { endLine: finding.endLine } : {})
                  }
                }
              : {})
          }
        }
      ],
      properties: {
        findingId: finding.id,
        confidence: finding.confidence,
        status: finding.status
      }
    })
  }

  const sarifDoc = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'ceruden-hygiene',
            version: '1.0.0',
            rules: [...rulesMap.values()]
          }
        },
        results
      }
    ]
  }
  return {
    sarifJson: `${JSON.stringify(sarifDoc, null, 2)}\n`,
    findingCount: results.length
  }
}

export function registerCerudenHygieneHandlers(
  ipc: IpcHandleRegistrar,
  authorizeWorkspacePath: WorkspacePathAuthorizer
): void {
  ipc.handle('ceruden-tools:hygiene:runAudit', (_event, rawArgs?: unknown) =>
    runHygieneAudit(rawArgs, authorizeWorkspacePath)
  )
  ipc.handle('ceruden-tools:hygiene:exportSarif', (_event, rawArgs?: unknown) =>
    exportHygieneSarif(rawArgs, authorizeWorkspacePath)
  )
}

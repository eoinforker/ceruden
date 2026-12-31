// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

export { auditDtcgTokens } from './dtcg-audit'
export { extractWorkspaceDtcgTokens } from './dtcg-extract'
export { evaluateDesignJury, JURY_THRESHOLD, type JuryLaneScore, type JuryVerdict } from './jury'
export {
  clampElementPayload,
  sanitizeDesignUrl,
  scrubDesignText,
  sliceSurrogateSafe,
  type ClampedElement
} from './privacy-scrub'
export {
  compareDesignScans,
  formatDesignDiffMarkdown,
  formatDesignScanMarkdown,
  loadScanBaseline,
  saveScanBaseline
} from './scan-baseline'
export {
  findDesignSkill,
  renderDesignSkillPrompt,
  DESIGN_SKILLS,
  type DesignSkill,
  type DesignSkillStage
} from './skills-registry'
export {
  createDefaultDesignState,
  DEFAULT_STAGE_URL,
  formatAnnotationsMarkdown,
  loadDesignState,
  mutateDesignState,
  saveDesignState,
  designStatePath,
  type DesignAnnotation,
  type DesignMarkupShape,
  type DesignGuide,
  type WorkspaceDesignState
} from './state-store'
export type {
  ContrastPair,
  DtcgAuditReport,
  DtcgContrastCheck,
  DtcgExtractionResult,
  DtcgIssue,
  WcagContrastResult
} from './token-types'
export {
  checkWcagContrast,
  computeWcagContrastRatio,
  suggestAccessibleColor
} from './wcag-contrast'
export { scanWorkspaceDesignSignals } from './workspace-scan'
export type {
  DesignScanDiff,
  WorkspaceDesignScan,
  WorkspaceFinding,
  WorkspaceFindingKind
} from './workspace-scan-types'

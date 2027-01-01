import type { BotMascotId } from '../../bot-avatar'

export const SIDEBAR_SECTION_IDS = ['threads', 'projects', 'bots'] as const
export type SidebarSectionId = (typeof SIDEBAR_SECTION_IDS)[number]

export type FaceStyle = 'animals' | 'marks' | 'shapes'
export const DEFAULT_FACE_STYLE: FaceStyle = 'marks'

export type SidebarSectionSettings = {
  /** Left-sidebar sections turned off; absent shows Threads, Projects and Bots. */
  sidebarHiddenSections?: SidebarSectionId[]
  /** The one-time "choose your sections" card has been answered. */
  sidebarSectionsIntroSeen?: boolean
  /** Shows the open project's wall behind the panes; absent is off. */
  projectWalls?: boolean
  /** How bots, workspaces and you are drawn; absent is marks. */
  faceStyle?: FaceStyle
  /** The avatar shown as you on this computer; absent picks one from your account. */
  profileFace?: BotMascotId
}

/** Threads or Projects must stay: Bots can be off for a whole team, and would leave an empty sidebar. */
export function normalizeHiddenSidebarSections(value: unknown): SidebarSectionId[] {
  if (!Array.isArray(value)) {
    return []
  }
  const hidden = SIDEBAR_SECTION_IDS.filter((id) => value.includes(id))
  return hidden.includes('threads') && hidden.includes('projects')
    ? hidden.filter((id) => id !== 'projects')
    : hidden
}

export function withSidebarSection(
  hidden: readonly SidebarSectionId[],
  id: SidebarSectionId,
  shown: boolean
): SidebarSectionId[] {
  return SIDEBAR_SECTION_IDS.filter((other) => (other === id ? !shown : hidden.includes(other)))
}

export const STARTER_WORKSPACE_NAME = 'Start here'

// Home, its numbered or suffixed fallbacks, and the home directory itself.
const STARTER_PROJECT_NAME = /^(?:(?:Ceruden )?Home(?: \d+|-\w{6})?|~)$/

export function isStarterProjectName(name: string | null | undefined): boolean {
  return STARTER_PROJECT_NAME.test(name?.trim() ?? '')
}

/** The place every install starts with, which holds chats that have no project. A rename makes it the user's own. */
export function isStarterWorkspace(names: {
  project: string | null | undefined
  workspace: string | null | undefined
}): boolean {
  return names.workspace?.trim() === STARTER_WORKSPACE_NAME && isStarterProjectName(names.project)
}

import type { UnfinishedItem } from './unfinished-work'

export type UnfinishedWorkFound = {
  items: UnfinishedItem[]
  /** More workspaces were left behind than one reading asks git about. */
  moreWorkspaces: boolean
}

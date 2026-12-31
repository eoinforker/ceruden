import type {
  AiVaultAgent,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'

export type FoundChat = { id: string; title: string | null; agent: AiVaultAgent; at: number }

export type FoundProject = {
  path: string
  name: string
  agents: readonly AiVaultAgent[]
  /** Newest first, never empty. */
  chats: readonly FoundChat[]
  lastTitle: string | null
}

const TITLE_LIMIT = 80

/** Null for a chat with no words of its own, listed as its agent and id. */
function chatTitle({ title, sessionId }: AiVaultSession): string | null {
  const line = title.replace(/\s+/g, ' ').trim()
  if (!line || line.endsWith(sessionId.slice(0, 8))) {
    return null
  }
  return line.length > TITLE_LIMIT ? `${line.slice(0, TITLE_LIMIT - 1).trimEnd()}…` : line
}

function folderName(path: string, parts = 1): string {
  return path.split(/[\\/]/).filter(Boolean).slice(-parts).join('/')
}

/** The projects behind earlier agent chats, the most recently used first. */
export function groupFoundProjects(
  sessions: readonly AiVaultSession[],
  roots: Readonly<Record<string, string>>
): FoundProject[] {
  const byRoot = new Map<string, FoundChat[]>()
  for (const session of sessions) {
    const root = session.cwd ? roots[session.cwd] : undefined
    if (!root || session.subagent) {
      continue
    }
    const at = Date.parse(session.updatedAt ?? session.modifiedAt)
    const chat = { id: session.id, title: chatTitle(session), agent: session.agent, at }
    byRoot.set(root, [...(byRoot.get(root) ?? []), chat])
  }
  const names = [...byRoot.keys()].map(folderName)
  return [...byRoot]
    .map(([path, chats]) => {
      const newest = chats.toSorted((a, b) => b.at - a.at)
      return {
        path,
        name:
          names.indexOf(folderName(path)) === names.lastIndexOf(folderName(path))
            ? folderName(path)
            : folderName(path, 2),
        agents: [...new Set(newest.map((chat) => chat.agent))],
        chats: newest,
        lastTitle: newest.find((chat) => chat.title)?.title ?? null
      }
    })
    .toSorted((a, b) => b.chats[0].at - a.chats[0].at)
}

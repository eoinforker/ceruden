// Words for carrying a chat on with another agent after its own reached a usage limit.

export const AGENT_SESSION_LIMIT_HANDOVER_MESSAGE =
  "The previous agent reached its usage limit partway through, and you're taking over this chat. Before continuing, check what it already finished, and don't repeat it. If it was waiting for the user's answer or approval, treat it as unanswered and ask again. Then carry on."

export const limitHandoverNote = (from: string, to: string): string =>
  `${from} reached its usage limit, so Ceruden asked ${to} to carry on.`

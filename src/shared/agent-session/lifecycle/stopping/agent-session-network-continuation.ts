// Words for continuing a turn whose connection dropped mid-turn while Ceruden kept running.

export const AGENT_SESSION_NETWORK_CONTINUATION_MESSAGE =
  "The connection dropped partway through, so your previous reply did not finish. Ceruden retried your turn. Before continuing, check whether your most recent action completed, and don't repeat it if it did. If you were waiting for the user's answer or approval, treat it as unanswered and ask again. Then carry on."

export const AGENT_SESSION_NETWORK_CONTINUATION_NOTE =
  'The connection dropped partway through, so Ceruden retried and asked the agent to carry on.'

/** Repeated drops need the person, not another silent try. */
export const AGENT_SESSION_NETWORK_CONTINUATION_SPENT_NOTE =
  'The connection kept dropping, so Ceruden stopped retrying. Send a message to try again.'

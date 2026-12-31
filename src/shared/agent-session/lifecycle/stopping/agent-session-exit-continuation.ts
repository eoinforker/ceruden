// Words for continuing a turn whose agent process died while Ceruden kept running.

export const AGENT_SESSION_EXIT_CONTINUATION_MESSAGE =
  "Your process stopped unexpectedly, so your previous reply was cut off partway through. Ceruden restarted you. Before continuing, check whether your most recent action completed, and don't repeat it if it did. If you were waiting for the user's answer or approval, treat it as unanswered and ask again. Then carry on."

export const AGENT_SESSION_EXIT_CONTINUATION_NOTE =
  'The agent stopped partway through, so Ceruden restarted it and asked it to carry on.'

/** One dying repeatedly needs the person, not another silent try. */
export const AGENT_SESSION_EXIT_CONTINUATION_SPENT_NOTE =
  'The agent kept stopping, so Ceruden left it stopped. Send a message to try again.'

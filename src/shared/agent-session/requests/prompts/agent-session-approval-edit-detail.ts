import { isRecord } from '../../../agent-status/child-work/agent-status-child-work-value-guards'
import {
  diffFromToolCall,
  type NativeChatDiffLine
} from '../../../native-chat/tools/native-chat-diff'
import {
  MAX_TOOL_DETAIL_LENGTH,
  normalizeToolInput
} from '../../../native-chat/tools/native-chat-tool-summary'

export type EditApprovalDetail = {
  /** `write` puts a whole file in place; `edit` changes part of one. */
  kind: 'write' | 'edit'
  path: string
  lines: NativeChatDiffLine[]
  /** Every other argument as compact JSON; null when none is left. */
  otherArguments: string | null
  /** The stored detail was cut at its size limit, so the lines are not the whole change. */
  cut: boolean
}

/** A write or edit call's stored input JSON read as its change; null leaves any other detail as stored. */
export function readEditApprovalDetail(
  detail: string,
  toolName: string | undefined
): EditApprovalDetail | null {
  if (toolName !== 'Write' && toolName !== 'Edit') {
    return null
  }
  const whole = normalizeToolInput(detail)
  const input = isRecord(whole) ? whole : parseCutObject(detail)
  if (!input) {
    return null
  }
  const { file_path: path, ...body } = input
  if (typeof path !== 'string' || !path) {
    return null
  }
  const shape = toolName === 'Write' ? readWrite(body) : readEdit(body)
  if (!shape) {
    return null
  }
  // The stored detail bounds the lines, so none may be dropped here.
  const lines = diffFromToolCall(toolName, shape.change, MAX_TOOL_DETAIL_LENGTH + 2) ?? []
  return {
    kind: toolName === 'Write' ? 'write' : 'edit',
    path,
    lines,
    otherArguments: Object.keys(shape.rest).length > 0 ? JSON.stringify(shape.rest) : null,
    cut: input !== whole
  }
}

type Shape = { change: Record<string, string>; rest: Record<string, unknown> }

function readWrite({ content, ...rest }: Record<string, unknown>): Shape | null {
  return typeof content === 'string' ? { change: { content }, rest } : null
}

function readEdit({
  old_string: oldText,
  new_string: newText = '',
  replace_all: replaceAll,
  ...others
}: Record<string, unknown>): Shape | null {
  if (typeof oldText !== 'string' || typeof newText !== 'string') {
    return null
  }
  const rest = replaceAll ? { replace_all: replaceAll, ...others } : others
  return { change: { old_string: oldText, new_string: newText }, rest }
}

/** Reads JSON cut inside its last string by closing it, dropping at most one broken escape. */
function parseCutObject(detail: string): Record<string, unknown> | null {
  if (detail.length <= MAX_TOOL_DETAIL_LENGTH || !detail.endsWith('…')) {
    return null
  }
  for (let dropped = 1; dropped <= 7; dropped += 1) {
    try {
      const value: unknown = JSON.parse(`${detail.slice(0, -dropped)}"}`)
      return isRecord(value) ? value : null
    } catch {
      // Still inside an escape: drop one more character.
    }
  }
  return null
}

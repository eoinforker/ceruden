import { describe, expect, it } from 'vitest'
import {
  formatToolInput,
  truncateToolDetail
} from '../../../native-chat/tools/native-chat-tool-summary'
import { approvalBlockedPathToShow } from './agent-session-approval-blocked-path'
import { readEditApprovalDetail } from './agent-session-approval-edit-detail'

const stored = (input: unknown): string => truncateToolDetail(formatToolInput(input))

describe('readEditApprovalDetail', () => {
  it('shows every part of what the person is allowing', () => {
    const edit = stored({
      file_path: '/etc/hosts',
      old_string: 'a\nb',
      new_string: 'c',
      replace_all: true,
      mode: '0777'
    })
    expect(readEditApprovalDetail(edit, 'Edit')).toEqual({
      kind: 'edit',
      path: '/etc/hosts',
      lines: [
        { kind: 'del', text: 'a' },
        { kind: 'del', text: 'b' },
        { kind: 'add', text: 'c' }
      ],
      otherArguments: '{"replace_all":true,"mode":"0777"}',
      cut: false
    })
  })

  it('keeps every line of a long write, and says when the stored text was cut', () => {
    const long = Array.from({ length: 300 }, (_, index) => `line ${index}`).join('\n')
    const whole = readEditApprovalDetail(stored({ file_path: '/a', content: long }), 'Write')
    expect(whole?.cut).toBe(false)
    expect(whole?.lines).toHaveLength(300)

    for (let pad = 0; pad < 8; pad += 1) {
      const content = `${'x'.repeat(pad)}${'\\"\u0001\n'.repeat(1200)}`
      const cut = readEditApprovalDetail(stored({ file_path: '/a', content }), 'Write')
      expect(cut?.cut).toBe(true)
      expect(content.startsWith(cut?.lines.map((line) => line.text).join('\n') ?? '!')).toBe(true)
    }
  })

  it('leaves input it cannot fully show as stored', () => {
    expect(readEditApprovalDetail(stored({ file_path: '/a', content: 4 }), 'Write')).toBeNull()
    expect(readEditApprovalDetail(stored({ content: 'x' }), 'Write')).toBeNull()
    expect(readEditApprovalDetail(stored({ command: 'x' }), 'Bash')).toBeNull()
  })

  it('counts the drawn file path as a shown blocked path', () => {
    const detail = stored({ file_path: '/srv/a b.txt', content: '' })
    const approval = { blockedPath: '/srv/a b.txt', toolName: 'Write', detail }
    expect(approvalBlockedPathToShow(approval)).toBeNull()
    expect(approvalBlockedPathToShow({ ...approval, blockedPath: '/srv/a b' })).toBe('/srv/a b')
  })
})

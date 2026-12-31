export type NativeChatCitationKind = 'artifact' | 'task' | 'option'

export type NativeChatCitation = {
  /** Stable deduplication key (e.g. `artifact:<slug>`, `task:<id>`, `option:<slug>`). */
  readonly id: string
  readonly kind: NativeChatCitationKind
  readonly title: string
  readonly subtitle?: string
  readonly status?: string
  readonly url?: string
  readonly excerpt?: string
  readonly sourceId?: string
}

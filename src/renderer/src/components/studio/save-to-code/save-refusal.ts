/** Why an edit was left for the person or an agent; each one has its own plain sentence. */
export type SaveRefusal =
  | { code: 'no-place' }
  | { code: 'not-react' }
  | { code: 'other-folder' }
  | { code: 'ambiguous-file' }
  | { code: 'missing-file' }
  | { code: 'unreadable' }
  | { code: 'remote' }
  | { code: 'unsaved' }
  | { code: 'stale' }
  | { code: 'component-tag'; tag: string }
  | { code: 'computed-class' }
  | { code: 'computed-text' }
  | { code: 'inline-style' }
  | { code: 'variant'; token: string }
  | { code: 'no-tailwind' }
  | { code: 'unsupported'; property: string }
  | { code: 'same-element' }
  | { code: 'changed' }
  | { code: 'write-failed' }

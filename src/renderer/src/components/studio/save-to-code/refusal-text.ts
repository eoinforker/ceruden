import type { Translate } from '@/i18n/use-translate'
import type { SaveRefusal } from './save-refusal'

/** One plain sentence on why this edit was not written. */
export function refusalText(t: Translate, refusal: SaveRefusal): string {
  switch (refusal.code) {
    case 'no-place':
      return t(
        'ceruden.studio.save.refusal.noPlace',
        'The page does not say which line this element comes from. Run it with a React dev server to save here.'
      )
    case 'not-react':
      return t(
        'ceruden.studio.save.refusal.notReact',
        'This element is not written in a React file, and only those can be saved here.'
      )
    case 'other-folder':
      return t(
        'ceruden.studio.save.refusal.otherFolder',
        'This page runs from a folder outside this workspace.'
      )
    case 'ambiguous-file':
      return t(
        'ceruden.studio.save.refusal.ambiguousFile',
        'Several files here have this name, and the page does not say which one it uses.'
      )
    case 'missing-file':
      return t(
        'ceruden.studio.save.refusal.missingFile',
        'The file this element comes from is not in this workspace.'
      )
    case 'unreadable':
      return t(
        'ceruden.studio.save.refusal.unreadable',
        'The file could not be read, or it has a syntax error.'
      )
    case 'remote':
      return t(
        'ceruden.studio.save.refusal.remote',
        "This workspace's files cannot be reached from here, so saving is not available."
      )
    case 'unsaved':
      return t(
        'ceruden.studio.save.refusal.unsaved',
        'This file has unsaved changes in the editor. Save or discard them first.'
      )
    case 'stale':
      return t(
        'ceruden.studio.save.refusal.stale',
        'The file no longer matches what the page shows. Reload the page and try again.'
      )
    case 'component-tag':
      return t(
        'ceruden.studio.save.refusal.componentTag',
        'This element is drawn by {{tag}}, so the change belongs inside that component.',
        { tag: `<${refusal.tag}>` }
      )
    case 'computed-class':
      return t(
        'ceruden.studio.save.refusal.computedClass',
        "This element's classes are worked out by code, not written as plain text."
      )
    case 'computed-text':
      return t(
        'ceruden.studio.save.refusal.computedText',
        'This text comes from code or data, not from words written in the file.'
      )
    case 'inline-style':
      return t(
        'ceruden.studio.save.refusal.inlineStyle',
        "This element's inline style sets the same thing and would win over a class."
      )
    case 'variant':
      return t(
        'ceruden.studio.save.refusal.variant',
        'The class {{token}} sets the same thing and could win over the new one.',
        { token: refusal.token }
      )
    case 'no-tailwind':
      return t(
        'ceruden.studio.save.refusal.noTailwind',
        'This project does not use Tailwind, so only text can be saved here.'
      )
    case 'unsupported':
      return t(
        'ceruden.studio.save.refusal.unsupported',
        'This {{property}} value has no plain Tailwind class.',
        { property: refusal.property }
      )
    case 'same-element':
      return t(
        'ceruden.studio.save.refusal.sameElement',
        'Another edit already changes the same line in a different way.'
      )
    case 'changed':
      return t(
        'ceruden.studio.save.refusal.changed',
        'This file changed while you were saving, so it was left alone. Try again.'
      )
    case 'write-failed':
      return t('ceruden.studio.save.refusal.writeFailed', 'This file could not be written.')
  }
}

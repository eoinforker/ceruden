import type { PluginThemeTokenColorRule } from '../../../../../shared/plugins/artifacts/plugin-theme-artifact'

type CodePalette = Record<
  'plain' | 'quiet' | 'comment' | 'keyword' | 'call' | 'string' | 'value' | 'type',
  string
>

const DARK: CodePalette = {
  plain: '#e8e4d9',
  quiet: '#97a4ad',
  comment: '#7d8b95',
  keyword: '#f0957d',
  call: '#6fc4f4',
  string: '#a8d391',
  value: '#e6c07a',
  type: '#8ed1c6'
}

const LIGHT: CodePalette = {
  plain: '#26221b',
  quiet: '#6b665a',
  comment: '#756f62',
  keyword: '#b0432a',
  call: '#0a6496',
  string: '#3c6d1a',
  value: '#865407',
  type: '#0e686a'
}

function tokenColors(palette: CodePalette): PluginThemeTokenColorRule[] {
  const paint = (
    color: keyof CodePalette,
    scope: string[],
    fontStyle?: string
  ): PluginThemeTokenColorRule => ({
    scope,
    settings: { foreground: palette[color], ...(fontStyle ? { fontStyle } : {}) }
  })
  return [
    paint('plain', ['variable', 'variable.parameter', 'support.type.property-name']),
    paint('quiet', ['punctuation', 'keyword.operator', 'punctuation.definition.tag']),
    paint('comment', ['comment']),
    paint('keyword', [
      'keyword',
      'keyword.control',
      'storage',
      'storage.type',
      'storage.modifier',
      'entity.name.tag',
      'variable.language',
      'meta.preprocessor'
    ]),
    paint('call', ['entity.name.function', 'support.function']),
    paint('string', ['string', 'string.regexp', 'markup.inline.raw']),
    paint('value', [
      'constant',
      'constant.numeric',
      'constant.language',
      'constant.character.escape',
      'variable.other.constant',
      'entity.other.attribute-name',
      'support.type.property-name.json'
    ]),
    paint('type', [
      'entity.name.type',
      'support.type',
      'support.class',
      'support.type.primitive',
      'entity.name.label'
    ]),
    paint('call', ['markup.heading'], 'bold'),
    paint('call', ['markup.underline.link', 'string.other.link.title.markdown']),
    paint('quiet', ['markup.quote', 'punctuation.definition.list.begin.markdown'])
  ]
}

/** Ceruden's own code colors, for the built-in themes and any theme that brings none. */
export const CERUDEN_TOKEN_COLORS: Readonly<
  Record<'light' | 'dark', readonly PluginThemeTokenColorRule[]>
> = { light: tokenColors(LIGHT), dark: tokenColors(DARK) }

function bracketColors({ quiet, value, call }: CodePalette): Record<string, string> {
  return Object.fromEntries(
    [quiet, call, value, quiet, call, value].map((color, index) => [
      `editorBracketHighlight.foreground${index + 1}`,
      color
    ])
  )
}

export const CERUDEN_EDITOR_COLORS: Readonly<Record<'light' | 'dark', Record<string, string>>> = {
  light: {
    'editor.foreground': LIGHT.plain,
    'editorLineNumber.foreground': '#a39d90',
    'editorLineNumber.activeForeground': LIGHT.quiet,
    ...bracketColors(LIGHT)
  },
  dark: {
    'editor.foreground': DARK.plain,
    'editorLineNumber.foreground': '#56636d',
    'editorLineNumber.activeForeground': DARK.quiet,
    ...bracketColors(DARK)
  }
}

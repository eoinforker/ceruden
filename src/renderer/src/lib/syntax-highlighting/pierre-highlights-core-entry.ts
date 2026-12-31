// Used only through the build alias, so nothing here looks imported: @pierre/diffs needs all four, and its own root loads WASM at import.
export {
  LiveTokenizer,
  codeToTokens,
  isSupportedLanguage,
  registerLanguages
} from '@pierre/highlights/core'

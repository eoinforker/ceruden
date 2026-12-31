export const CERUDEN_EDITOR_SAVE_DIRTY_FILES_EVENT = 'ceruden:editor-save-dirty-files'
export const CERUDEN_EDITOR_PREPARE_HOT_EXIT_EVENT = 'ceruden:editor-prepare-hot-exit'

export type EditorSaveDirtyFilesDetail = {
  claim: () => void
  resolve: () => void
  reject: (message: string) => void
}

export type EditorPrepareHotExitDetail = EditorSaveDirtyFilesDetail

import type { EditorKeybindingsFile } from '../../../shared/editor/editor-keybindings-types'

export type EditorKeybindingsApi = {
  read: () => Promise<EditorKeybindingsFile>
  onChanged: (callback: (file: EditorKeybindingsFile) => void) => () => void
}

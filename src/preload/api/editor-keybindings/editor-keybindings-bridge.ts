import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { PreloadApi } from '../../api-types'
import type { EditorKeybindingsFile } from '../../../shared/editor/editor-keybindings-types'

export const editorKeybindingsApi = {
  read: () => ipcRenderer.invoke('editorKeybindings:read'),
  onChanged: (callback) =>
    subscribeToIpc(
      'editorKeybindings:changed',
      (_event: Electron.IpcRendererEvent, file: EditorKeybindingsFile) => callback(file)
    )
} satisfies PreloadApi['editorKeybindings']

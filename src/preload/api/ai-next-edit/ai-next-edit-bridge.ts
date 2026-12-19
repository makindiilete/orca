import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'

export const aiNextEditApi = {
  predict: (request) => ipcRenderer.invoke('aiNextEdit:predict', request),
  cancel: (args) => ipcRenderer.invoke('aiNextEdit:cancel', args),
  status: () => ipcRenderer.invoke('aiNextEdit:status'),
  saveApiKey: (args) => ipcRenderer.invoke('aiNextEdit:saveApiKey', args),
  clearApiKey: () => ipcRenderer.invoke('aiNextEdit:clearApiKey'),
  warm: () => ipcRenderer.invoke('aiNextEdit:warm'),
  record: (event) => ipcRenderer.invoke('aiNextEdit:record', event)
} satisfies PreloadApi['aiNextEdit']

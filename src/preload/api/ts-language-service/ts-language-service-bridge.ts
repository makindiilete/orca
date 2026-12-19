import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { PreloadApi } from '../../api-types'
import type {
  TsServiceDiagnosticsEvent,
  TsServiceStatus
} from '../../../shared/editor/ts-language-service/ts-language-service-types'

export const tsLanguageServiceApi = {
  enable: (args) => ipcRenderer.invoke('tsLanguageService:enable', args),
  disable: (args) => ipcRenderer.invoke('tsLanguageService:disable', args),
  statuses: (args) => ipcRenderer.invoke('tsLanguageService:statuses', args),
  sync: (document) => ipcRenderer.invoke('tsLanguageService:sync', document),
  close: (args) => ipcRenderer.invoke('tsLanguageService:close', args),
  request: (args) => ipcRenderer.invoke('tsLanguageService:request', args),
  onStatusesChanged: (callback) =>
    subscribeToIpc(
      'tsLanguageService:statusesChanged',
      (_event: Electron.IpcRendererEvent, statuses: TsServiceStatus[]) => callback(statuses)
    ),
  onDiagnostics: (callback) =>
    subscribeToIpc(
      'tsLanguageService:diagnostics',
      (_event: Electron.IpcRendererEvent, payload: TsServiceDiagnosticsEvent) => callback(payload)
    )
} satisfies PreloadApi['tsLanguageService']

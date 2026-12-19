import type {
  TsServiceDiagnosticsEvent,
  TsServiceDocument,
  TsServiceRequestMethod,
  TsServiceStatus
} from '../../../shared/editor/ts-language-service/ts-language-service-types'

export type TsLanguageServiceApi = {
  enable: (args: { worktreeId: string; filePath?: string }) => Promise<TsServiceStatus>
  disable: (args: { worktreeId: string }) => Promise<void>
  statuses: (args: { withMemory?: boolean }) => Promise<TsServiceStatus[]>
  sync: (document: TsServiceDocument) => Promise<void>
  close: (args: { worktreeId: string; filePath: string }) => Promise<void>
  request: (args: {
    worktreeId: string
    filePath: string
    method: TsServiceRequestMethod
    params: unknown
  }) => Promise<unknown>
  onStatusesChanged: (callback: (statuses: TsServiceStatus[]) => void) => () => void
  onDiagnostics: (callback: (event: TsServiceDiagnosticsEvent) => void) => () => void
}

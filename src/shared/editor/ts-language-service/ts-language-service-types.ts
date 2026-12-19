/** Lifecycle of one project's TypeScript language server, as the switch shows it. */
export type TsServiceState = 'starting' | 'ready' | 'failed' | 'unavailable'

export type TsServiceUnavailableReason = 'no-typescript' | 'not-local'

export type TsServiceStatus = {
  worktreeId: string
  rootPath: string
  state: TsServiceState
  /** True while tsserver loads the project; answers before then are incomplete. */
  loading: boolean
  /** Process tree memory in bytes; absent until measured. */
  memoryBytes?: number
  unavailableReason?: TsServiceUnavailableReason
  detail?: string
}

export type TsServiceDiagnosticsEvent = {
  worktreeId: string
  filePath: string
  diagnostics: unknown[]
}

export type TsServiceDocument = {
  worktreeId: string
  filePath: string
  languageId: string
  version: number
  text: string
}

/** Requests the renderer may forward; the server's other methods stay unreachable. */
export const TS_SERVICE_REQUEST_METHODS = [
  'textDocument/hover',
  'textDocument/completion',
  'completionItem/resolve',
  'textDocument/codeAction',
  'codeAction/resolve',
  'textDocument/inlayHint',
  'textDocument/signatureHelp'
] as const

export type TsServiceRequestMethod = (typeof TS_SERVICE_REQUEST_METHODS)[number]

export function isTsServiceRequestMethod(method: unknown): method is TsServiceRequestMethod {
  return TS_SERVICE_REQUEST_METHODS.includes(method as TsServiceRequestMethod)
}

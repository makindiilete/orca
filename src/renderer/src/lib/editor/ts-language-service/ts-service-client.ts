import type * as Monaco from 'monaco-editor'
import type { TsServiceRequestMethod } from '../../../../../shared/editor/ts-language-service/ts-language-service-types'
import { getTsServiceDocument, type TsServiceDocumentHandle } from './ts-service-documents'
import { getTsServiceStatus } from './ts-service-status-store'

/** The server's handle for a model, only when its project's server is up. */
export function readyTsServiceDocument(
  model: Monaco.editor.ITextModel
): TsServiceDocumentHandle | null {
  const handle = getTsServiceDocument(model)
  return handle && getTsServiceStatus(handle.worktreeId)?.state === 'ready' ? handle : null
}

export type LspPosition = { line: number; character: number }
export type LspRange = { start: LspPosition; end: LspPosition }

export function toLspPosition(position: Monaco.IPosition): LspPosition {
  return { line: position.lineNumber - 1, character: position.column - 1 }
}

export function toLspRange(range: Monaco.IRange): LspRange {
  return {
    start: { line: range.startLineNumber - 1, character: range.startColumn - 1 },
    end: { line: range.endLineNumber - 1, character: range.endColumn - 1 }
  }
}

export function toMonacoRange(range: LspRange): Monaco.IRange {
  return {
    startLineNumber: range.start.line + 1,
    startColumn: range.start.character + 1,
    endLineNumber: range.end.line + 1,
    endColumn: range.end.character + 1
  }
}

/** Sends pending edits, then asks the server; null when it is off, busy or the call fails. */
export async function requestTsService<T>(
  handle: TsServiceDocumentHandle,
  method: TsServiceRequestMethod,
  params: Record<string, unknown>,
  token?: Monaco.CancellationToken
): Promise<T | null> {
  await handle.flush()
  if (token?.isCancellationRequested) {
    return null
  }
  try {
    // Main pins textDocument.uri to the authorized file path.
    const result = await window.api.tsLanguageService.request({
      worktreeId: handle.worktreeId,
      filePath: handle.filePath,
      method,
      params: method.startsWith('textDocument/') ? { textDocument: { uri: '' }, ...params } : params
    })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: shape follows the LSP spec for `method`; the server is the project's own typescript-language-server.
    return token?.isCancellationRequested ? null : ((result ?? null) as T | null)
  } catch {
    return null
  }
}

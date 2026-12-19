import type * as Monaco from 'monaco-editor'
import { fileUriToPath } from './ts-service-uri'
import { getTsServiceDocument } from './ts-service-documents'
import { toMonacoRange, type LspRange } from './ts-service-client'

export type LspTextEdit = { range: LspRange; newText: string }
export type LspWorkspaceEdit = {
  changes?: Record<string, LspTextEdit[]>
  documentChanges?: ({ textDocument?: { uri: string }; edits?: LspTextEdit[] } | { kind: string })[]
}

export function toMonacoTextEdits(edits: LspTextEdit[]): Monaco.languages.TextEdit[] {
  return edits.map((edit) => ({ range: toMonacoRange(edit.range), text: edit.newText }))
}

function openModelFor(
  monaco: typeof Monaco,
  worktreeId: string,
  filePath: string
): Monaco.editor.ITextModel | null {
  return (
    monaco.editor.getModels().find((model) => {
      const handle = getTsServiceDocument(model)
      return handle?.worktreeId === worktreeId && handle.filePath === filePath
    }) ?? null
  )
}

/** Edits for files open in the editor; null when it touches a file that is not open (or creates files). */
export function toMonacoWorkspaceEdit(
  monaco: typeof Monaco,
  worktreeId: string,
  edit: LspWorkspaceEdit
): Monaco.languages.WorkspaceEdit | null {
  const groups: [string, LspTextEdit[]][] = edit.documentChanges
    ? edit.documentChanges.map((change) =>
        'textDocument' in change && change.textDocument && change.edits
          ? [change.textDocument.uri, change.edits]
          : ['', []]
      )
    : Object.entries(edit.changes ?? {})
  const edits: Monaco.languages.IWorkspaceTextEdit[] = []
  for (const [uri, textEdits] of groups) {
    const filePath = uri ? fileUriToPath(uri) : null
    const model = filePath ? openModelFor(monaco, worktreeId, filePath) : null
    if (!model) {
      return null
    }
    for (const textEdit of toMonacoTextEdits(textEdits)) {
      edits.push({ resource: model.uri, versionId: undefined, textEdit })
    }
  }
  return { edits }
}

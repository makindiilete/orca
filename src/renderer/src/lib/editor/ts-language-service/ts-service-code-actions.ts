import type * as Monaco from 'monaco-editor'
import { readyTsServiceDocument, requestTsService, toLspRange } from './ts-service-client'
import type { TsServiceDocumentHandle } from './ts-service-documents'
import { TS_SERVICE_MARKER_SOURCE } from './ts-service-diagnostics'
import { toMonacoWorkspaceEdit, type LspWorkspaceEdit } from './ts-service-workspace-edit'

type LspCodeAction = {
  title: string
  kind?: string
  isPreferred?: boolean
  edit?: LspWorkspaceEdit
  data?: unknown
  command?: unknown
}
type ServerAction = Monaco.languages.CodeAction & {
  lsp?: LspCodeAction
  handle?: TsServiceDocumentHandle
}

const LSP_SEVERITY: Record<number, number> = { 8: 1, 4: 2, 2: 3, 1: 4 }

/** Quick fixes such as "Add import from …" (lightbulb and Cmd+.). */
export function registerTsServiceCodeActions(
  monaco: typeof Monaco,
  languages: string[]
): Monaco.IDisposable {
  const convert = (action: LspCodeAction, handle: TsServiceDocumentHandle): ServerAction | null => {
    const edit = action.edit
      ? toMonacoWorkspaceEdit(monaco, handle.worktreeId, action.edit)
      : undefined
    if (edit === null || (!edit && action.data === undefined)) {
      return null
    }
    return {
      title: action.title,
      kind: action.kind,
      isPreferred: action.isPreferred,
      edit,
      lsp: action,
      handle
    }
  }
  return monaco.languages.registerCodeActionProvider(
    languages,
    {
      async provideCodeActions(model, range, context, token) {
        const handle = readyTsServiceDocument(model)
        if (!handle) {
          return undefined
        }
        const diagnostics = context.markers
          .filter((marker) => marker.source === TS_SERVICE_MARKER_SOURCE)
          .map((marker) => ({
            range: toLspRange(marker),
            message: marker.message,
            severity: LSP_SEVERITY[marker.severity] ?? 1,
            code: Number(typeof marker.code === 'object' ? marker.code.value : marker.code),
            source: 'typescript'
          }))
        const actions = await requestTsService<LspCodeAction[]>(
          handle,
          'textDocument/codeAction',
          {
            range: toLspRange(range),
            context: {
              diagnostics,
              only: context.only ? [context.only] : undefined,
              triggerKind: 1
            }
          },
          token
        )
        const converted = (actions ?? [])
          .filter((action) => typeof action.title === 'string' && !('arguments' in action))
          .map((action) => convert(action, handle))
          .filter((action): action is ServerAction => action !== null)
        return { actions: converted, dispose: () => {} }
      },
      async resolveCodeAction(action: ServerAction, token) {
        const { handle, lsp } = action
        if (action.edit || !lsp || !handle) {
          return action
        }
        const resolved = await requestTsService<LspCodeAction>(
          handle,
          'codeAction/resolve',
          { ...lsp },
          token
        )
        return (resolved && convert(resolved, handle)) ?? action
      }
    },
    { providedCodeActionKinds: ['quickfix', 'refactor', 'source'] }
  )
}

import type * as Monaco from 'monaco-editor'
import {
  readyTsServiceDocument,
  requestTsService,
  toLspPosition,
  toMonacoRange
} from './ts-service-client'
import type { LspRange } from './ts-service-client'
import type { TsServiceDocumentHandle } from './ts-service-documents'
import { toMonacoTextEdits, type LspTextEdit } from './ts-service-workspace-edit'

type LspCompletionItem = {
  label: string
  kind?: number
  detail?: string
  documentation?: string | { kind: string; value: string }
  sortText?: string
  filterText?: string
  insertText?: string
  insertTextFormat?: number
  textEdit?: LspTextEdit | { newText: string; insert: LspRange; replace: LspRange }
  additionalTextEdits?: LspTextEdit[]
  commitCharacters?: string[]
  preselect?: boolean
  labelDetails?: { detail?: string; description?: string }
  data?: unknown
}
type LspCompletionList = { isIncomplete?: boolean; items: LspCompletionItem[] }
type ServerItem = Monaco.languages.CompletionItem & {
  lsp?: LspCompletionItem
  handle?: TsServiceDocumentHandle
}

function documentation(
  doc: LspCompletionItem['documentation']
): Monaco.IMarkdownString | undefined {
  if (!doc) {
    return undefined
  }
  return { value: typeof doc === 'string' ? doc : doc.value }
}

/** Project-aware completions (members of imported types, auto-imports) from the project's server. */
export function registerTsServiceCompletions(
  monaco: typeof Monaco,
  languages: string[]
): Monaco.IDisposable {
  const kinds = monaco.languages.CompletionItemKind
  // LSP CompletionItemKind 1..25, in order.
  const lspKinds = [
    kinds.Text,
    kinds.Method,
    kinds.Function,
    kinds.Constructor,
    kinds.Field,
    kinds.Variable,
    kinds.Class,
    kinds.Interface,
    kinds.Module,
    kinds.Property,
    kinds.Unit,
    kinds.Value,
    kinds.Enum,
    kinds.Keyword,
    kinds.Snippet,
    kinds.Color,
    kinds.File,
    kinds.Reference,
    kinds.Folder,
    kinds.EnumMember,
    kinds.Constant,
    kinds.Struct,
    kinds.Event,
    kinds.Operator,
    kinds.TypeParameter
  ]
  const toItem = (
    item: LspCompletionItem,
    fallback: Monaco.IRange,
    handle: TsServiceDocumentHandle
  ): ServerItem => {
    const edit = item.textEdit
    const range =
      edit && 'range' in edit
        ? toMonacoRange(edit.range)
        : edit
          ? { insert: toMonacoRange(edit.insert), replace: toMonacoRange(edit.replace) }
          : fallback
    return {
      label: item.labelDetails
        ? {
            label: item.label,
            detail: item.labelDetails.detail,
            description: item.labelDetails.description
          }
        : item.label,
      kind: lspKinds[(item.kind ?? 1) - 1] ?? kinds.Text,
      detail: item.detail,
      documentation: documentation(item.documentation),
      sortText: item.sortText,
      filterText: item.filterText,
      preselect: item.preselect,
      insertText: edit?.newText ?? item.insertText ?? item.label,
      insertTextRules:
        item.insertTextFormat === 2
          ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
          : undefined,
      range,
      additionalTextEdits: item.additionalTextEdits && toMonacoTextEdits(item.additionalTextEdits),
      commitCharacters: item.commitCharacters,
      lsp: item,
      handle
    }
  }
  return monaco.languages.registerCompletionItemProvider(languages, {
    triggerCharacters: ['.', '"', "'", '`', '/', '@', '<', '#'],
    async provideCompletionItems(model, position, context, token) {
      const handle = readyTsServiceDocument(model)
      if (!handle) {
        return undefined
      }
      const result = await requestTsService<LspCompletionList | LspCompletionItem[]>(
        handle,
        'textDocument/completion',
        {
          position: toLspPosition(position),
          context: {
            triggerKind: context.triggerKind + 1,
            triggerCharacter: context.triggerCharacter
          }
        },
        token
      )
      if (!result) {
        return undefined
      }
      const word = model.getWordUntilPosition(position)
      const fallback = {
        startLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endLineNumber: position.lineNumber,
        endColumn: word.endColumn
      }
      const items = Array.isArray(result) ? result : result.items
      return {
        incomplete: !Array.isArray(result) && result.isIncomplete === true,
        suggestions: items.map((item) => toItem(item, fallback, handle))
      }
    },
    async resolveCompletionItem(item: ServerItem, token) {
      const { lsp, handle } = item
      if (!lsp || !handle || lsp.data === undefined) {
        return item
      }
      const resolved = await requestTsService<LspCompletionItem>(
        handle,
        'completionItem/resolve',
        { ...lsp },
        token
      )
      if (!resolved) {
        return item
      }
      return {
        ...item,
        detail: resolved.detail ?? item.detail,
        documentation: documentation(resolved.documentation) ?? item.documentation,
        additionalTextEdits: resolved.additionalTextEdits
          ? toMonacoTextEdits(resolved.additionalTextEdits)
          : item.additionalTextEdits
      }
    }
  })
}

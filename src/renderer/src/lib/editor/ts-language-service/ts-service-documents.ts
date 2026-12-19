import type * as Monaco from 'monaco-editor'
import { useAppStore } from '@/store/index'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'

const SYNC_DEBOUNCE_MS = 250

const LANGUAGE_IDS: Record<string, string> = {
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescriptreact',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascriptreact'
}

export function tsServiceLanguageId(filePath: string): string | null {
  const extension = filePath.slice(filePath.lastIndexOf('.') + 1).toLowerCase()
  return LANGUAGE_IDS[extension] ?? null
}

export type TsServiceDocumentHandle = {
  model: Monaco.editor.ITextModel
  worktreeId: string
  filePath: string
  languageId: string
  /** Sends pending edits now, so a request sees the text the user sees. */
  flush: () => Promise<void>
  /** Sends the whole text even if unchanged, for a server that has just started. */
  resend: () => Promise<void>
}

const documents = new Map<Monaco.editor.ITextModel, TsServiceDocumentHandle>()
let watchingSettings = false

// Why: the settings broadcast from main can land after enable() resolves, so resend on the change itself.
function watchEnabledWorktrees(): void {
  if (watchingSettings) {
    return
  }
  watchingSettings = true
  let before = useAppStore.getState().settings?.typescriptLanguageServiceWorktreeIds
  subscribeAppStoreKeys(['settings'], () => {
    const next = useAppStore.getState().settings?.typescriptLanguageServiceWorktreeIds
    if (next === before) {
      return
    }
    const previous = before
    before = next
    for (const worktreeId of next ?? []) {
      if (!previous?.includes(worktreeId)) {
        resyncTsServiceWorktree(worktreeId)
      }
    }
  })
}

/** Only switched-on, local projects send text to main; everything else stays on tree-sitter. */
export function isTsServiceWorktreeEnabled(worktreeId: string): boolean {
  const state = useAppStore.getState()
  const enabled = state.settings?.typescriptLanguageServiceWorktreeIds ?? []
  return (
    enabled.includes(worktreeId) &&
    runtimeEnvironmentIdOrLocalUnlessTwin(state, worktreeId) === null
  )
}

export function getTsServiceDocument(
  model: Monaco.editor.ITextModel
): TsServiceDocumentHandle | null {
  const handle = documents.get(model)
  return handle && isTsServiceWorktreeEnabled(handle.worktreeId) ? handle : null
}

/** Mirrors one open editor model to the project's language server; returns the detach. */
export function attachTsServiceDocument(
  model: Monaco.editor.ITextModel,
  worktreeId: string,
  filePath: string
): () => void {
  const languageId = tsServiceLanguageId(filePath)
  if (!languageId || documents.has(model)) {
    return () => {}
  }
  let timer: ReturnType<typeof setTimeout> | null = null
  let sentVersion = -1
  let opened = false
  const send = async (): Promise<void> => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    const version = model.getVersionId()
    if (model.isDisposed() || version === sentVersion || !isTsServiceWorktreeEnabled(worktreeId)) {
      return
    }
    sentVersion = version
    opened = true
    await window.api.tsLanguageService
      .sync({ worktreeId, filePath, languageId, version, text: model.getValue() })
      .catch(() => {
        sentVersion = -1
      })
  }
  const handle: TsServiceDocumentHandle = {
    model,
    worktreeId,
    filePath,
    languageId,
    flush: send,
    resend: () => {
      sentVersion = -1
      return send()
    }
  }
  documents.set(model, handle)
  watchEnabledWorktrees()
  void send()
  const changeSub = model.onDidChangeContent(() => {
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => void send(), SYNC_DEBOUNCE_MS)
  })
  return () => {
    changeSub.dispose()
    if (timer) {
      clearTimeout(timer)
    }
    if (documents.get(model) === handle) {
      documents.delete(model)
    }
    if (opened) {
      void window.api.tsLanguageService.close({ worktreeId, filePath }).catch(() => {})
    }
  }
}

/** Re-sends every open file of a project, for when its server was just switched on. */
export function resyncTsServiceWorktree(worktreeId: string): void {
  for (const handle of documents.values()) {
    if (handle.worktreeId === worktreeId) {
      void handle.resend()
    }
  }
}

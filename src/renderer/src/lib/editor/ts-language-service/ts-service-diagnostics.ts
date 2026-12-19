import type * as Monaco from 'monaco-editor'
import type { TsServiceDiagnosticsEvent } from '../../../../../shared/editor/ts-language-service/ts-language-service-types'
import { getTsServiceDocument } from './ts-service-documents'
import { getTsServiceStatus, onTsServiceStatusesChanged } from './ts-service-status-store'
import { toMonacoRange, type LspRange } from './ts-service-client'

export const TS_SERVICE_MARKER_OWNER = 'ts-language-service'
/** Quick fixes read our markers back by this source. */
export const TS_SERVICE_MARKER_SOURCE = 'typescript'

type LspDiagnostic = {
  range: LspRange
  severity?: number
  code?: string | number
  source?: string
  message: string
  tags?: number[]
}

function isLspDiagnostic(value: unknown): value is LspDiagnostic {
  return (
    typeof value === 'object' &&
    value !== null &&
    'range' in value &&
    'message' in value &&
    typeof value.message === 'string'
  )
}

function toSeverity(monaco: typeof Monaco, severity: number | undefined): Monaco.MarkerSeverity {
  switch (severity) {
    case 2:
      return monaco.MarkerSeverity.Warning
    case 3:
      return monaco.MarkerSeverity.Info
    case 4:
      return monaco.MarkerSeverity.Hint
    case undefined:
    default:
      return monaco.MarkerSeverity.Error
  }
}

function toMarker(monaco: typeof Monaco, diagnostic: LspDiagnostic): Monaco.editor.IMarkerData {
  return {
    ...toMonacoRange(diagnostic.range),
    severity: toSeverity(monaco, diagnostic.severity),
    message: diagnostic.message,
    source: TS_SERVICE_MARKER_SOURCE,
    code: diagnostic.code === undefined ? undefined : String(diagnostic.code),
    tags: diagnostic.tags?.flatMap((tag) =>
      tag === 1 ? [monaco.MarkerTag.Unnecessary] : tag === 2 ? [monaco.MarkerTag.Deprecated] : []
    )
  }
}

function modelsFor(monaco: typeof Monaco, worktreeId: string, filePath?: string) {
  return monaco.editor.getModels().filter((model) => {
    const handle = getTsServiceDocument(model)
    return (
      handle?.worktreeId === worktreeId && (filePath === undefined || handle.filePath === filePath)
    )
  })
}

/** Squiggles from the project server; cleared when its server stops or is switched off. */
export function registerTsServiceDiagnostics(monaco: typeof Monaco): Monaco.IDisposable {
  if (!window.api?.tsLanguageService) {
    return { dispose: () => {} }
  }
  const marked = new Set<Monaco.editor.ITextModel>()
  const offDiagnostics = window.api.tsLanguageService.onDiagnostics(
    (event: TsServiceDiagnosticsEvent) => {
      for (const model of modelsFor(monaco, event.worktreeId, event.filePath)) {
        const markers = event.diagnostics.filter(isLspDiagnostic).map((d) => toMarker(monaco, d))
        monaco.editor.setModelMarkers(model, TS_SERVICE_MARKER_OWNER, markers)
        marked.add(model)
      }
    }
  )
  const offStatuses = onTsServiceStatusesChanged(() => {
    for (const model of marked) {
      const handle = getTsServiceDocument(model)
      const state = handle ? getTsServiceStatus(handle.worktreeId)?.state : undefined
      const running = state === 'ready' || state === 'starting'
      if (model.isDisposed() || !running) {
        if (!model.isDisposed()) {
          monaco.editor.setModelMarkers(model, TS_SERVICE_MARKER_OWNER, [])
        }
        marked.delete(model)
      }
    }
  })
  return {
    dispose: () => {
      offDiagnostics()
      offStatuses()
    }
  }
}

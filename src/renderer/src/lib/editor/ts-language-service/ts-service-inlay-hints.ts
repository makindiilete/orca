import type * as Monaco from 'monaco-editor'
import { readyTsServiceDocument, requestTsService, toLspRange } from './ts-service-client'
import type { LspPosition } from './ts-service-client'
import { onTsServiceStatusesChanged, readyTsServiceWorktreeIds } from './ts-service-status-store'

type LspInlayHint = {
  position: LspPosition
  label: string | { value: string }[]
  kind?: number
  paddingLeft?: boolean
  paddingRight?: boolean
}

function createProvider(monaco: typeof Monaco): Monaco.languages.InlayHintsProvider {
  return {
    async provideInlayHints(model, range, token) {
      const handle = readyTsServiceDocument(model)
      if (!handle) {
        return { hints: [], dispose: () => {} }
      }
      const hints = await requestTsService<LspInlayHint[]>(
        handle,
        'textDocument/inlayHint',
        { range: toLspRange(range) },
        token
      )
      return {
        hints: (hints ?? []).map((hint) => {
          const label =
            typeof hint.label === 'string'
              ? hint.label
              : hint.label.map((part) => part.value).join('')
          return {
            position: { lineNumber: hint.position.line + 1, column: hint.position.character + 1 },
            label,
            kind:
              hint.kind === 2
                ? monaco.languages.InlayHintKind.Parameter
                : monaco.languages.InlayHintKind.Type,
            // `users: T`, as in VS Code, not `users : T`.
            paddingLeft: hint.paddingLeft && !label.startsWith(':'),
            paddingRight: hint.paddingRight
          }
        }),
        dispose: () => {}
      }
    }
  }
}

/** Gray inferred types and parameter names, e.g. `users: { id: number; … }[]`. */
export function registerTsServiceInlayHints(
  monaco: typeof Monaco,
  languages: string[]
): Monaco.IDisposable {
  const register = () =>
    monaco.languages.registerInlayHintsProvider(languages, createProvider(monaco))
  let provider = register()
  let readyKey = readyTsServiceWorktreeIds().join('\n')
  // Why: Monaco 0.55 drops onDidChangeInlayHints listeners after one refresh; re-registering
  // makes every editor ask again when a server comes up or goes away.
  const offStatuses = onTsServiceStatusesChanged(() => {
    const next = readyTsServiceWorktreeIds().join('\n')
    if (next !== readyKey) {
      readyKey = next
      provider.dispose()
      provider = register()
    }
  })
  return {
    dispose: () => {
      offStatuses()
      provider.dispose()
    }
  }
}

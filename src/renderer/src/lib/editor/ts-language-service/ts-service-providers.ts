import type * as Monaco from 'monaco-editor'
import { registerTsServiceCodeActions } from './ts-service-code-actions'
import { registerTsServiceCompletions } from './ts-service-completions'
import { registerTsServiceDiagnostics } from './ts-service-diagnostics'
import { registerTsServiceInlayHints } from './ts-service-inlay-hints'
import { registerWorkerCompletionsSwitch } from './ts-service-worker-completions'

const LANGUAGES = ['typescript', 'javascript', 'typescriptreact', 'javascriptreact']

/** Monaco features backed by the project's TypeScript server; each is a no-op while it is off. */
export function registerTsServiceProviders(monaco: typeof Monaco): Monaco.IDisposable[] {
  return [
    registerTsServiceDiagnostics(monaco),
    registerTsServiceCodeActions(monaco, LANGUAGES),
    registerTsServiceCompletions(monaco, LANGUAGES),
    registerTsServiceInlayHints(monaco, LANGUAGES),
    registerWorkerCompletionsSwitch(monaco)
  ]
}

import type * as Monaco from 'monaco-editor'
import { registerTsServiceDiagnostics } from './ts-service-diagnostics'

/** Monaco features backed by the project's TypeScript server; each is a no-op while it is off. */
export function registerTsServiceProviders(monaco: typeof Monaco): Monaco.IDisposable[] {
  return [registerTsServiceDiagnostics(monaco)]
}

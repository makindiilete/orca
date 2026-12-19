import { pathToFileURL } from 'node:url'
import { spawnProcess } from '@orca/process-host'
import { forceTerminateProcessTree } from '@orca/process-host/process-tree-termination'
import {
  CancellationTokenSource,
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter
} from 'vscode-jsonrpc/node'
import type { TsServiceRequestMethod } from '../../shared/editor/ts-language-service/ts-language-service-types'
import {
  INITIAL_TS_SESSION_PHASE,
  nextTsSessionPhase,
  type TsSessionEvent,
  type TsSessionPhase
} from './ts-language-service-state'

const STDERR_TAIL_CHARS = 4000
const REQUEST_TIMEOUT_MS = 15_000
const SHUTDOWN_GRACE_MS = 3000

export type TsLanguageServerSessionOptions = {
  rootPath: string
  tsserverPath: string
  serverCliPath: string
  onPhase: (phase: TsSessionPhase) => void
  onDiagnostics: (uri: string, diagnostics: unknown[]) => void
}

export type TsLanguageServerSession = {
  readonly pid: number | undefined
  phase: () => TsSessionPhase
  openOrUpdate: (uri: string, languageId: string, version: number, text: string) => Promise<void>
  close: (uri: string) => Promise<void>
  request: (method: TsServiceRequestMethod, params: unknown) => Promise<unknown>
  stop: () => Promise<void>
  exited: Promise<void>
}

// Inferred-type hints match what VS Code shows with its TypeScript inlay hints turned on.
const SERVER_PREFERENCES = {
  includeCompletionsForModuleExports: true,
  includeCompletionsWithInsertText: true,
  includeInlayVariableTypeHints: true,
  includeInlayVariableTypeHintsWhenTypeMatchesName: false,
  includeInlayFunctionLikeReturnTypeHints: true,
  includeInlayPropertyDeclarationTypeHints: true,
  includeInlayParameterNameHints: 'literals',
  includeInlayEnumMemberValueHints: true
}

export function startTsLanguageServerSession(
  options: TsLanguageServerSessionOptions
): TsLanguageServerSession {
  const child = spawnProcess({
    program: process.execPath,
    args: [options.serverCliPath, '--stdio'],
    cwd: options.rootPath,
    // Electron's own Node runs the server and the tsserver it forks; no system Node is required.
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    detached: process.platform !== 'win32'
  })
  let phase = INITIAL_TS_SESSION_PHASE
  let stderrTail = ''
  const dispatch = (event: TsSessionEvent): void => {
    const next = nextTsSessionPhase(phase, event)
    if (next !== phase) {
      phase = next
      options.onPhase(phase)
    }
  }
  const exited = new Promise<void>((resolve) => child.once('close', () => resolve()))
  for (const stream of [child.stdin, child.stdout, child.stderr]) {
    stream.on('error', () => {})
  }
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (text: string) => {
    stderrTail = (stderrTail + text).slice(-STDERR_TAIL_CHARS)
  })
  child.once('error', (error) => dispatch({ type: 'start-failed', detail: error.message }))
  child.once('close', (code) => {
    dispatch({
      type: 'exited',
      detail: stderrTail.trim() || `The TypeScript language server exited with code ${code}.`
    })
    connection.dispose()
  })

  const connection = createMessageConnection(
    new StreamMessageReader(child.stdout),
    new StreamMessageWriter(child.stdin)
  )
  connection.onNotification('textDocument/publishDiagnostics', (params) => {
    const { uri, diagnostics } = params as { uri: string; diagnostics: unknown[] }
    options.onDiagnostics(uri, Array.isArray(diagnostics) ? diagnostics : [])
  })
  connection.onNotification('$/progress', (params) => {
    const kind = (params as { value?: { kind?: string } }).value?.kind
    if (kind === 'begin') {
      dispatch({ type: 'progress-begin' })
    } else if (kind === 'end') {
      dispatch({ type: 'progress-end' })
    }
  })
  connection.onRequest('workspace/configuration', (params) =>
    ((params as { items?: unknown[] }).items ?? []).map(() => null)
  )
  connection.onRequest('workspace/applyEdit', () => ({ applied: false }))
  // Progress tokens, capability registrations and anything else need only an empty success.
  connection.onRequest(() => null)
  connection.onError(() => {})
  connection.listen()

  const initialized = connection
    .sendRequest('initialize', {
      processId: process.pid,
      rootUri: pathToFileURL(options.rootPath).href,
      workspaceFolders: [{ uri: pathToFileURL(options.rootPath).href, name: 'project' }],
      capabilities: {
        window: { workDoneProgress: true },
        workspace: { configuration: true },
        textDocument: {
          synchronization: { didSave: false, dynamicRegistration: false },
          hover: { contentFormat: ['markdown', 'plaintext'] },
          completion: {
            completionItem: {
              snippetSupport: true,
              insertReplaceSupport: false,
              labelDetailsSupport: true,
              resolveSupport: { properties: ['detail', 'documentation', 'additionalTextEdits'] }
            }
          },
          signatureHelp: { signatureInformation: { documentationFormat: ['markdown'] } },
          codeAction: {
            codeActionLiteralSupport: {
              codeActionKind: { valueSet: ['quickfix', 'refactor', 'source'] }
            },
            resolveSupport: { properties: ['edit'] }
          },
          inlayHint: {},
          publishDiagnostics: { relatedInformation: false }
        }
      },
      initializationOptions: {
        // Never answer from the syntax-only server: its hovers are partial while the project loads.
        tsserver: { path: options.tsserverPath, useSyntaxServer: 'never' },
        preferences: SERVER_PREFERENCES
      }
    })
    .then(async () => {
      await connection.sendNotification('initialized', {})
      dispatch({ type: 'initialized' })
    })
  initialized.catch((error: unknown) =>
    dispatch({
      type: 'start-failed',
      detail: error instanceof Error ? error.message : String(error)
    })
  )

  const openDocuments = new Set<string>()
  const live = (): boolean => !phase.stopping && phase.state !== 'failed'

  return {
    pid: child.pid,
    phase: () => phase,
    exited,
    async openOrUpdate(uri, languageId, version, text) {
      await initialized
      if (!live()) {
        return
      }
      if (openDocuments.has(uri)) {
        await connection.sendNotification('textDocument/didChange', {
          textDocument: { uri, version },
          contentChanges: [{ text }]
        })
        return
      }
      openDocuments.add(uri)
      await connection.sendNotification('textDocument/didOpen', {
        textDocument: { uri, languageId, version, text }
      })
    },
    async close(uri) {
      await initialized
      if (!live() || !openDocuments.delete(uri)) {
        return
      }
      await connection.sendNotification('textDocument/didClose', { textDocument: { uri } })
    },
    async request(method, params) {
      await initialized
      if (!live()) {
        return null
      }
      const cancel = new CancellationTokenSource()
      const timer = setTimeout(() => cancel.cancel(), REQUEST_TIMEOUT_MS)
      try {
        return await connection.sendRequest(method, params, cancel.token)
      } finally {
        clearTimeout(timer)
        cancel.dispose()
      }
    },
    async stop() {
      if (phase.stopping) {
        return exited
      }
      const wasLive = live()
      dispatch({ type: 'stop' })
      const forceKill = setTimeout(() => void forceTerminateProcessTree(child), SHUTDOWN_GRACE_MS)
      forceKill.unref()
      if (wasLive) {
        try {
          await Promise.race([
            connection.sendRequest('shutdown').then(() => connection.sendNotification('exit')),
            exited
          ])
        } catch {
          void forceTerminateProcessTree(child)
        }
      } else {
        void forceTerminateProcessTree(child)
      }
      await exited
      clearTimeout(forceKill)
      // tsserver children can outlive a graceful exit; the POSIX group kill still reaches them.
      if (process.platform !== 'win32') {
        await forceTerminateProcessTree(child)
      }
    }
  }
}

import { access } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isPathInsideOrEqual } from '../../shared/file-access/cross-platform-path'
import type {
  TsServiceDiagnosticsEvent,
  TsServiceDocument,
  TsServiceRequestMethod,
  TsServiceStatus
} from '../../shared/editor/ts-language-service/ts-language-service-types'
import {
  startTsLanguageServerSession,
  type TsLanguageServerSession
} from './ts-language-server-session'
import { trackRunningTsLanguageServer } from './running-ts-language-servers'
import { measureProcessTreesMemory } from './ts-language-service-memory'

const TSSERVER_RELATIVE_PATH = join('node_modules', 'typescript', 'lib', 'tsserver.js')

type ManagedProject = {
  worktreeId: string
  rootPath: string
  session: TsLanguageServerSession | null
  unavailableReason?: TsServiceStatus['unavailableReason']
  untrack: () => void
}

export type TsLanguageServiceManagerOptions = {
  serverCliPath: string
  onStatusesChanged: (statuses: TsServiceStatus[]) => void
  onDiagnostics: (event: TsServiceDiagnosticsEvent) => void
  measureMemory?: (pids: readonly number[]) => Promise<Map<number, number>>
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false
  )
}

/** Nearest folder from the file up to the workspace with a tsconfig/jsconfig, else package.json, else the workspace. */
export async function findTsProjectRoot(workspaceRoot: string, filePath: string): Promise<string> {
  if (!isPathInsideOrEqual(workspaceRoot, filePath)) {
    return workspaceRoot
  }
  let packageRoot: string | null = null
  for (let dir = dirname(filePath); isPathInsideOrEqual(workspaceRoot, dir); dir = dirname(dir)) {
    if ((await exists(join(dir, 'tsconfig.json'))) || (await exists(join(dir, 'jsconfig.json')))) {
      return dir
    }
    if (!packageRoot && (await exists(join(dir, 'package.json')))) {
      packageRoot = dir
    }
    if (dirname(dir) === dir) {
      break
    }
  }
  return packageRoot ?? workspaceRoot
}

/** The project's own TypeScript, searched from the worktree up; Orca's bundled TypeScript 7 has no tsserver. */
export async function findProjectTsserver(rootPath: string): Promise<string | null> {
  let dir = rootPath
  for (;;) {
    const candidate = join(dir, TSSERVER_RELATIVE_PATH)
    try {
      await access(candidate)
      return candidate
    } catch {
      const parent = dirname(dir)
      if (parent === dir) {
        return null
      }
      dir = parent
    }
  }
}

export function createTsLanguageServiceManager(options: TsLanguageServiceManagerOptions) {
  const projects = new Map<string, ManagedProject>()
  const measure = options.measureMemory ?? measureProcessTreesMemory

  const statusOf = (project: ManagedProject, memory?: Map<number, number>): TsServiceStatus => {
    const base = { worktreeId: project.worktreeId, rootPath: project.rootPath }
    if (!project.session) {
      return {
        ...base,
        state: 'unavailable',
        loading: false,
        unavailableReason: project.unavailableReason
      }
    }
    const phase = project.session.phase()
    const pid = project.session.pid
    const memoryBytes = pid === undefined ? undefined : memory?.get(pid)
    return {
      ...base,
      state: phase.state,
      loading: phase.loading,
      ...(phase.detail ? { detail: phase.detail } : {}),
      ...(memoryBytes === undefined ? {} : { memoryBytes })
    }
  }
  const statuses = (memory?: Map<number, number>): TsServiceStatus[] =>
    [...projects.values()].map((project) => statusOf(project, memory))
  const announce = (): void => options.onStatusesChanged(statuses())

  const stopProject = async (project: ManagedProject): Promise<void> => {
    if (projects.get(project.worktreeId) === project) {
      projects.delete(project.worktreeId)
    }
    project.untrack()
    await project.session?.stop()
  }

  const sessionFor = (worktreeId: string, filePath: string): TsLanguageServerSession | null => {
    const project = projects.get(worktreeId)
    if (!project?.session || !isPathInsideOrEqual(project.rootPath, filePath)) {
      return null
    }
    return project.session
  }

  return {
    async enable(worktreeId: string, rootPath: string): Promise<TsServiceStatus> {
      const existing = projects.get(worktreeId)
      // An unavailable project is checked again: TypeScript may have been installed since.
      if (existing?.session && existing.session.phase().state !== 'failed') {
        return statusOf(existing)
      }
      if (existing) {
        await stopProject(existing)
      }
      const tsserverPath = await findProjectTsserver(rootPath)
      const project: ManagedProject = { worktreeId, rootPath, session: null, untrack: () => {} }
      if (!tsserverPath) {
        project.unavailableReason = 'no-typescript'
        projects.set(worktreeId, project)
        announce()
        return statusOf(project)
      }
      project.session = startTsLanguageServerSession({
        rootPath,
        tsserverPath,
        serverCliPath: options.serverCliPath,
        onPhase: () => {
          if (projects.get(worktreeId) === project) {
            announce()
          }
        },
        onDiagnostics: (uri, diagnostics) => {
          if (projects.get(worktreeId) === project && uri.startsWith('file:')) {
            options.onDiagnostics({ worktreeId, filePath: fileURLToPath(uri), diagnostics })
          }
        }
      })
      project.untrack = trackRunningTsLanguageServer({
        rootPath,
        stop: () => stopProject(project).then(announce)
      })
      projects.set(worktreeId, project)
      announce()
      return statusOf(project)
    },

    async disable(worktreeId: string): Promise<void> {
      const project = projects.get(worktreeId)
      if (!project) {
        return
      }
      const stopped = stopProject(project)
      announce()
      await stopped
    },

    async statuses(withMemory: boolean): Promise<TsServiceStatus[]> {
      if (!withMemory) {
        return statuses()
      }
      const pids = [...projects.values()].flatMap((project) =>
        project.session?.pid === undefined ? [] : [project.session.pid]
      )
      return statuses(await measure(pids).catch(() => new Map<number, number>()))
    },

    async openOrUpdate(document: TsServiceDocument): Promise<void> {
      const session = sessionFor(document.worktreeId, document.filePath)
      await session?.openOrUpdate(
        pathToFileURL(document.filePath).href,
        document.languageId,
        document.version,
        document.text
      )
    },

    async close(worktreeId: string, filePath: string): Promise<void> {
      await sessionFor(worktreeId, filePath)?.close(pathToFileURL(filePath).href)
    },

    async request(
      worktreeId: string,
      filePath: string,
      method: TsServiceRequestMethod,
      params: unknown
    ): Promise<unknown> {
      const session = sessionFor(worktreeId, filePath)
      if (!session) {
        return null
      }
      // The renderer never names a document: main pins every request to the authorized file.
      const pinned = {
        ...(params && typeof params === 'object' ? params : {}),
        textDocument: { uri: pathToFileURL(filePath).href }
      }
      return session.request(method, method.startsWith('textDocument/') ? pinned : params)
    },

    async stopAll(): Promise<void> {
      await Promise.all([...projects.values()].map(stopProject))
    }
  }
}

export type TsLanguageServiceManager = ReturnType<typeof createTsLanguageServiceManager>

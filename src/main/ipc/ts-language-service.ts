import { BrowserWindow, ipcMain } from 'electron'
import serverCliPath from 'typescript-language-server/lib/cli.mjs?asset&asarUnpack'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import type { Store } from '../persistence/loading-store/store'
import { resolveDesktopAuthorizedPath } from './filesystem/access/local-file-access-resolution'
import { hasRemoteFilesystemOwner } from './filesystem/access/remote-filesystem-owner'
import {
  createTsLanguageServiceManager,
  findTsProjectRoot,
  type TsLanguageServiceManager
} from '../lsp/ts-language-service-manager'
import { splitWorktreeIdForFilesystem } from '../../shared/worktree/id'
import {
  isTsServiceRequestMethod,
  type TsServiceDocument,
  type TsServiceStatus
} from '../../shared/editor/ts-language-service/ts-language-service-types'

let manager: TsLanguageServiceManager | null = null

function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send(channel, payload)
    }
  }
}

function getManager(): TsLanguageServiceManager {
  manager ??= createTsLanguageServiceManager({
    serverCliPath,
    onStatusesChanged: (statuses) => broadcast('tsLanguageService:statusesChanged', statuses),
    onDiagnostics: (event) => broadcast('tsLanguageService:diagnostics', event)
  })
  return manager
}

function persistedWorktreeIds(store: Store): string[] {
  return store.getSettings().typescriptLanguageServiceWorktreeIds ?? []
}

function persist(store: Store, worktreeId: string, enabled: boolean): void {
  const ids = persistedWorktreeIds(store).filter((id) => id !== worktreeId)
  store.updateSettings(
    { typescriptLanguageServiceWorktreeIds: enabled ? [...ids, worktreeId] : ids },
    { notifyListeners: true }
  )
}

type ProjectRoot = { rootPath: string } | { unavailable: TsServiceStatus }

/** Local projects only: SSH and runtime-owned worktrees have no local node_modules to run. */
async function resolveProjectRoot(store: Store, worktreeId: string): Promise<ProjectRoot> {
  const parsed = splitWorktreeIdForFilesystem(worktreeId)
  if (!parsed?.worktreePath) {
    throw new Error('Unknown workspace.')
  }
  const repo = store.getRepo(parsed.repoId)
  if (!repo || hasRemoteFilesystemOwner(repo)) {
    return {
      unavailable: {
        worktreeId,
        rootPath: parsed.worktreePath,
        state: 'unavailable',
        loading: false,
        unavailableReason: 'not-local'
      }
    }
  }
  return { rootPath: await resolveDesktopAuthorizedPath(parsed.worktreePath, store) }
}

/** filePath picks the project inside the workspace (a workspace can be a parent folder of the project). */
async function enable(
  store: Store,
  worktreeId: string,
  filePath?: string
): Promise<TsServiceStatus> {
  const root = await resolveProjectRoot(store, worktreeId)
  if ('unavailable' in root) {
    return root.unavailable
  }
  const projectRoot =
    typeof filePath === 'string'
      ? await findTsProjectRoot(root.rootPath, await resolveDesktopAuthorizedPath(filePath, store))
      : root.rootPath
  return getManager().enable(worktreeId, projectRoot)
}

async function authorizedFile(store: Store, worktreeId: string, filePath: string): Promise<string> {
  if (typeof worktreeId !== 'string' || typeof filePath !== 'string') {
    throw new Error('Invalid TypeScript language service request.')
  }
  return resolveDesktopAuthorizedPath(filePath, store)
}

export function registerTsLanguageServiceHandlers(
  store: Store,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'tsLanguageService:enable',
    async (_event, args: { worktreeId: string; filePath?: string }) => {
      const status = await enable(store, args.worktreeId, args.filePath)
      if (status.state !== 'unavailable') {
        persist(store, args.worktreeId, true)
      }
      return status
    }
  )

  ipc.handle('tsLanguageService:disable', async (_event, args: { worktreeId: string }) => {
    persist(store, args.worktreeId, false)
    await manager?.disable(args.worktreeId)
  })

  ipc.handle(
    'tsLanguageService:statuses',
    (_event, args: { withMemory?: boolean }): Promise<TsServiceStatus[]> =>
      manager ? manager.statuses(args?.withMemory === true) : Promise.resolve([])
  )

  ipc.handle('tsLanguageService:sync', async (_event, document: TsServiceDocument) => {
    const filePath = await authorizedFile(store, document.worktreeId, document.filePath)
    const running = manager ? await manager.statuses(false) : []
    // After a restart a switched-on project starts lazily, on its first synced file.
    if (
      !running.some((status) => status.worktreeId === document.worktreeId) &&
      persistedWorktreeIds(store).includes(document.worktreeId)
    ) {
      await enable(store, document.worktreeId, filePath)
    }
    await manager?.openOrUpdate({ ...document, filePath })
  })

  ipc.handle(
    'tsLanguageService:close',
    async (_event, args: { worktreeId: string; filePath: string }) => {
      const filePath = await authorizedFile(store, args.worktreeId, args.filePath)
      await manager?.close(args.worktreeId, filePath)
    }
  )

  ipc.handle(
    'tsLanguageService:request',
    async (
      _event,
      args: { worktreeId: string; filePath: string; method: string; params: unknown }
    ): Promise<unknown> => {
      if (!isTsServiceRequestMethod(args.method)) {
        throw new Error('Unsupported TypeScript language service request.')
      }
      const filePath = await authorizedFile(store, args.worktreeId, args.filePath)
      return manager ? manager.request(args.worktreeId, filePath, args.method, args.params) : null
    }
  )
}

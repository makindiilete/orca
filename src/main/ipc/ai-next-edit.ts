import { app, ipcMain } from 'electron'
import { join, relative } from 'node:path'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import type { Store } from '../persistence/loading-store/store'
import { hasRemoteFilesystemOwner } from './filesystem/access/remote-filesystem-owner'
import { checkIgnoredPaths } from '../git/source-control/ignores/check-ignored-paths'
import { splitWorktreeIdForFilesystem } from '../../shared/worktree/id'
import { isPathInsideOrEqual } from '../../shared/file-access/cross-platform-path'
import {
  NEXT_EDIT_DEFAULT_DAILY_CAP_USD,
  NEXT_EDIT_MODEL,
  type NextEditRequest,
  type NextEditResult,
  type NextEditStatus
} from '../../shared/editor/ai-next-edit/ai-next-edit-types'
import { isSecretFilePath } from '../../shared/editor/ai-next-edit/next-edit-privacy'
import {
  clearAnthropicApiKey,
  hasSavedAnthropicApiKey,
  readSavedAnthropicApiKey,
  saveAnthropicApiKey
} from '../ai-next-edit/anthropic-api-key-store'
import {
  createAnthropicNextEditProvider,
  type NextEditProvider
} from '../ai-next-edit/next-edit-provider'
import { createNextEditSpend, type NextEditSpend } from '../ai-next-edit/next-edit-spend'
import { createNextEditService, type NextEditService } from '../ai-next-edit/next-edit-service'

let spend: NextEditSpend | null = null
let service: NextEditService | null = null
let provider: { apiKey: string | null; instance: NextEditProvider } | null = null

function dailyCapUsd(store: Store): number {
  const cap = store.getSettings().aiNextEditDailyCapUsd
  return typeof cap === 'number' && Number.isFinite(cap) && cap >= 0
    ? cap
    : NEXT_EDIT_DEFAULT_DAILY_CAP_USD
}

function getSpend(): NextEditSpend {
  spend ??= createNextEditSpend(join(app.getPath('userData'), 'ai-next-edit-spend.json'))
  return spend
}

async function getProvider(): Promise<NextEditProvider> {
  const apiKey = await readSavedAnthropicApiKey()
  if (!provider || provider.apiKey !== apiKey) {
    provider = { apiKey, instance: createAnthropicNextEditProvider(apiKey) }
  }
  return provider.instance
}

type ContextFilter = { blocked: Set<string>; worktreePath: string | null }

/** Secret files, and files Git ignores in a local repo (build output, local config), are never sent. */
async function contextFilter(store: Store, request: NextEditRequest): Promise<ContextFilter> {
  const paths = [
    request.filePath,
    ...request.related.map((file) => file.filePath),
    ...request.recentEdits.map((edit) => edit.filePath)
  ]
  const blocked = new Set(paths.filter(isSecretFilePath))
  const parsed = splitWorktreeIdForFilesystem(request.worktreeId)
  const worktreePath = parsed?.worktreePath ?? null
  const repo = parsed ? store.getRepo(parsed.repoId) : undefined
  if (!worktreePath || !repo || hasRemoteFilesystemOwner(repo)) {
    return { blocked, worktreePath }
  }
  const inside = [...new Set(paths)].filter(
    (path) => !blocked.has(path) && isPathInsideOrEqual(worktreePath, path)
  )
  const toRelative = (path: string): string => relative(worktreePath, path).split('\\').join('/')
  try {
    const ignored = new Set(await checkIgnoredPaths(worktreePath, inside.map(toRelative)))
    for (const path of inside) {
      if (ignored.has(toRelative(path))) {
        blocked.add(path)
      }
    }
  } catch {
    // Folder workspaces without Git have no ignore rules to honour.
  }
  return { blocked, worktreePath }
}

/** Drops disallowed context and names files by project-relative path, so home folders never leave the machine. */
function applyContextFilter(request: NextEditRequest, filter: ContextFilter): NextEditRequest {
  const label = (path: string): string =>
    filter.worktreePath && isPathInsideOrEqual(filter.worktreePath, path)
      ? relative(filter.worktreePath, path).split('\\').join('/')
      : (path.split(/[\\/]/).at(-1) ?? path)
  return {
    ...request,
    displayPath: label(request.filePath),
    related: request.related
      .filter((file) => !filter.blocked.has(file.filePath))
      .map((file) => ({ ...file, filePath: label(file.filePath) })),
    recentEdits: request.recentEdits
      .filter((edit) => !filter.blocked.has(edit.filePath))
      .map((edit) => ({ ...edit, filePath: label(edit.filePath) }))
  }
}

const filters = new WeakMap<NextEditRequest, ContextFilter>()

function getService(store: Store): NextEditService {
  service ??= createNextEditService({
    provider: getProvider,
    spend: getSpend(),
    isEnabled: () => store.getSettings().aiNextEditEnabled === true,
    dailyCapUsd: () => dailyCapUsd(store),
    blockReason: async (request) => {
      const filter = filters.get(request) ?? (await contextFilter(store, request))
      if (!filter.blocked.has(request.filePath)) {
        return null
      }
      return isSecretFilePath(request.filePath) ? 'secret-file' : 'ignored-file'
    }
  })
  return service
}

function isValidRequest(value: unknown): value is NextEditRequest {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const r: Partial<Record<keyof NextEditRequest, unknown>> = value
  return (
    typeof r.worktreeId === 'string' &&
    typeof r.filePath === 'string' &&
    typeof r.text === 'string' &&
    typeof r.cursorOffset === 'number' &&
    typeof r.slot === 'string' &&
    Array.isArray(r.recentEdits) &&
    Array.isArray(r.related)
  )
}

export async function nextEditStatus(store: Store): Promise<NextEditStatus> {
  return {
    enabled: store.getSettings().aiNextEditEnabled === true,
    credentialSource: (await hasSavedAnthropicApiKey()) ? 'saved-key' : 'default',
    spentTodayUsd: await getSpend().spentToday(),
    capUsd: dailyCapUsd(store),
    model: NEXT_EDIT_MODEL,
    stats: await getSpend().summary()
  }
}

export function registerAiNextEditHandlers(store: Store, ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('aiNextEdit:predict', async (_event, request: unknown): Promise<NextEditResult> => {
    if (!isValidRequest(request)) {
      return { status: 'error', message: 'Invalid next-edit request.' }
    }
    const filter = await contextFilter(store, request)
    const filtered = applyContextFilter(request, filter)
    filters.set(filtered, filter)
    return getService(store).predict(filtered)
  })
  ipc.handle('aiNextEdit:cancel', (_event, args: { slot: string }) => {
    if (typeof args?.slot === 'string') {
      service?.cancel(args.slot)
    }
  })
  ipc.handle('aiNextEdit:status', () => nextEditStatus(store))
  ipc.handle('aiNextEdit:saveApiKey', async (_event, args: { apiKey: string }) => {
    await saveAnthropicApiKey(String(args?.apiKey ?? ''))
    provider = null
  })
  let warmedAt = 0
  ipc.handle('aiNextEdit:warm', async () => {
    // Connections idle out after a few minutes; warming more often buys nothing.
    if (store.getSettings().aiNextEditEnabled !== true || Date.now() - warmedAt < 120_000) {
      return
    }
    warmedAt = Date.now()
    await (await getProvider()).warm()
  })
  ipc.handle('aiNextEdit:record', async (_event, event: unknown) => {
    const e: { kind?: unknown; keystrokes?: unknown } =
      typeof event === 'object' && event !== null ? event : {}
    if (e.kind === 'shown') {
      await getSpend().record({ kind: 'shown' })
    } else if (e.kind === 'accepted' && typeof e.keystrokes === 'number') {
      const keystrokes = Number.isFinite(e.keystrokes) ? Math.min(100_000, e.keystrokes) : 0
      await getSpend().record({ kind: 'accepted', keystrokes })
    }
  })
  ipc.handle('aiNextEdit:clearApiKey', async () => {
    await clearAnthropicApiKey()
    provider = null
  })
}

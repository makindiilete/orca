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

/** Never send secret files, or files Git ignores in a local repo (build output, local config). */
async function blockReason(
  store: Store,
  request: NextEditRequest
): Promise<'secret-file' | 'ignored-file' | null> {
  const paths = [request.filePath, ...request.related.map((file) => file.filePath)]
  if (paths.some(isSecretFilePath)) {
    return 'secret-file'
  }
  const parsed = splitWorktreeIdForFilesystem(request.worktreeId)
  const repo = parsed ? store.getRepo(parsed.repoId) : undefined
  if (!parsed?.worktreePath || !repo || hasRemoteFilesystemOwner(repo)) {
    return null
  }
  const inside = paths.filter((path) => isPathInsideOrEqual(parsed.worktreePath, path))
  const relativePaths = inside.map((path) =>
    relative(parsed.worktreePath, path).split('\\').join('/')
  )
  try {
    const ignored = await checkIgnoredPaths(parsed.worktreePath, relativePaths)
    return ignored.length > 0 ? 'ignored-file' : null
  } catch {
    // Folder workspaces without Git have no ignore rules to honour.
    return null
  }
}

function getService(store: Store): NextEditService {
  service ??= createNextEditService({
    provider: getProvider,
    spend: getSpend(),
    isEnabled: () => store.getSettings().aiNextEditEnabled === true,
    dailyCapUsd: () => dailyCapUsd(store),
    blockReason: (request) => blockReason(store, request)
  })
  return service
}

function isValidRequest(value: unknown): value is NextEditRequest {
  const r = value as Partial<NextEditRequest> | null
  return (
    !!r &&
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
    model: NEXT_EDIT_MODEL
  }
}

export function registerAiNextEditHandlers(store: Store, ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('aiNextEdit:predict', async (_event, request: unknown): Promise<NextEditResult> => {
    if (!isValidRequest(request)) {
      return { status: 'error', message: 'Invalid next-edit request.' }
    }
    return getService(store).predict(request)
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
  ipc.handle('aiNextEdit:clearApiKey', async () => {
    await clearAnthropicApiKey()
    provider = null
  })
}

import { useEffect, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import type { TsServiceStatus } from '../../../../../shared/editor/ts-language-service/ts-language-service-types'
import { resyncTsServiceWorktree } from './ts-service-documents'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'

const MEMORY_POLL_MS = 5000

export type TsServiceEnablePrompt = {
  worktreeId: string
  /** Other projects whose servers are running, with their RAM. */
  others: TsServiceStatus[]
}

type TsServiceUiState = {
  statuses: TsServiceStatus[]
  prompt: TsServiceEnablePrompt | null
}

let state: TsServiceUiState = { statuses: [], prompt: null }
const listeners = new Set<() => void>()
let subscribed = false

function setState(next: Partial<TsServiceUiState>): void {
  state = { ...state, ...next }
  for (const listener of listeners) {
    listener()
  }
}

// Pushed statuses carry no RAM; keep the last measured value until the next poll.
function mergeStatuses(next: TsServiceStatus[]): void {
  const previous = new Map(state.statuses.map((status) => [status.worktreeId, status]))
  setState({
    statuses: next.map((status) =>
      status.memoryBytes === undefined && status.state === 'ready'
        ? { ...status, memoryBytes: previous.get(status.worktreeId)?.memoryBytes }
        : status
    )
  })
}

function upsertStatus(status: TsServiceStatus): void {
  const rest = state.statuses.filter((entry) => entry.worktreeId !== status.worktreeId)
  setState({ statuses: [...rest, status] })
}

function ensureSubscribed(): void {
  if (subscribed || typeof window === 'undefined' || !window.api?.tsLanguageService) {
    return
  }
  subscribed = true
  window.api.tsLanguageService.onStatusesChanged(mergeStatuses)
  void refreshTsServiceStatuses(false)
}

function subscribe(listener: () => void): () => void {
  ensureSubscribed()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function refreshTsServiceStatuses(withMemory: boolean): Promise<void> {
  mergeStatuses(await window.api.tsLanguageService.statuses({ withMemory }).catch(() => []))
}

export function getTsServiceStatus(worktreeId: string): TsServiceStatus | undefined {
  ensureSubscribed()
  return state.statuses.find((status) => status.worktreeId === worktreeId)
}

export function readyTsServiceWorktreeIds(): string[] {
  return state.statuses
    .filter((status) => status.state === 'ready')
    .map((status) => status.worktreeId)
    .sort()
}

export function onTsServiceStatusesChanged(listener: () => void): () => void {
  return subscribe(listener)
}

export function isTsServiceSwitchedOn(worktreeId: string): boolean {
  return (
    useAppStore.getState().settings?.typescriptLanguageServiceWorktreeIds?.includes(worktreeId) ??
    false
  )
}

function isRunning(status: TsServiceStatus): boolean {
  return status.state === 'starting' || status.state === 'ready'
}

/** The active editor file when it belongs to this workspace; main finds its project from it. */
function activeFilePathIn(worktreeId: string): string | undefined {
  const { openFiles, activeFileId } = useAppStore.getState()
  const file = openFiles.find((entry) => entry.id === activeFileId)
  return file?.worktreeId === worktreeId ? file.filePath : undefined
}

export async function enableTsService(
  worktreeId: string,
  options: { stopOthers?: boolean } = {}
): Promise<void> {
  const others = state.prompt?.others ?? []
  setState({ prompt: null })
  if (options.stopOthers) {
    await Promise.all(
      others.map((other) => window.api.tsLanguageService.disable({ worktreeId: other.worktreeId }))
    )
  }
  upsertStatus(
    await window.api.tsLanguageService.enable({
      worktreeId,
      filePath: activeFilePathIn(worktreeId)
    })
  )
  resyncTsServiceWorktree(worktreeId)
}

export async function disableTsService(worktreeId: string): Promise<void> {
  await window.api.tsLanguageService.disable({ worktreeId })
}

/** The switch: off stops at once; on warns first when other projects' servers are running. */
export async function toggleTsService(worktreeId: string): Promise<void> {
  const current = state.statuses.find((status) => status.worktreeId === worktreeId)
  if (current?.state === 'failed') {
    await enableTsService(worktreeId)
    return
  }
  if (isTsServiceSwitchedOn(worktreeId) || (current && isRunning(current))) {
    await disableTsService(worktreeId)
    return
  }
  const all = await window.api.tsLanguageService.statuses({ withMemory: true })
  mergeStatuses(all)
  const others = all.filter((status) => status.worktreeId !== worktreeId && isRunning(status))
  if (others.length === 0) {
    await enableTsService(worktreeId)
    return
  }
  setState({ prompt: { worktreeId, others } })
}

export function dismissTsServicePrompt(): void {
  setState({ prompt: null })
}

export function useTsServiceUiState(): TsServiceUiState {
  return useSyncExternalStore(subscribe, () => state)
}

/** Measures RAM while a switch is on screen and some server runs. */
export function useTsServiceMemoryPolling(active: boolean): void {
  const anyRunning = useTsServiceUiState().statuses.some(isRunning)
  useEffect(() => {
    if (!active || !anyRunning) {
      return
    }
    void refreshTsServiceStatuses(true)
    // Pauses while the window is hidden; RAM is only read while the switch is on screen.
    return installWindowVisibilityInterval({
      run: () => void refreshTsServiceStatuses(true),
      intervalMs: MEMORY_POLL_MS,
      slowWhileUnfocused: true
    })
  }, [active, anyRunning])
}

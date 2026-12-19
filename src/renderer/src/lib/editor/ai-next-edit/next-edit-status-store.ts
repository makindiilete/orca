import { useEffect, useSyncExternalStore } from 'react'
import type {
  NextEditResult,
  NextEditStatus
} from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'
import {
  keystrokesSaved,
  type NextEditStatsEvent
} from '../../../../../shared/editor/ai-next-edit/next-edit-stats'

export type NextEditOutcome = 'ok' | 'capped' | 'no-credentials' | 'error'

type UiState = { status: NextEditStatus | null; outcome: NextEditOutcome }

let state: UiState = { status: null, outcome: 'ok' }
const listeners = new Set<() => void>()

function set(next: Partial<UiState>): void {
  state = { ...state, ...next }
  for (const listener of listeners) {
    listener()
  }
}

export async function refreshNextEditStatus(): Promise<void> {
  if (typeof window === 'undefined' || !window.api?.aiNextEdit) {
    return
  }
  try {
    set({ status: await window.api.aiNextEdit.status() })
  } catch {
    // Main not ready yet; the next request refreshes it.
  }
}

const AUTH_ERROR = /auth|api[ _-]?key|credential|x-api-key|401/i

/** Remembers how the last request went, for the status-bar item. */
export function reportNextEditOutcome(result: NextEditResult): void {
  switch (result.status) {
    case 'edit':
    case 'none':
      set({ outcome: 'ok' })
      void refreshNextEditStatus()
      return
    case 'capped':
      set({ outcome: 'capped' })
      void refreshNextEditStatus()
      return
    case 'error':
      set({ outcome: AUTH_ERROR.test(result.message) ? 'no-credentials' : 'error' })
      break
    case 'blocked':
    case 'disabled':
    case 'superseded':
      break
  }
}

function noteStats(event: NextEditStatsEvent): void {
  // Counted on this machine only; no model call.
  void window.api?.aiNextEdit
    ?.record(event)
    .then(refreshNextEditStatus)
    .catch(() => {})
}

const shownItems = new WeakSet<object>()

/** Monaco can report the same suggestion as shown more than once. */
export function noteNextEditShown(item: object): void {
  if (!shownItems.has(item)) {
    shownItems.add(item)
    noteStats({ kind: 'shown' })
  }
}

export function noteNextEditAccepted(before: string, after: string): void {
  noteStats({ kind: 'accepted', keystrokes: keystrokesSaved(before, after) })
}

export function resetNextEditOutcome(): void {
  set({ outcome: 'ok' })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useNextEditUiState(): UiState {
  useEffect(() => {
    if (!state.status) {
      void refreshNextEditStatus()
    }
  }, [])
  return useSyncExternalStore(subscribe, () => state)
}

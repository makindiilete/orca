import type { NextEditStats } from './next-edit-stats'

/** One recent change the user made, shown to the model as a small diff. */
export type NextEditRecentEdit = {
  filePath: string
  /** Unified-style lines: "- old" / "+ new". */
  diff: string
}

export type NextEditRelatedFile = {
  filePath: string
  /** Read-only excerpt (signatures, definitions) the model may use. */
  text: string
}

export type NextEditRequest = {
  worktreeId: string
  filePath: string
  /** Whole document text as the editor holds it. */
  text: string
  /** UTF-16 offset of the cursor in text. */
  cursorOffset: number
  recentEdits: NextEditRecentEdit[]
  related: NextEditRelatedFile[]
  /** Same slot (one per editor) cancels the older request. */
  slot: string
  /** Set in main: the project-relative name the model sees. */
  displayPath?: string
}

/** A single replacement in document offsets. */
export type NextEditReplacement = {
  startOffset: number
  endOffset: number
  text: string
}

export type NextEditUsage = {
  inputTokens: number
  outputTokens: number
  costUsd: number
  firstTokenMs: number
  totalMs: number
}

export type NextEditResult =
  | { status: 'edit'; edit: NextEditReplacement; usage: NextEditUsage }
  | { status: 'none'; usage?: NextEditUsage }
  | { status: 'superseded' }
  | { status: 'disabled' }
  | { status: 'capped'; spentTodayUsd: number; capUsd: number }
  | { status: 'blocked'; reason: 'secret-file' | 'ignored-file' }
  | { status: 'error'; message: string }

export type NextEditCredentialSource = 'saved-key' | 'default'

export type NextEditStatus = {
  enabled: boolean
  credentialSource: NextEditCredentialSource
  spentTodayUsd: number
  capUsd: number
  model: string
  stats: NextEditStats
}

export const NEXT_EDIT_DEFAULT_DAILY_CAP_USD = 1
export const NEXT_EDIT_MODEL = 'claude-haiku-5-5'

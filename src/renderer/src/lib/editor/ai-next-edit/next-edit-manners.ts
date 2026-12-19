export const NEXT_EDIT_REPEAT_WINDOW_MS = 120_000
export const NEXT_EDIT_BACKOFF_MS = 20_000
const BACKOFF_AFTER_DISMISSALS = 3

export type NextEditManners = {
  /** False during the back-off after several dismissals in a row. */
  mayAsk: () => boolean
  /** True for a suggestion dismissed at this spot while the code around it is unchanged. */
  isRepeat: (key: string, surroundings: string) => boolean
  dismissed: (key: string, surroundings: string) => void
  accepted: () => void
}

/** Keeps suggestions from nagging: no repeats after Esc, and a short pause after repeated dismissals. */
export function createNextEditManners(now: () => number = Date.now): NextEditManners {
  const dismissedAt = new Map<string, { surroundings: string; at: number }>()
  let inARow = 0
  let quietUntil = 0
  return {
    mayAsk: () => now() >= quietUntil,
    isRepeat(key, surroundings) {
      const entry = dismissedAt.get(key)
      if (!entry) {
        return false
      }
      if (entry.surroundings !== surroundings || now() - entry.at > NEXT_EDIT_REPEAT_WINDOW_MS) {
        dismissedAt.delete(key)
        return false
      }
      return true
    },
    dismissed(key, surroundings) {
      dismissedAt.set(key, { surroundings, at: now() })
      if (dismissedAt.size > 200) {
        const oldest = dismissedAt.keys().next().value
        if (oldest !== undefined) {
          dismissedAt.delete(oldest)
        }
      }
      inARow += 1
      if (inARow >= BACKOFF_AFTER_DISMISSALS) {
        inARow = 0
        quietUntil = now() + NEXT_EDIT_BACKOFF_MS
      }
    },
    accepted() {
      inARow = 0
    }
  }
}

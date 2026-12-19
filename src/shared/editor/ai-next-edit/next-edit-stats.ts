/** One local day of AI next edit use, counted on this machine. */
export type NextEditDayStats = {
  usd: number
  /** Paid model calls, including ones cut short by more typing. */
  requests: number
  shown: number
  accepted: number
  keystrokes: number
}

export type NextEditPeriodStats = NextEditDayStats & { activeDays: number }

export type NextEditStats = {
  today: NextEditPeriodStats
  week: NextEditPeriodStats
  month: NextEditPeriodStats
}

export type NextEditStatsEvent = { kind: 'shown' } | { kind: 'accepted'; keystrokes: number }

export const NEXT_EDIT_STATS_KEEP_DAYS = 60

export function emptyDay(): NextEditDayStats {
  return { usd: 0, requests: 0, shown: 0, accepted: 0, keystrokes: 0 }
}

/** Local calendar day, so the cap and the stats reset at the user's midnight. */
export function localDayKey(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** The last `count` local day keys, today first. */
export function recentDayKeys(now: Date, count: number): string[] {
  const keys: string[] = []
  for (let back = 0; back < count; back++) {
    keys.push(localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back)))
  }
  return keys
}

function sumDays(days: Record<string, NextEditDayStats>, keys: string[]): NextEditPeriodStats {
  const total: NextEditPeriodStats = { ...emptyDay(), activeDays: 0 }
  for (const key of keys) {
    const day = days[key]
    if (!day) {
      continue
    }
    total.usd += day.usd
    total.requests += day.requests
    total.shown += day.shown
    total.accepted += day.accepted
    total.keystrokes += day.keystrokes
    if (day.requests > 0) {
      total.activeDays += 1
    }
  }
  return total
}

export function summarizeDays(days: Record<string, NextEditDayStats>, now: Date): NextEditStats {
  return {
    today: sumDays(days, recentDayKeys(now, 1)),
    week: sumDays(days, recentDayKeys(now, 7)),
    month: sumDays(days, recentDayKeys(now, 30))
  }
}

const LCS_LIMIT = 400

/**
 * Keys the user would have pressed to make the change by hand: one per character deleted plus
 * one per character typed, ignoring the parts that stay the same.
 */
export function keystrokesSaved(before: string, after: string): number {
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) {
    start++
  }
  let endBefore = before.length
  let endAfter = after.length
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--
    endAfter--
  }
  const a = before.slice(start, endBefore)
  const b = after.slice(start, endAfter)
  if (a.length === 0 || b.length === 0 || a.length > LCS_LIMIT || b.length > LCS_LIMIT) {
    return a.length + b.length
  }
  let previous = Array.from({ length: b.length + 1 }, () => 0)
  for (let i = 1; i <= a.length; i++) {
    const row = Array.from({ length: b.length + 1 }, () => 0)
    for (let j = 1; j <= b.length; j++) {
      row[j] = a[i - 1] === b[j - 1] ? previous[j - 1] + 1 : Math.max(previous[j], row[j - 1])
    }
    previous = row
  }
  return a.length + b.length - 2 * previous[b.length]
}

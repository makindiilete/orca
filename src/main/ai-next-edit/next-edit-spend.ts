import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  emptyDay,
  localDayKey,
  NEXT_EDIT_STATS_KEEP_DAYS,
  recentDayKeys,
  summarizeDays,
  type NextEditDayStats,
  type NextEditStats,
  type NextEditStatsEvent
} from '../../shared/editor/ai-next-edit/next-edit-stats'

type Days = Record<string, NextEditDayStats>

export type NextEditSpend = {
  spentToday: () => Promise<number>
  /** One paid model call. */
  add: (usd: number) => Promise<number>
  record: (event: NextEditStatsEvent) => Promise<void>
  summary: () => Promise<NextEditStats>
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

/** Reads both the current file and the first version, which held only `{ day, usd }`. */
export function parseSpendFile(raw: string): Days {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return {}
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return {}
  }
  const file: { day?: unknown; usd?: unknown; days?: unknown } = parsed
  if (typeof file.day === 'string') {
    return { [file.day]: { ...emptyDay(), usd: count(file.usd) } }
  }
  if (typeof file.days !== 'object' || file.days === null) {
    return {}
  }
  const days: Days = {}
  for (const [key, value] of Object.entries(file.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || typeof value !== 'object' || value === null) {
      continue
    }
    const day: Partial<Record<keyof NextEditDayStats, unknown>> = value
    days[key] = {
      usd: count(day.usd),
      requests: count(day.requests),
      shown: count(day.shown),
      accepted: count(day.accepted),
      keystrokes: count(day.keystrokes)
    }
  }
  return days
}

/** Spend and use per local day on this machine, kept in one small JSON file. Nothing here calls the API. */
export function createNextEditSpend(
  filePath: string,
  now: () => Date = () => new Date()
): NextEditSpend {
  let days: Days | null = null
  let writes: Promise<void> = Promise.resolve()

  async function load(): Promise<Days> {
    if (!days) {
      try {
        days = parseSpendFile(await readFile(filePath, 'utf8'))
      } catch {
        days = {}
      }
    }
    return days
  }

  function persist(current: Days): void {
    const keep = new Set(recentDayKeys(now(), NEXT_EDIT_STATS_KEEP_DAYS))
    for (const key of Object.keys(current)) {
      if (!keep.has(key)) {
        delete current[key]
      }
    }
    const snapshot = JSON.stringify({ days: current })
    // Serialized so an older write never lands after a newer one.
    writes = writes
      .then(async () => {
        await mkdir(dirname(filePath), { recursive: true })
        const temp = `${filePath}.tmp`
        await writeFile(temp, snapshot)
        await rename(temp, filePath)
      })
      .catch(() => {})
  }

  async function today(): Promise<{ current: Days; day: NextEditDayStats }> {
    const current = await load()
    const key = localDayKey(now())
    current[key] ??= emptyDay()
    return { current, day: current[key] }
  }

  return {
    async spentToday() {
      return (await load())[localDayKey(now())]?.usd ?? 0
    },
    async add(usd) {
      const { current, day } = await today()
      day.usd += Math.max(0, usd)
      day.requests += 1
      persist(current)
      return day.usd
    },
    async record(event) {
      const { current, day } = await today()
      if (event.kind === 'shown') {
        day.shown += 1
      } else {
        day.accepted += 1
        day.keystrokes += Math.max(0, Math.round(event.keystrokes))
      }
      persist(current)
    },
    async summary() {
      return summarizeDays(await load(), now())
    }
  }
}

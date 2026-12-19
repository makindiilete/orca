import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

type SpendRecord = { day: string; usd: number }

/** Local calendar day, so the cap resets at the user's midnight. */
export function localDayKey(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export type NextEditSpend = {
  spentToday: () => Promise<number>
  add: (usd: number) => Promise<number>
}

/** Today's spend on this machine, kept in one small JSON file. */
export function createNextEditSpend(
  filePath: string,
  now: () => Date = () => new Date()
): NextEditSpend {
  let record: SpendRecord | null = null
  let writes: Promise<void> = Promise.resolve()

  async function load(): Promise<SpendRecord> {
    const today = localDayKey(now())
    if (!record) {
      try {
        const parsed = JSON.parse(await readFile(filePath, 'utf8')) as Partial<SpendRecord>
        record =
          typeof parsed.day === 'string' && typeof parsed.usd === 'number' && parsed.usd >= 0
            ? { day: parsed.day, usd: parsed.usd }
            : { day: today, usd: 0 }
      } catch {
        record = { day: today, usd: 0 }
      }
    }
    if (record.day !== today) {
      record = { day: today, usd: 0 }
    }
    return record
  }

  function persist(snapshot: SpendRecord): void {
    // Serialized so an older write never lands after a newer one.
    writes = writes
      .then(async () => {
        await mkdir(dirname(filePath), { recursive: true })
        const temp = `${filePath}.tmp`
        await writeFile(temp, JSON.stringify(snapshot))
        await rename(temp, filePath)
      })
      .catch(() => {})
  }

  return {
    async spentToday() {
      return (await load()).usd
    },
    async add(usd) {
      const current = await load()
      record = { day: current.day, usd: current.usd + Math.max(0, usd) }
      persist(record)
      return record.usd
    }
  }
}

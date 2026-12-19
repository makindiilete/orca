import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { keystrokesSaved } from '../../shared/editor/ai-next-edit/next-edit-stats'
import { createNextEditSpend } from './next-edit-spend'

describe('next edit spend file', () => {
  it('keeps the first-version total and adds per-day use across a restart', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'next-edit-spend-')), 'spend.json')
    await writeFile(file, JSON.stringify({ day: '2026-12-19', usd: 0.0075 }))
    let now = new Date(2026, 11, 19, 15)
    const first = createNextEditSpend(file, () => now)
    expect(await first.spentToday()).toBeCloseTo(0.0075)
    await first.add(0.0003)
    await first.record({ kind: 'shown' })
    await first.record({ kind: 'accepted', keystrokes: 12 })
    now = new Date(2026, 11, 26, 9)
    await first.add(0.0002)
    await expect
      .poll(async () => JSON.parse(await readFile(file, 'utf8')).days?.['2026-12-26']?.requests)
      .toBe(1)

    const reopened = createNextEditSpend(file, () => now)
    const stats = await reopened.summary()
    expect(stats.today).toMatchObject({ requests: 1, accepted: 0, activeDays: 1 })
    expect(stats.today.usd).toBeCloseTo(0.0002)
    // The 19th is 8 days back: outside the week, inside the month.
    expect(stats.week.requests).toBe(1)
    expect(stats.month).toMatchObject({ requests: 2, shown: 1, accepted: 1, keystrokes: 12 })
    expect(stats.month.usd).toBeCloseTo(0.008)
    expect(JSON.parse(await readFile(file, 'utf8')).days['2026-12-19'].requests).toBe(1)
  })

  it('counts keystrokes as characters deleted plus typed', () => {
    expect(keystrokesSaved("id: '1'", 'id: 1')).toBe(2)
    expect(keystrokesSaved('id', 'Number(id)')).toBe(8)
    expect(keystrokesSaved('', 'return user;')).toBe(12)
    expect(keystrokesSaved('same', 'same')).toBe(0)
  })
})

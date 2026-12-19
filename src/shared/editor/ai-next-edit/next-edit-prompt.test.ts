import { describe, expect, it } from 'vitest'
import { regionReplacement, rewriteRegionFromReply } from './next-edit-prompt'

function apply(
  doc: string,
  edit: { startOffset: number; endOffset: number; text: string }
): string {
  return doc.slice(0, edit.startOffset) + edit.text + doc.slice(edit.endOffset)
}

describe('next-edit reply parsing', () => {
  it('applying the replacement always yields the rewritten region', () => {
    const head = 'import x\n'
    const tail = '\n// end\n'
    const cases: [string, string][] = [
      ['  count() { return this.getUsers().length }', '  count() { return this.findAll().length }'],
      ['aaaa', 'aaaaaa'],
      ['aaaaaa', 'aa'],
      ['const a = 1\n', ''],
      ['', 'const b = 2\n'],
      ['x = "😀"', 'x = "😃"'],
      ['if (!user) {}\nreturn user', 'if (!account) {}\nreturn account']
    ]
    for (const [original, rewritten] of cases) {
      const doc = head + original + tail
      const edit = regionReplacement(original, rewritten, head.length)
      expect(edit === null ? doc : apply(doc, edit)).toBe(head + rewritten + tail)
    }
    // Never cuts inside a surrogate pair: the shown replacement is the whole new emoji.
    expect(regionReplacement('x = "😀"', 'x = "😃"', 0)?.text).toBe('😃')
    expect(regionReplacement('same', 'same', 0)).toBeNull()
  })

  it('applies old/new pairs nearest the cursor, skips misses, and rejects malformed replies', () => {
    const region = 'a === id\nb()\na === id\n'
    const reply = (edits: { old: string; new: string }[]): string => JSON.stringify({ edits })
    // Two copies: only the one nearest the cursor (the second line onwards) changes.
    expect(
      rewriteRegionFromReply(reply([{ old: 'a === id', new: 'a === Number(id)' }]), region, 14)
    ).toBe('a === id\nb()\na === Number(id)\n')
    // The cursor marker is ignored; an "old" not in the region and a no-op change are skipped.
    expect(
      rewriteRegionFromReply(
        reply([
          { old: 'b(<|cursor|>)', new: 'b(1)' },
          { old: 'missing', new: 'x' },
          { old: 'a === id', new: 'a === id' }
        ]),
        region,
        0
      )
    ).toBe('a === id\nb(1)\na === id\n')
    expect(rewriteRegionFromReply(reply([]), region, 0)).toBe(region)
    expect(rewriteRegionFromReply('not json', region, 0)).toBeNull()
    expect(rewriteRegionFromReply('{"edits":"nope"}', region, 0)).toBeNull()
  })
})

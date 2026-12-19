import { describe, expect, it } from 'vitest'
import { parseRewrittenRegion, regionReplacement } from './next-edit-prompt'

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

  it('reads only the marked region, strips the cursor, and rejects malformed replies', () => {
    expect(parseRewrittenRegion('<|region_start|>\nfoo<|cursor|>()\n<|region_end|>')).toBe(
      'foo()\n'
    )
    expect(parseRewrittenRegion('Sure!\n<|region_start|>\na\n<|region_end|>\nDone')).toBe('a\n')
    expect(parseRewrittenRegion('<|region_start|>\nno end')).toBeNull()
    expect(parseRewrittenRegion('just code')).toBeNull()
  })
})

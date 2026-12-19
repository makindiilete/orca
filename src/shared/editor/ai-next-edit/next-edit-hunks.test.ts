import { describe, expect, it } from 'vitest'
import { applyReplacement, splitIntoHunks } from './next-edit-hunks'

describe('splitIntoHunks', () => {
  it('splits a two-spot rewrite into separate edits that together give the same text', () => {
    const doc = 'a\nfunction greet(name) {\n  log(1)\n  return name\n}\nz\n'
    const start = doc.indexOf('function')
    const end = doc.indexOf('z')
    const rewritten = 'function greet(user) {\n  log(1)\n  return user.name\n}\n'
    const hunks = splitIntoHunks(doc, { startOffset: start, endOffset: end, text: rewritten })

    expect(hunks.map((h) => h.text)).toEqual(['user', 'user.'])
    const expected = applyReplacement(doc, { startOffset: start, endOffset: end, text: rewritten })
    const applied = hunks.toReversed().reduce(applyReplacement, doc)
    expect(applied).toBe(expected)
  })

  it('keeps round-trips exact for inserted and deleted lines, without a final newline', () => {
    const doc = 'one\ntwo\nthree\nfour'
    const edit = { startOffset: 0, endOffset: doc.length, text: 'zero\none\nthree\nfour!' }
    const hunks = splitIntoHunks(doc, edit)
    expect(hunks.length).toBe(3)
    expect(hunks.toReversed().reduce(applyReplacement, doc)).toBe('zero\none\nthree\nfour!')
  })
})

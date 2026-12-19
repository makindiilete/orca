import type { NextEditReplacement } from './ai-next-edit-types'
import { regionReplacement } from './next-edit-prompt'

const MAX_DIFF_LINES = 400

function splitLines(text: string): string[] {
  // Keeps each line's own ending so offsets add up exactly.
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? []
}

/**
 * Splits one replacement into separate edits, one per changed block of lines, in document order.
 * Applying them from last to first gives the same text as the single replacement.
 */
export function splitIntoHunks(
  documentText: string,
  replacement: NextEditReplacement
): NextEditReplacement[] {
  const original = documentText.slice(replacement.startOffset, replacement.endOffset)
  const before = splitLines(original)
  const after = splitLines(replacement.text)
  if (before.length > MAX_DIFF_LINES || after.length > MAX_DIFF_LINES) {
    return [replacement]
  }
  // Longest common subsequence of lines.
  const n = before.length
  const m = after.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    Array.from<number>({ length: m + 1 }).fill(0)
  )
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] =
        before[i] === after[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  const hunks: NextEditReplacement[] = []
  let i = 0
  let j = 0
  let offset = replacement.startOffset
  let open: { start: number; oldText: string; newText: string } | null = null
  const close = (): void => {
    if (!open) {
      return
    }
    const trimmed = regionReplacement(open.oldText, open.newText, open.start)
    if (trimmed) {
      hunks.push(trimmed)
    }
    open = null
  }
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      close()
      offset += before[i].length
      i += 1
      j += 1
      continue
    }
    open ??= { start: offset, oldText: '', newText: '' }
    if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) {
      open.newText += after[j]
      j += 1
    } else {
      open.oldText += before[i]
      offset += before[i].length
      i += 1
    }
  }
  close()
  return hunks.length > 0 ? hunks : [replacement]
}

export function applyReplacement(text: string, edit: NextEditReplacement): string {
  return text.slice(0, edit.startOffset) + edit.text + text.slice(edit.endOffset)
}

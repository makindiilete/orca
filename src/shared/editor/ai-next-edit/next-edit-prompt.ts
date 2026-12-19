import type {
  NextEditRecentEdit,
  NextEditRelatedFile,
  NextEditReplacement
} from './ai-next-edit-types'

export const REGION_START = '<|region_start|>'
export const REGION_END = '<|region_end|>'
export const CURSOR = '<|cursor|>'

export const NEXT_EDIT_SYSTEM_PROMPT = `You predict a developer's next edit in a code file.
You get their recent edits (oldest first) and the current file, with the cursor at ${CURSOR}.
The editable region is everything between ${REGION_START} and ${REGION_END}.
Rewrite the region with the edit(s) the developer is most likely to make next:
- finish the line or block they are writing at the cursor;
- apply the follow-ups their recent edits make necessary elsewhere in the region (renamed names, new parameters used, imports added or removed, the same change on sibling code).
Never undo or re-add what the recent edits removed or changed; build on them.
Keep everything else byte-for-byte identical. Do not add comments, logging or refactors nobody asked for.
If no edit is likely, return the region unchanged.
Reply with only the rewritten region between ${REGION_START} and ${REGION_END}, without the cursor marker and with no other text.`

const LINES_BEFORE_CURSOR = 30
const LINES_AFTER_CURSOR = 30
const CONTEXT_LINES_OUTSIDE = 40

export type NextEditRegion = { startOffset: number; endOffset: number }

function lineStartOffsets(text: string): number[] {
  const starts = [0]
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) {
      starts.push(i + 1)
    }
  }
  return starts
}

function lineIndexAt(starts: number[], offset: number): number {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= offset) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }
  return lo
}

/** Whole lines around the cursor; the model may only rewrite this span. */
export function editableRegion(text: string, cursorOffset: number): NextEditRegion {
  const starts = lineStartOffsets(text)
  const line = lineIndexAt(starts, cursorOffset)
  const first = Math.max(0, line - LINES_BEFORE_CURSOR)
  const last = Math.min(starts.length - 1, line + LINES_AFTER_CURSOR)
  return {
    startOffset: starts[first],
    endOffset: last + 1 < starts.length ? starts[last + 1] : text.length
  }
}

function tailLines(text: string, count: number): string {
  const lines = text.split('\n')
  return lines.slice(Math.max(0, lines.length - count)).join('\n')
}

function headLines(text: string, count: number): string {
  return text.split('\n').slice(0, count).join('\n')
}

export function buildNextEditUserPrompt(args: {
  filePath: string
  text: string
  cursorOffset: number
  region: NextEditRegion
  recentEdits: NextEditRecentEdit[]
  related: NextEditRelatedFile[]
}): string {
  const { text, region, cursorOffset } = args
  const parts: string[] = []
  if (args.related.length > 0) {
    parts.push('Related code (read-only):')
    for (const file of args.related) {
      parts.push(`--- ${file.filePath}\n${file.text}`)
    }
  }
  if (args.recentEdits.length > 0) {
    parts.push(
      `Recent edits:\n${args.recentEdits.map((e, i) => `#${i + 1} (${e.filePath})\n${e.diff}`).join('\n')}`
    )
  }
  const before = tailLines(text.slice(0, region.startOffset), CONTEXT_LINES_OUTSIDE)
  const after = headLines(text.slice(region.endOffset), CONTEXT_LINES_OUTSIDE)
  const regionText = `${text.slice(region.startOffset, cursorOffset)}${CURSOR}${text.slice(cursorOffset, region.endOffset)}`
  parts.push(
    `Current file ${args.filePath}:\n${before}${REGION_START}\n${regionText}${REGION_END}\n${after}`
  )
  return parts.join('\n\n')
}

/** The rewritten region from the model's reply, or null when the reply is malformed. */
export function parseRewrittenRegion(reply: string): string | null {
  const start = reply.indexOf(REGION_START)
  if (start === -1) {
    return null
  }
  const bodyStart = start + REGION_START.length
  const end = reply.indexOf(REGION_END, bodyStart)
  if (end === -1) {
    return null
  }
  // The prompt puts a newline after the start marker; the region itself starts on the next line.
  const body = reply.slice(reply[bodyStart] === '\n' ? bodyStart + 1 : bodyStart, end)
  return body.split(CURSOR).join('')
}

/** Smallest single replacement turning original into rewritten, in document offsets; null if equal. */
export function regionReplacement(
  original: string,
  rewritten: string,
  regionStartOffset: number
): NextEditReplacement | null {
  if (original === rewritten) {
    return null
  }
  let prefix = 0
  const maxPrefix = Math.min(original.length, rewritten.length)
  while (prefix < maxPrefix && original.charCodeAt(prefix) === rewritten.charCodeAt(prefix)) {
    prefix += 1
  }
  let suffix = 0
  const maxSuffix = Math.min(original.length, rewritten.length) - prefix
  while (
    suffix < maxSuffix &&
    original.charCodeAt(original.length - 1 - suffix) ===
      rewritten.charCodeAt(rewritten.length - 1 - suffix)
  ) {
    suffix += 1
  }
  // Never split a surrogate pair at either edge.
  while (prefix > 0 && isLowSurrogate(original.charCodeAt(prefix))) {
    prefix -= 1
  }
  while (suffix > 0 && isLowSurrogate(original.charCodeAt(original.length - suffix))) {
    suffix -= 1
  }
  return {
    startOffset: regionStartOffset + prefix,
    endOffset: regionStartOffset + original.length - suffix,
    text: rewritten.slice(prefix, rewritten.length - suffix)
  }
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff
}

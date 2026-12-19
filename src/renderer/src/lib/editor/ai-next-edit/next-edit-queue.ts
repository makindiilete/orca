import type { NextEditReplacement } from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'

const ANCHOR_LEAD_MAX = 40
// A queued hunk is for the Tab right after an accept or a reply that came back late; after
// that the code has moved on, so ask again instead of reusing an old guess.
export const QUEUE_TTL_MS = 5_000

/**
 * The rest of one model reply, waiting for the next Tab. Each hunk keeps its old text, the rest of its line,
 * plus the start of its line before it, so it can be found again after edits elsewhere move it.
 */
export type Queue = {
  hunks: NextEditReplacement[]
  anchors: string[]
  leads: number[]
  until: number
}

export function buildQueue(text: string, hunks: NextEditReplacement[]): Queue {
  const anchors: string[] = []
  const leads: number[] = []
  for (const hunk of hunks) {
    const lineStart = text.lastIndexOf('\n', hunk.startOffset - 1) + 1
    const from = Math.max(lineStart, hunk.startOffset - ANCHOR_LEAD_MAX)
    // Why: the rest of the line too, so text typed after the replaced part makes the guess stale.
    const lineEnd = text.indexOf('\n', hunk.endOffset)
    const to = Math.min(
      lineEnd === -1 ? text.length : lineEnd + 1,
      hunk.endOffset + ANCHOR_LEAD_MAX
    )
    anchors.push(text.slice(from, to))
    leads.push(hunk.startOffset - from)
  }
  return { hunks, anchors, leads, until: Date.now() + QUEUE_TTL_MS }
}

/** How far the queue's first hunk moved in value, or null when its text is gone. */
export function locateHead(value: string, queue: Queue): number | null {
  const hunk = queue.hunks[0]
  const anchor = queue.anchors[0]
  if (!hunk || anchor === undefined || anchor.length === 0) {
    return null
  }
  const expected = hunk.startOffset - queue.leads[0]
  if (value.startsWith(anchor, expected)) {
    return 0
  }
  let best: number | null = null
  for (let at = value.indexOf(anchor); at !== -1; at = value.indexOf(anchor, at + 1)) {
    if (best === null || Math.abs(at - expected) < Math.abs(best)) {
      best = at - expected
    }
  }
  return best
}

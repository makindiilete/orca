import type * as Monaco from 'monaco-editor'
import type { NextEditRecentEdit } from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'

const MAX_EDITS = 5
const MAX_DIFF_LINES = 20
const MAX_TRACKED_CHARS = 1_000_000

type Session = { filePath: string; startLine: number; endLine: number; before: string[] }

type Tracked = { lines: string[]; session: Session | null; sub: Monaco.IDisposable }

function clip(lines: string[]): string[] {
  return lines.length > MAX_DIFF_LINES ? lines.slice(0, MAX_DIFF_LINES) : lines
}

function toDiff(before: string[], after: string[]): string {
  return [...clip(before).map((l) => `- ${l}`), ...clip(after).map((l) => `+ ${l}`)].join('\n')
}

/** Remembers the user's last few edits (line before → line after) across files, for the prompt. */
export function createRecentEditsTracker() {
  const tracked = new Map<Monaco.editor.ITextModel, Tracked>()
  const finished: NextEditRecentEdit[] = []

  const finish = (entry: Tracked): void => {
    const session = entry.session
    entry.session = null
    if (!session) {
      return
    }
    const after = entry.lines.slice(session.startLine - 1, session.endLine)
    if (after.join('\n') === session.before.join('\n')) {
      return
    }
    finished.push({ filePath: session.filePath, diff: toDiff(session.before, after) })
    if (finished.length > MAX_EDITS) {
      finished.shift()
    }
  }

  const onChange = (
    entry: Tracked,
    filePath: string,
    event: Monaco.editor.IModelContentChangedEvent
  ): void => {
    // Ranges are in pre-change coordinates; applying last-first keeps them valid.
    const changes = [...event.changes].sort((a, b) => b.rangeOffset - a.rangeOffset)
    for (const change of changes) {
      const { startLineNumber: s, endLineNumber: e, startColumn, endColumn } = change.range
      const oldLines = entry.lines.slice(s - 1, e)
      const head = (entry.lines[s - 1] ?? '').slice(0, startColumn - 1)
      const tail = (entry.lines[e - 1] ?? '').slice(endColumn - 1)
      const newLines = (head + change.text + tail).split(/\r\n|\r|\n/)
      entry.lines.splice(s - 1, e - s + 1, ...newLines)
      const delta = newLines.length - oldLines.length
      const session = entry.session
      if (session && s >= session.startLine - 1 && e <= session.endLine + 1) {
        // Touching the line just above or below grows the edit to include it.
        if (s < session.startLine) {
          session.before.unshift(...oldLines.slice(0, session.startLine - s))
          session.startLine = s
        }
        if (e > session.endLine) {
          session.before.push(...oldLines.slice(oldLines.length - (e - session.endLine)))
        }
        session.endLine = Math.max(session.endLine, e) + delta
      } else {
        finish(entry)
        entry.session = { filePath, startLine: s, endLine: e + delta, before: oldLines }
      }
    }
  }

  return {
    track(model: Monaco.editor.ITextModel, filePath: string): void {
      if (tracked.has(model) || model.getValueLength() > MAX_TRACKED_CHARS) {
        return
      }
      const entry: Tracked = {
        lines: model.getLinesContent(),
        session: null,
        sub: model.onDidChangeContent((event) => onChange(entry, filePath, event))
      }
      tracked.set(model, entry)
      model.onWillDispose(() => {
        finish(entry)
        entry.sub.dispose()
        tracked.delete(model)
      })
    },
    /** Finished edits plus the one in progress, oldest first. */
    recent(): NextEditRecentEdit[] {
      const open: NextEditRecentEdit[] = []
      for (const entry of tracked.values()) {
        const session = entry.session
        if (!session) {
          continue
        }
        const after = entry.lines.slice(session.startLine - 1, session.endLine)
        if (after.join('\n') !== session.before.join('\n')) {
          open.push({ filePath: session.filePath, diff: toDiff(session.before, after) })
        }
      }
      return [...finished, ...open].slice(-MAX_EDITS)
    },
    dispose(): void {
      for (const entry of tracked.values()) {
        entry.sub.dispose()
      }
      tracked.clear()
    }
  }
}

export type RecentEditsTracker = ReturnType<typeof createRecentEditsTracker>

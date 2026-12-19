import type * as Monaco from 'monaco-editor'
import type { NextEditReplacement } from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'

export type Item = Monaco.languages.InlineCompletion & {
  hunk: NextEditReplacement
  before: string
  modelKey: string
  key: string
  surroundings: string
}
export function spot(
  model: Monaco.editor.ITextModel,
  line: number
): { key: string; surroundings: string } {
  const from = Math.max(1, line - 2)
  const to = Math.min(model.getLineCount(), line + 2)
  const lines: string[] = []
  for (let n = from; n <= to; n += 1) {
    lines.push(model.getLineContent(n))
  }
  return { key: `${model.uri.toString()}:${line}`, surroundings: lines.join('\n') }
}

export function toItem(
  model: Monaco.editor.ITextModel,
  position: Monaco.Position,
  hunk: NextEditReplacement,
  monaco: typeof Monaco
): Item {
  const cursor = model.getOffsetAt(position)
  const start = model.getPositionAt(hunk.startOffset)
  const end = model.getPositionAt(hunk.endOffset)
  const before = model.getValue().slice(hunk.startOffset, hunk.endOffset)
  const base = { hunk, before, modelKey: model.uri.toString(), ...spot(model, position.lineNumber) }
  const pureInsert = hunk.startOffset === hunk.endOffset
  if (pureInsert && start.lineNumber === position.lineNumber && hunk.startOffset >= cursor) {
    // Gray text at the cursor; an insert later on the line keeps the text in between.
    const between = model.getValue().slice(cursor, hunk.startOffset)
    return {
      ...base,
      insertText: between + hunk.text,
      range: new monaco.Range(position.lineNumber, position.column, start.lineNumber, start.column)
    }
  }
  return {
    ...base,
    insertText: hunk.text,
    range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column),
    isInlineEdit: true
  }
}

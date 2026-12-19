import type * as Monaco from 'monaco-editor'
import { useAppStore } from '@/store/index'
import { getNavigationModelContext } from '../navigation/monaco-navigation-context'
import type { NextEditReplacement } from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'
import { splitIntoHunks } from '../../../../../shared/editor/ai-next-edit/next-edit-hunks'
import { createNextEditManners } from './next-edit-manners'
import { buildQueue, locateHead, QUEUE_TTL_MS, type Queue } from './next-edit-queue'
import { createRecentEditsTracker } from './next-edit-recent-edits'
import { relatedOpenFiles } from './next-edit-related-files'
import { refreshNextEditStatus, reportNextEditOutcome } from './next-edit-status-store'

type Item = Monaco.languages.InlineCompletion & {
  hunk: NextEditReplacement
  modelKey: string
  key: string
  surroundings: string
}
type Items = Monaco.languages.InlineCompletions<Item>

const EMPTY: Items = { items: [] }
const COMMIT = 'editor.action.inlineSuggest.commit'
const TRIGGER = 'editor.action.inlineSuggest.trigger'
// Pause on a new line before asking, so scrolling with the arrow keys sends nothing.
const CURSOR_PAUSE_MS = 300
function enabled(): boolean {
  return useAppStore.getState().settings?.aiNextEditEnabled === true
}

function spot(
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

function toItem(
  model: Monaco.editor.ITextModel,
  position: Monaco.Position,
  hunk: NextEditReplacement,
  monaco: typeof Monaco
): Item {
  const cursor = model.getOffsetAt(position)
  const start = model.getPositionAt(hunk.startOffset)
  const end = model.getPositionAt(hunk.endOffset)
  const base = { hunk, modelKey: model.uri.toString(), ...spot(model, position.lineNumber) }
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

/** Cursor-style next-edit suggestions: gray text at the cursor, crossed-out edits elsewhere. */
export function registerAiNextEdit(monaco: typeof Monaco): Monaco.IDisposable {
  const manners = createNextEditManners()
  const recent = createRecentEditsTracker()
  const queues = new Map<string, Queue>()
  let focused: Monaco.editor.ICodeEditor | null = null

  // Why: start before the first keystroke, or the edit that matters most is never seen.
  const trackEdits = (model: Monaco.editor.ITextModel | null): void => {
    const context = model ? getNavigationModelContext(model.uri.toString()) : null
    if (model && context && context.mode !== 'diff') {
      recent.track(model, context.filePath)
    }
  }

  const takeQueued = (model: Monaco.editor.ITextModel): NextEditReplacement | null => {
    const key = model.uri.toString()
    const queue = queues.get(key)
    if (!queue) {
      return null
    }
    if (Date.now() > queue.until) {
      queues.delete(key)
      return null
    }
    const delta = locateHead(model.getValue(), queue)
    if (delta === null) {
      // The user changed that spot; the rest of the reply no longer lines up.
      queues.delete(key)
      return null
    }
    if (delta !== 0) {
      queue.hunks = queue.hunks.map((h) => ({
        ...h,
        startOffset: h.startOffset + delta,
        endOffset: h.endOffset + delta
      }))
    }
    return queue.hunks[0] ?? null
  }

  const provider: Monaco.languages.InlineCompletionsProvider<Items> = {
    displayName: 'AI next edit',
    // Ask only once typing pauses.
    debounceDelayMs: 200,
    async provideInlineCompletions(model, position, _context, token) {
      if (!enabled()) {
        return EMPTY
      }
      const context = getNavigationModelContext(model.uri.toString())
      if (!context || context.mode === 'diff') {
        return EMPTY
      }
      trackEdits(model)
      const queued = takeQueued(model)
      if (queued) {
        return { items: [toItem(model, position, queued, monaco)], enableForwardStability: true }
      }
      const { key, surroundings } = spot(model, position.lineNumber)
      if (!manners.mayAsk() || manners.isRepeat(key, surroundings)) {
        return EMPTY
      }
      const version = model.getVersionId()
      const text = model.getValue()
      const recentEdits = recent.recent()
      const result = await window.api.aiNextEdit.predict({
        worktreeId: context.worktreeId,
        filePath: context.filePath,
        text,
        cursorOffset: model.getOffsetAt(position),
        recentEdits,
        related: relatedOpenFiles(
          monaco,
          model,
          context.worktreeId,
          recentEdits.map((edit) => edit.filePath)
        ),
        slot: model.uri.toString()
      })
      reportNextEditOutcome(result)
      if (result.status !== 'edit' || model.isDisposed()) {
        return EMPTY
      }
      const hunks = splitIntoHunks(text, result.edit)
      // Start at the change nearest the cursor line, then go on down the file and wrap.
      const lineGap = (h: NextEditReplacement): number => {
        const first = model.getPositionAt(h.startOffset).lineNumber
        const last = model.getPositionAt(h.endOffset).lineNumber
        return position.lineNumber < first
          ? first - position.lineNumber
          : Math.max(0, position.lineNumber - last)
      }
      let firstIndex = 0
      hunks.forEach((h, i) => {
        if (lineGap(h) < lineGap(hunks[firstIndex])) {
          firstIndex = i
        }
      })
      const ordered = [...hunks.slice(firstIndex), ...hunks.slice(0, firstIndex)]
      queues.set(model.uri.toString(), buildQueue(text, ordered))
      if (token.isCancellationRequested || model.getVersionId() !== version) {
        // Typing moved on while it was out; keep the paid reply and show it if it still fits.
        if (focused?.getModel() === model && takeQueued(model)) {
          setTimeout(() => focused?.trigger('ai-next-edit', TRIGGER, {}), 0)
        }
        return EMPTY
      }
      return { items: [toItem(model, position, ordered[0], monaco)], enableForwardStability: true }
    },
    handleEndOfLifetime(_completions, item, reason) {
      const queue = queues.get(item.modelKey)
      if (reason.kind === monaco.languages.InlineCompletionEndOfLifeReasonKind.Accepted) {
        manners.accepted()
        const done = queue?.hunks[0]
        if (!queue || !done || done !== item.hunk) {
          return
        }
        queue.hunks.shift()
        queue.anchors.shift()
        queue.leads.shift()
        const delta = done.text.length - (done.endOffset - done.startOffset)
        queue.hunks = queue.hunks.map((h) =>
          h.startOffset >= done.endOffset
            ? { ...h, startOffset: h.startOffset + delta, endOffset: h.endOffset + delta }
            : h
        )
        if (queue.hunks.length === 0) {
          queues.delete(item.modelKey)
          return
        }
        queue.until = Date.now() + QUEUE_TTL_MS
        // Show the next change of the same reply straight away.
        setTimeout(() => focused?.trigger('ai-next-edit', TRIGGER, {}), 0)
        return
      }
      if (reason.kind === monaco.languages.InlineCompletionEndOfLifeReasonKind.Rejected) {
        manners.dismissed(item.key, item.surroundings)
        queues.delete(item.modelKey)
        return
      }
      if (reason.userTypingDisagreed) {
        queues.delete(item.modelKey)
      }
    },
    disposeInlineCompletions() {}
  }

  const editorSubs: Monaco.IDisposable[] = []
  const track = (editor: Monaco.editor.ICodeEditor): void => {
    let lastLine = editor.getPosition()?.lineNumber ?? 0
    let pause: ReturnType<typeof setTimeout> | null = null
    editorSubs.push(
      // Why: Monaco asks only after typing; moving to another line should ask too, like Cursor.
      editor.onDidChangeCursorPosition((event) => {
        if (enabled()) {
          trackEdits(editor.getModel())
        }
        const line = event.position.lineNumber
        if (line === lastLine) {
          return
        }
        lastLine = line
        if (pause) {
          clearTimeout(pause)
        }
        if (!enabled() || event.reason !== monaco.editor.CursorChangeReason.Explicit) {
          return
        }
        pause = setTimeout(() => {
          pause = null
          const selection = editor.getSelection()
          if (
            editor.hasTextFocus() &&
            selection?.isEmpty() &&
            editor.getPosition()?.lineNumber === line
          ) {
            editor.trigger('ai-next-edit', TRIGGER, {})
          }
        }, CURSOR_PAUSE_MS)
      }),
      editor.onDidFocusEditorText(() => {
        focused = editor
        if (enabled()) {
          trackEdits(editor.getModel())
          void window.api.aiNextEdit.warm()
          void refreshNextEditStatus()
        }
      }),
      editor.onDidChangeModel(() => {
        lastLine = editor.getPosition()?.lineNumber ?? 0
        if (enabled() && editor.hasTextFocus()) {
          trackEdits(editor.getModel())
        }
      }),
      editor.onDidDispose(() => {
        if (pause) {
          clearTimeout(pause)
        }
        if (focused === editor) {
          focused = null
        }
      })
    )
  }
  monaco.editor.getEditors().forEach(track)
  const createSub = monaco.editor.onDidCreateEditor(track)
  const providerSub = monaco.languages.registerInlineCompletionsProvider(
    { pattern: '**' },
    provider
  )
  // Why: Monaco indents instead of accepting while the cursor is in leading whitespace.
  const tabRule = monaco.editor.addKeybindingRule({
    keybinding: monaco.KeyCode.Tab,
    command: COMMIT,
    when: 'inlineSuggestionVisible && !editorHasSelection && !suggestWidgetVisible && !editorTabMovesFocus && !hoverFocused'
  })

  return {
    dispose: () => {
      createSub.dispose()
      editorSubs.forEach((sub) => sub.dispose())
      providerSub.dispose()
      tabRule.dispose()
      recent.dispose()
    }
  }
}

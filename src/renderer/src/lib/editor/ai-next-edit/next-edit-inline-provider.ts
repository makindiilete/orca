import type * as Monaco from 'monaco-editor'
import { useAppStore } from '@/store/index'
import { getNavigationModelContext } from '../navigation/monaco-navigation-context'
import type { NextEditReplacement } from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'
import { splitIntoHunks } from '../../../../../shared/editor/ai-next-edit/next-edit-hunks'
import { createNextEditManners } from './next-edit-manners'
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

function enabled(): boolean {
  return useAppStore.getState().settings?.aiNextEditEnabled === true
}

/** The rest of one model reply, waiting for the next Tab. Offsets are kept current. */
type Queue = { hunks: NextEditReplacement[]; oldTexts: string[] }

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

  const takeQueued = (model: Monaco.editor.ITextModel): NextEditReplacement | null => {
    const queue = queues.get(model.uri.toString())
    const hunk = queue?.hunks[0]
    if (!queue || !hunk) {
      return null
    }
    const valid =
      hunk.endOffset <= model.getValueLength() &&
      model.getValue().slice(hunk.startOffset, hunk.endOffset) === queue.oldTexts[0]
    if (valid) {
      return hunk
    }
    // The user changed that spot; the rest of the reply no longer lines up.
    queues.delete(model.uri.toString())
    return null
  }

  const provider: Monaco.languages.InlineCompletionsProvider<Items> = {
    displayName: 'AI next edit',
    // Ask only once typing pauses.
    debounceDelayMs: 250,
    async provideInlineCompletions(model, position, _context, token) {
      if (!enabled()) {
        return EMPTY
      }
      const context = getNavigationModelContext(model.uri.toString())
      if (!context || context.mode === 'diff') {
        return EMPTY
      }
      recent.track(model, context.filePath)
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
      if (result.status !== 'edit' || token.isCancellationRequested) {
        return EMPTY
      }
      if (model.getVersionId() !== version) {
        return EMPTY
      }
      const cursor = model.getOffsetAt(position)
      const hunks = splitIntoHunks(text, result.edit)
      // Start at the first change at or after the cursor, then the earlier ones.
      const firstIndex = Math.max(
        0,
        hunks.findIndex((h) => h.endOffset >= cursor)
      )
      const ordered = [...hunks.slice(firstIndex), ...hunks.slice(0, firstIndex)]
      queues.set(model.uri.toString(), {
        hunks: ordered,
        oldTexts: ordered.map((h) => text.slice(h.startOffset, h.endOffset))
      })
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
        queue.oldTexts.shift()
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
    editorSubs.push(
      editor.onDidFocusEditorText(() => {
        focused = editor
        if (enabled()) {
          void window.api.aiNextEdit.warm()
          void refreshNextEditStatus()
        }
      }),
      editor.onDidDispose(() => {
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

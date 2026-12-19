import type * as Monaco from 'monaco-editor'
import type { NextEditRelatedFile } from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'
import { getNavigationModelContext } from '../navigation/monaco-navigation-context'

const MAX_FILES = 3
const MAX_CHARS_PER_FILE = 3_000
// Lines that name things other files use: imports, exports, declarations, members.
const OUTLINE_LINE =
  /^\s*(import|export|from|class|interface|type|enum|function|def|fn|pub|struct|impl|const|let|var|async|public|private|protected|readonly|static|@\w+)\b|^\s*[\w$]+\s*\(.*\)\s*[:{]/

/** Outline of the user's other open files in the same project, recently edited ones first. */
export function relatedOpenFiles(
  monaco: typeof Monaco,
  current: Monaco.editor.ITextModel,
  worktreeId: string,
  recentlyEdited: string[]
): NextEditRelatedFile[] {
  const rank = (filePath: string): number => {
    const index = recentlyEdited.lastIndexOf(filePath)
    return index === -1 ? -1 : index
  }
  const candidates = monaco.editor
    .getModels()
    .filter((model) => model !== current && !model.isDisposed())
    .map((model) => ({ model, context: getNavigationModelContext(model.uri.toString()) }))
    .filter(
      (
        entry
      ): entry is { model: Monaco.editor.ITextModel; context: NonNullable<typeof entry.context> } =>
        !!entry.context && entry.context.worktreeId === worktreeId && entry.context.mode !== 'diff'
    )
    .sort((a, b) => rank(b.context.filePath) - rank(a.context.filePath))
  const files: NextEditRelatedFile[] = []
  const seen = new Set<string>()
  for (const { model, context } of candidates) {
    if (files.length >= MAX_FILES || seen.has(context.filePath)) {
      continue
    }
    seen.add(context.filePath)
    let text = ''
    for (const line of model.getLinesContent()) {
      if (!OUTLINE_LINE.test(line)) {
        continue
      }
      if (text.length + line.length > MAX_CHARS_PER_FILE) {
        break
      }
      text += `${line}\n`
    }
    if (text) {
      files.push({ filePath: context.filePath, text })
    }
  }
  return files
}

import type * as Monaco from 'monaco-editor'
import { typescript as monacoTS } from 'monaco-editor'
import { readyTsServiceDocument } from './ts-service-client'
import { onTsServiceStatusesChanged } from './ts-service-status-store'

/**
 * Monaco's one-file worker would mix its guesses into the server's list, so its completions
 * and signature help are off while the focused editor's project has a running server.
 */
export function registerWorkerCompletionsSwitch(monaco: typeof Monaco): Monaco.IDisposable {
  let focused: Monaco.editor.ICodeEditor | null = null
  let workerOn = true
  const apply = (): void => {
    const model = focused?.getModel()
    const next = !(model && readyTsServiceDocument(model))
    if (next === workerOn) {
      return
    }
    workerOn = next
    for (const defaults of [monacoTS.typescriptDefaults, monacoTS.javascriptDefaults]) {
      defaults.setModeConfiguration({
        ...defaults.modeConfiguration,
        completionItems: next,
        signatureHelp: next
      })
    }
  }
  const editorSubs: Monaco.IDisposable[] = []
  const track = (editor: Monaco.editor.ICodeEditor): void => {
    editorSubs.push(
      editor.onDidFocusEditorText(() => {
        focused = editor
        apply()
      }),
      editor.onDidChangeModel(() => {
        if (focused === editor) {
          apply()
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
  const offStatuses = onTsServiceStatusesChanged(apply)
  return {
    dispose: () => {
      createSub.dispose()
      offStatuses()
      editorSubs.forEach((sub) => sub.dispose())
    }
  }
}

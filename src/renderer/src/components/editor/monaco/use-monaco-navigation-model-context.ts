import { useEffect } from 'react'
import type { editor } from 'monaco-editor'
import { registerNavigationModelContext } from '@/lib/editor/navigation/monaco-code-navigation'
import { attachTsServiceDocument } from '@/lib/editor/ts-language-service/ts-service-documents'

/** Keeps navigation context and the TypeScript language server bound to the mounted editor's active model. */
export function useMonacoNavigationModelContext(params: {
  mountedEditor: editor.IStandaloneCodeEditor | null
  modelUri: string
  worktreeId: string | undefined
  filePath: string
  relativePath: string
}): void {
  const { mountedEditor, modelUri, worktreeId, filePath, relativePath } = params
  useEffect(() => {
    if (!mountedEditor || !worktreeId) {
      return
    }
    const registerCurrent = (): (() => void) => {
      const model = mountedEditor.getModel()
      if (!model) {
        return () => {}
      }
      const unregisterContext = registerNavigationModelContext(model.uri.toString(), {
        worktreeId,
        filePath,
        relativePath
      })
      const detachTsService = attachTsServiceDocument(model, worktreeId, filePath)
      return () => {
        unregisterContext()
        detachTsService()
      }
    }
    let unregister = registerCurrent()
    const modelSub = mountedEditor.onDidChangeModel(() => {
      unregister()
      unregister = registerCurrent()
    })
    return () => {
      modelSub.dispose()
      unregister()
    }
  }, [mountedEditor, modelUri, worktreeId, filePath, relativePath])
}

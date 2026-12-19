import { useAppStore } from '@/store/index'
import { areEditorPreviewTabsEnabled } from '@/store/slices/editor/tabs/editor-preview-tab-setting'
import type { TreeNode } from '../tree/file-explorer-types'

const KEYBOARD_PREVIEW_DELAY_MS = 120

/** Opens the file the arrow keys land on; a held key only opens the row it stops on. */
export function createKeyboardPreviewScheduler(
  getSelectedPath: () => string | null,
  open: (node: TreeNode) => void
): { schedule: (node: TreeNode) => void; cancel: () => void } {
  let timer = 0
  const cancel = (): void => window.clearTimeout(timer)
  const schedule = (node: TreeNode): void => {
    cancel()
    // Without preview tabs every arrow press would leave a permanent tab behind.
    if (!areEditorPreviewTabsEnabled(useAppStore.getState())) {
      return
    }
    timer = window.setTimeout(() => {
      if (getSelectedPath() === node.path) {
        open(node)
      }
    }, KEYBOARD_PREVIEW_DELAY_MS)
  }
  return { schedule, cancel }
}

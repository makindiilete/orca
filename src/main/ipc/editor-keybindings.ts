import { watch, type FSWatcher } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow, ipcMain } from 'electron'
import type { EditorKeybindingsFile } from '../../shared/editor/editor-keybindings-types'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'

const FILE_NAME = 'editor-keybindings.json'
const RELOAD_DELAY_MS = 150

function filePath(): string {
  return join(homedir(), '.orca', FILE_NAME)
}

async function readEditorKeybindings(): Promise<EditorKeybindingsFile> {
  const path = filePath()
  const text = await readFile(path, 'utf8').catch(() => null)
  return { path, text: text?.replace(/^\uFEFF/, '') ?? null }
}

let watcher: FSWatcher | null = null
let reloadTimer: ReturnType<typeof setTimeout> | null = null

function broadcast(file: EditorKeybindingsFile): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('editorKeybindings:changed', file)
    }
  }
}

// Watch the folder, not the file: many editors save by replacing the file.
function startWatching(): void {
  if (watcher) {
    return
  }
  try {
    watcher = watch(join(homedir(), '.orca'), (_event, name) => {
      if (name !== FILE_NAME) {
        return
      }
      if (reloadTimer) {
        clearTimeout(reloadTimer)
      }
      reloadTimer = setTimeout(() => {
        reloadTimer = null
        void readEditorKeybindings().then(broadcast)
      }, RELOAD_DELAY_MS)
    })
    watcher.on('error', () => {
      watcher?.close()
      watcher = null
    })
  } catch {
    watcher = null
  }
}

export function registerEditorKeybindingsHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('editorKeybindings:read', () => {
    startWatching()
    return readEditorKeybindings()
  })
}

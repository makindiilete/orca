import type * as Monaco from 'monaco-editor'
import type { EditorKeybindingsFile } from '../../../../../shared/editor/editor-keybindings-types'
import {
  parseVsCodeKeybindings,
  type VsCodeEditorRule,
  type VsCodeKeyPress
} from './parse-vscode-keybindings'

type MonacoApi = typeof Monaco

function isKeyCodeName(monaco: MonacoApi, key: string): key is keyof typeof Monaco.KeyCode {
  return key in monaco.KeyCode
}

function encodePress(monaco: MonacoApi, press: VsCodeKeyPress): number | null {
  if (!isKeyCodeName(monaco, press.key)) {
    return null
  }
  const { KeyMod } = monaco
  return (
    monaco.KeyCode[press.key] |
    (press.ctrlCmd ? KeyMod.CtrlCmd : 0) |
    (press.winCtrl ? KeyMod.WinCtrl : 0) |
    (press.shift ? KeyMod.Shift : 0) |
    (press.alt ? KeyMod.Alt : 0)
  )
}

function toMonacoRule(
  monaco: MonacoApi,
  rule: VsCodeEditorRule
): Monaco.editor.IKeybindingRule | null {
  const [first, second] = rule.presses
  const firstCode = encodePress(monaco, first)
  const secondCode = second ? encodePress(monaco, second) : 0
  if (firstCode === null || secondCode === null) {
    return null
  }
  return {
    keybinding: second ? monaco.KeyMod.chord(firstCode, secondCode) : firstCode,
    command: rule.command,
    when: rule.when,
    commandArgs: rule.args
  }
}

let applied: Monaco.IDisposable | null = null
let started = false

function apply(monaco: MonacoApi, file: EditorKeybindingsFile): void {
  applied?.dispose()
  applied = null
  if (file.text === null) {
    return
  }
  const isMac = navigator.userAgent.includes('Mac')
  const parsed = parseVsCodeKeybindings(file.text, isMac)
  if (parsed.error) {
    console.warn(`[editor-keybindings] ${file.path}: ${parsed.error}`)
    return
  }
  const rules = parsed.rules.flatMap((rule) => toMonacoRule(monaco, rule) ?? [])
  applied = monaco.editor.addKeybindingRules(rules)
}

/** Applies ~/.orca/editor-keybindings.json (VS Code format) to every Monaco editor, live. */
export function installEditorKeybindings(monaco: MonacoApi): void {
  if (started || !window.api?.editorKeybindings) {
    return
  }
  started = true
  window.api.editorKeybindings.onChanged((file) => apply(monaco, file))
  void window.api.editorKeybindings
    .read()
    .then((file) => apply(monaco, file))
    .catch((error: unknown) => console.warn('[editor-keybindings] read failed', error))
}

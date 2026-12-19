import { describe, expect, it } from 'vitest'
import { parseVsCodeKeybindings } from './parse-vscode-keybindings'

const FILE = `// VS Code keybindings
[
  { "key": "ctrl+d", "command": "editor.action.copyLinesDownAction", "when": "editorTextFocus && !editorReadonly" },
  { "key": "ctrl+d", "command": "-deleteRight", "when": "textInputFocus" },
  { "key": "shift+alt+up", "command": "editor.action.moveLinesUpAction" },
  { "key": "ctrl+shift+/", "command": "editor.action.blockComment" },
  { "key": "cmd+k cmd+f", "command": "-editor.action.formatSelection" },
  { "key": "ctrl+p", "command": "workbench.action.toggleSidebarVisibility" },
  { "key": "shift shift", "command": "editor.action.quickCommand" },
  { "key": "ctrl+enter", "command": "workbench.action.terminal.sendSequence", "args": { "text": "x" } },
]`

describe('parseVsCodeKeybindings', () => {
  it('keeps editor rules, maps Control vs Command per platform, and skips the rest', () => {
    const mac = parseVsCodeKeybindings(FILE, true)
    expect(mac.error).toBeUndefined()
    expect(mac.skipped).toBe(3)
    expect(mac.rules).toEqual([
      {
        presses: [{ key: 'KeyD', ctrlCmd: false, winCtrl: true, shift: false, alt: false }],
        command: 'editor.action.copyLinesDownAction',
        when: 'editorTextFocus && !editorReadonly'
      },
      {
        presses: [{ key: 'KeyD', ctrlCmd: false, winCtrl: true, shift: false, alt: false }],
        command: '-deleteRight',
        when: 'textInputFocus'
      },
      {
        presses: [{ key: 'UpArrow', ctrlCmd: false, winCtrl: false, shift: true, alt: true }],
        command: 'editor.action.moveLinesUpAction'
      },
      {
        presses: [{ key: 'Slash', ctrlCmd: false, winCtrl: true, shift: true, alt: false }],
        command: 'editor.action.blockComment'
      },
      {
        presses: [
          { key: 'KeyK', ctrlCmd: true, winCtrl: false, shift: false, alt: false },
          { key: 'KeyF', ctrlCmd: true, winCtrl: false, shift: false, alt: false }
        ],
        command: '-editor.action.formatSelection'
      }
    ])
    const linux = parseVsCodeKeybindings(FILE, false)
    expect(linux.rules[0]?.presses[0]).toEqual({
      key: 'KeyD',
      ctrlCmd: true,
      winCtrl: false,
      shift: false,
      alt: false
    })
  })

  it('reports a file that is not a VS Code list', () => {
    expect(parseVsCodeKeybindings('{ "version": 1 }', true).error).toBe('not-a-list')
    expect(parseVsCodeKeybindings('[ { "key": ', true).error).toBe('invalid-json')
  })
})

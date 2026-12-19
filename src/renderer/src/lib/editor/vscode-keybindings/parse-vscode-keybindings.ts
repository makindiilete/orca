import { parse as parseJsonc, type ParseError } from 'jsonc-parser'

export type VsCodeKeyPress = {
  /** Monaco KeyCode enum member name, e.g. 'KeyD', 'UpArrow', 'Slash'. */
  key: string
  ctrlCmd: boolean
  winCtrl: boolean
  shift: boolean
  alt: boolean
}

export type VsCodeEditorRule = {
  presses: [VsCodeKeyPress] | [VsCodeKeyPress, VsCodeKeyPress]
  /** A leading '-' removes that default binding, as in VS Code. */
  command: string
  when?: string
  args?: unknown
}

export type VsCodeKeybindingsParse = {
  rules: VsCodeEditorRule[]
  /** Lines for other parts of VS Code (workbench, terminal) or keys Monaco cannot express. */
  skipped: number
  /** Set when the file is not a VS Code keybindings array. */
  error?: 'invalid-json' | 'not-a-list'
}

const NAMED_KEYS: Record<string, string> = {
  up: 'UpArrow',
  down: 'DownArrow',
  left: 'LeftArrow',
  right: 'RightArrow',
  enter: 'Enter',
  tab: 'Tab',
  escape: 'Escape',
  esc: 'Escape',
  space: 'Space',
  backspace: 'Backspace',
  delete: 'Delete',
  insert: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  '`': 'Backquote',
  '-': 'Minus',
  '=': 'Equal',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '\\': 'Backslash',
  ';': 'Semicolon',
  "'": 'Quote',
  ',': 'Comma',
  '.': 'Period',
  '/': 'Slash'
}

// Monaco's own core commands; everything else must be an editor action id.
const CORE_COMMANDS = new Set([
  'undo',
  'redo',
  'deleteLeft',
  'deleteRight',
  'deleteWordLeft',
  'deleteWordRight',
  'tab',
  'outdent',
  'expandLineSelection',
  'removeSecondaryCursors'
])

export function isMonacoCommand(command: string): boolean {
  const id = command.startsWith('-') ? command.slice(1) : command
  return (
    id.startsWith('editor.') ||
    id.startsWith('actions.') ||
    id.startsWith('cursor') ||
    CORE_COMMANDS.has(id)
  )
}

function keyName(token: string): string | null {
  if (/^[a-z]$/.test(token)) {
    return `Key${token.toUpperCase()}`
  }
  if (/^[0-9]$/.test(token)) {
    return `Digit${token}`
  }
  if (/^f([1-9]|1[0-9])$/.test(token)) {
    return token.toUpperCase()
  }
  return NAMED_KEYS[token] ?? null
}

/** One press such as "ctrl+shift+/". On macOS ctrl is the Control key and cmd is Command. */
export function parseKeyPress(text: string, isMac: boolean): VsCodeKeyPress | null {
  const tokens = text.toLowerCase().split('+')
  const press: VsCodeKeyPress = {
    key: '',
    ctrlCmd: false,
    winCtrl: false,
    shift: false,
    alt: false
  }
  for (const [index, token] of tokens.entries()) {
    const last = index === tokens.length - 1
    if (token === 'shift' && !last) {
      press.shift = true
    } else if ((token === 'alt' || token === 'option') && !last) {
      press.alt = true
    } else if (token === 'ctrl' && !last) {
      press[isMac ? 'winCtrl' : 'ctrlCmd'] = true
    } else if ((token === 'cmd' || token === 'meta' || token === 'win') && !last) {
      press[isMac ? 'ctrlCmd' : 'winCtrl'] = true
    } else if (last) {
      const name = keyName(token)
      if (!name) {
        return null
      }
      press.key = name
    } else {
      return null
    }
  }
  return press.key ? press : null
}

function field(entry: object, name: string): unknown {
  return name in entry ? Reflect.get(entry, name) : undefined
}

function toRule(entry: unknown, isMac: boolean): VsCodeEditorRule | null {
  if (!entry || typeof entry !== 'object') {
    return null
  }
  const key = field(entry, 'key')
  const command = field(entry, 'command')
  const when = field(entry, 'when')
  const args = field(entry, 'args')
  if (typeof key !== 'string' || typeof command !== 'string' || !isMonacoCommand(command)) {
    return null
  }
  const [first, second, ...rest] = key.trim().split(/\s+/)
  const firstPress = first ? parseKeyPress(first, isMac) : null
  const secondPress = second === undefined ? undefined : parseKeyPress(second, isMac)
  if (!firstPress || secondPress === null || rest.length > 0) {
    return null
  }
  return {
    presses: secondPress ? [firstPress, secondPress] : [firstPress],
    command,
    ...(typeof when === 'string' ? { when } : {}),
    ...(args === undefined ? {} : { args })
  }
}

/** Reads a VS Code keybindings.json (comments allowed) and keeps the rules Monaco's editor can run. */
export function parseVsCodeKeybindings(text: string, isMac: boolean): VsCodeKeybindingsParse {
  const errors: ParseError[] = []
  const parsed: unknown = parseJsonc(text, errors, { allowTrailingComma: true })
  if (errors.length > 0 || !Array.isArray(parsed)) {
    return { rules: [], skipped: 0, error: errors.length > 0 ? 'invalid-json' : 'not-a-list' }
  }
  const rules: VsCodeEditorRule[] = []
  for (const entry of parsed) {
    const rule = toRule(entry, isMac)
    if (rule) {
      rules.push(rule)
    }
  }
  return { rules, skipped: parsed.length - rules.length }
}

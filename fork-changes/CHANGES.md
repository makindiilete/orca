# Fork changes

Everything this fork (`makindiilete/orca`) adds on top of upstream `stablyai/orca`, kept so it can be offered upstream or released one day. Newest first. Screenshots come from seeded test projects run in hidden e2e checks, never from real work.

Each entry: what it does, why, the commits, how it was proved, and anything left open.

---

## 6. AI next-edit engine (in progress, no UI yet)

**Branch:** `feat/ai-next-edit-provider` · **Commit:** `84c2f41ef37`

**What:** the main-process half of Cursor-style "Tab Tab Tab" suggestions. Given the open file, the cursor and recent edits, it asks Claude Haiku 5.5 for the most likely next edit and returns one replacement. Nothing in the editor uses it yet.

**Why:** you asked for AI next-edit prediction like Cursor's. A test run (piece 0) found Haiku got 19 of 20 Nest.js edits right, at about 1 s per suggestion and about $0.0001 each.

**Details:**

- One global switch (`aiNextEditEnabled`), off by default, plus a daily USD cap (`aiNextEditDailyCapUsd`, default $1) that this machine enforces. Cancelled requests count toward the cap too.
- It waits 300 ms after the last request, and a newer request from the same editor cancels the older one at once.
- `.env*`, keys and other secret files, and files Git ignores, are never sent.
- Credentials: an optional saved key (encrypted like Orca's other API keys), otherwise the SDK's own lookup (`ANTHROPIC_API_KEY`, then the `ant auth login` sign-in).
- The model sits behind a small provider interface, so a faster model can replace it later.

**Proved:** one parser test (a reply always turns into the right edit and never cuts an emoji in half; it fails when that guard is removed). A script ran the real engine against Haiku and checked six cases: an edit back (`getUsers` → `findAll`), an older request superseded by a newer one, a cancel mid-request, a $0 cap, the switch off, and a `.env.local` file blocked. Warm requests take 0.7–0.8 s; the first one takes 1.3–4.7 s.

**Open:** the editor UI (pieces 2–5).

---

## 5. Image previews stay on screen (fix)

**Branch:** `feat/explorer-arrow-preview` · **Commit:** `9782c05226b`

**What:** opening one image after another in the preview tab, by click or by arrow key, now shows each image. Before, the first image showed and every later one fell back to the last normal tab (for example a `.md` file), so arrowing through a folder of PNGs seemed to do nothing.

**Why:** an upstream bug, not caused by entry 4. Replacing an image preview reaches the window as two updates. Main's update still names the old normal tab as selected, so the window showed that file. The follow-up activation selected the new image in its group but never updated the visible file. Text files hid the bug because the code editor re-selects its file when it mounts.

**Details:** `activateTab` has a new opt-in `syncSurface` flag that also sets the visible file when the tab's workspace is active. Only the "select the tab main just drew" step of opening an editor tab uses it.

**Proved:** hidden e2e. Arrowing through `01-1.png → 01-2.png → 01-3.png → .md` shows each file, and mouse clicks from one PNG to the next keep the clicked one. It failed the same way before the fix (`Received: "03-snapshot.md"`). Text-file arrow and click checks still pass.

![Image previews](screenshots/arrow-preview-images.png)

---

## 4. Arrow keys open files in the preview tab (explorer)

**Branch:** `feat/explorer-arrow-preview` · **Commit:** `5228fd48ad9`

**What:** click a file in the explorer, then press Up/Down (or Home/End/PageUp/PageDown). Each file you land on opens in the preview tab, replacing the last one, like WebStorm. Focus stays in the file list, so the next arrow keeps moving. Double-click or edit a file to keep it as a normal tab.

**Why:** browsing a folder needed a click on every file.

**Details:**

- Uses Orca's existing preview tabs (Settings → General, on by default). With preview tabs off, arrows only move the highlight, because each press would otherwise leave a new tab behind.
- Shift+arrow (range select) and symlinks don't open anything. Symlink targets are only resolved on an explicit open.
- A held arrow key opens only the file it stops on (120 ms delay).
- A newly shown editor used to take focus whenever no focus request existed. It now leaves focus on a file-list row. A click or Enter still focuses the editor.

**Proved:** hidden e2e with six files: each Down/Up swaps the single preview tab and focus stays in the tree, a fast burst lands on the last file, Shift+Up opens nothing, and a click still focuses the editor.

![Arrow preview](screenshots/arrow-preview.png)

---

## 3. Cmd+hover underlines symbols from other files

**Branch:** `feat/editor-vscode-keybindings` · **Commit:** `7a0fcdcc44e`

**What:** hold Cmd and hover an imported symbol: it turns blue, gets underlined and shows a preview of its definition, like VS Code, WebStorm and Devin. Cmd+click already opened the other file.

**Why:** the hover lookup only answered from symbols in the open file, so imported names never got the underline.

**Details:** the hover now falls back to the same full lookup the click uses. Monaco cancels it when the mouse moves to another word.

**Proved:** hidden e2e on a Nest.js sample: underline present (blue, `underline`) with the TS server off and on. Cmd+click still opens `logger.service.ts`.

![Cmd+hover](screenshots/cmd-hover-ts-off.png)
![Cmd+click result](screenshots/cmd-click-ts-off.png)

---

## 2. VS Code editor keybindings from `~/.orca/editor-keybindings.json`

**Branch:** `feat/editor-vscode-keybindings` · **Commits:** `2021fbe677f`, `1c46b26475e`

**What:** paste a VS Code `keybindings.json` array into `~/.orca/editor-keybindings.json`. Its editor commands apply to Orca's code editor and reload when the file is saved: copy line down, delete line, move line, line and block comments, cut/copy/paste, undo, select all, find, chords, and `-command` removals.

**Why:** to keep the same shortcuts across IDEs. Orca's own `~/.orca/keybindings.json` uses a different format and only covers app actions.

**Details:**

- Only editor commands (`editor.*`, `actions.*`, `cursor*` and core ones such as `undo`) are applied. Workbench, terminal and `shift shift` entries are skipped.
- VS Code `ctrl`/`cmd` map correctly on macOS, Linux and Windows.
- A bad file is reported in the console as `invalid-json` or `not-a-list` and changes nothing.

**Proved:** a parser unit test (Mac and Linux mapping, chords, removals, skipped entries, errors), and a hidden e2e pressing 10 shortcuts plus live reload. App shortcuts can't be pressed in hidden e2e, so they were checked through Orca's shortcut matcher.

![Editor keybindings](screenshots/editor-keybindings.png)

---

## 1. TypeScript language server help in the editor (no AI)

**Branches:** `feat/ts-language-service` → `-ipc` → `-ui` → `-hover` → `-completions` → `-inlay-hints` → `-polish`

**Commits:** `96d6af38b0b`, `b65dba2f513`, `ff490c6661f`, `14ce8e25ab2`, `735e9867a68`, `ae375fb33bb`, `48c1e61c771`, `ccfa0c8abcc`, `0d2dca4edcd`

**What:** real TypeScript help for TS/JS projects, from the project's own `node_modules/typescript` (what VS Code does):

- hover with real and inferred types
- error squiggles
- quick fixes such as "Add import from …"
- project-aware completions with auto-import
- gray inlay type hints

**Why:** Monaco's built-in worker sees one file at a time, so upstream turned its hovers and errors off. Upstream has this on hold because of RAM (stablyai/orca#14872).

**Details:**

- **Off by default, per project.** A "TS" item in the status bar (and the editor's "…" menu) turns a project's server on or off and shows its live RAM.
- Turning one on while others run opens a dialog listing each running server's RAM, with "Turn on anyway", "Turn off the others" or "Cancel". Nothing stops without asking.
- Turning it off frees the RAM immediately. Projects you left on restart when you next open one of their files.
- The project root is the nearest `tsconfig`/`jsconfig` above the open file, so a workspace that is a parent folder still works.
- Without TypeScript, on remote/SSH hosts, or while the server is starting, you get today's tree-sitter hover.
- Strings are in all 11 locales.

**Proved:** spike script against a Nest.js sample, a state-machine unit test, and CDP screenshots in light and dark mode for each feature.

![Switch on with RAM](screenshots/dark-4-on-mb.png)
![Warning dialog](screenshots/dark-2-warning.png)
![Hover](screenshots/dark-8-hover.png)
![Error squiggle](screenshots/dark-7-diagnostic.png)
![Quick fix](screenshots/dark-10-quickfix.png)
![Auto-import completions](screenshots/dark-12-autoimport-list.png)
![Inlay hints](screenshots/dark-13-inlay-hints.png)
![Project in a parent folder](screenshots/parent-folder.png)

---

## Keeping this file current

For every new fork change, add an entry at the top with its branch, commits, what, why, proof and screenshots (seeded data only), in the same commit series as the change.

# Fork changes

Everything this fork (`makindiilete/orca`) adds on top of upstream `stablyai/orca`, kept so it can be offered upstream or released one day. Newest first. Screenshots come from seeded test projects run in hidden e2e checks, never from real work.

Each entry: what it does, why, the commits, how it was proved, and anything left open.

---

## 7. Go to file skips git-ignored folders (dist, node_modules)

**Branch:** `feat/quick-open-skip-ignored`

**What:** Go to file (Cmd+P) no longer lists files Git ignores, such as `dist/` and `node_modules/`, like VS Code. The Files tree still follows Settings → Appearance → "Show Git-ignored files", so `dist` stays visible there.

**Why:** one setting, on by default, drove both the tree and Go to file. On a small Nest.js project that put 13,647 `dist` and `node_modules` files into Go to file next to 246 real ones, and `dist/user/dto/create-user.dto.d.ts` came above `src/user/dto/create-user.dto.ts`.

**Details:** Go to file always asks for the listing without ignored files, locally and on remote hosts. Ignored files you may still want, such as `.env`, are also left out, as in VS Code; open them from the tree. In a plain folder that is not a Git repo, `.gitignore` has no effect (ripgrep reads it only inside a repo), the same as before.

**Proved:** ripgrep with Orca's two argument sets on the Nest.js project: 13,647 ignored files with the ignored pass, 0 without. Hidden e2e on a seeded repo with ignored `dist/` and `node_modules/` copies of `create-user.dto`: Go to file shows only `src/user/dto/create-user.dto.ts` while the tree setting is on.

![Go to file skips ignored folders](screenshots/quick-open-skips-ignored.png)

---

## 6. AI next edit ("Tab Tab Tab", like Cursor)

**Branches:** `feat/ai-next-edit-provider` → `feat/ai-next-edit-ui` · **Commits:** `84c2f41ef37` (engine), `cdfde4fb81d` (context filter, hunks), `3b665b78896` (editor), `81754fd3733` (switch, status item, settings)

**What:** while you type, Claude Haiku 5.5 guesses your next edit. A guess on the cursor line shows as gray ghost text; a guess elsewhere shows as a crossed-out edit with a jump arrow. Tab accepts, and if the guess had several parts, the next part shows at once. Esc dismisses. A status-bar item ("AI · $0.04 / $1.00") opens a small panel with the switch and today's spend. Settings → Editor has the switch, the daily limit and an optional saved key.

**Why:** you asked for AI next-edit prediction like Cursor's. A test run (piece 0) found Haiku got 19 of 20 Nest.js edits right, at under 1 s and about $0.0001 per suggestion.

**Details:**

- One global switch (`aiNextEditEnabled`), off by default, plus a daily USD limit (`aiNextEditDailyCapUsd`, default $1) that this machine enforces.
- When it asks: at a typing pause (200 ms), and when you move the cursor to another line and stay there for 300 ms. Monaco by itself asks only after typing.
- Speed: Haiku replies with only the changed lines (structured JSON output), not the whole region. That takes about 1–2 s from your last keystroke instead of 3–4 s, at about $0.0003 a guess. A request already sent is allowed to finish, and its answer is still shown if it fits the code you have typed since.
- Edit history starts when the editor gets focus or the cursor moves, so your first edit is in the prompt. Before this fix it was missed, and Haiku sometimes "fixed" your edit back.
- A leftover part of a guess is used only for the Tab right after an accept, or for a late answer, for 5 s. Before this fix, an old guess could block every new one.
- A late answer is shown only if its whole line is unchanged since it was asked for. Before this fix, a guess asked for at `@MinL` could show after you had typed `@MinLength()` and, if accepted, leave `@MinLength(2)@MinLength()`, which then cost another guess to clean up.
- Usage stats: the status panel shows, for today, 7 days and 30 days, how many guesses you paid for, how many were shown, how many you accepted, the keystrokes they saved and what they cost, plus what an average coding day and a 22-working-day month cost at your rate. The counts are kept on this machine (60 days) as each event happens; showing them never calls the API. Keystrokes saved = characters the accepted change deletes plus characters it types, ignoring the parts that stay the same.
- Manners: it never asks again at a spot you dismissed until the code there changes or 2 minutes pass. After 3 dismissals in a row it stays quiet for 20 s. Typing over a guess that doesn't match hides it. Tab indents as usual when no guess is shown.
- Tab works even when the cursor sits in leading whitespace. Monaco's own Tab rule skips that case, so a keybinding rule takes it over while a guess is visible.
- Context: about 30 lines each side of the cursor, your last 5 edits (in any file) and outlines of up to 3 related open files. That is how follow-ups work across files: rename a method in one file, open the file that calls it, and the matching edit is suggested there. There is no automatic jump to the other file.
- Privacy: `.env*`, keys and other secret files, and files Git ignores, are never sent, not even as related files or recent edits. Files are named by their path inside the project, so your home folder never leaves the machine.
- Credentials: an optional saved key (encrypted like Orca's other API keys), otherwise `ANTHROPIC_API_KEY` or the `ant auth login` sign-in. Without either, the status item says "Sign in needed".
- The status item shows only while a code file is the active tab, not on diffs.

**Proved:** a hidden e2e run in a seeded Nest.js project with real Haiku calls. With the cursor in the leading whitespace of an empty line in `create()`, Haiku suggested `this.users.push(user); return user;` and Tab inserted it. After Esc, triggering at the same spot again made no new request (spend unchanged at $0.0001114). The status panel and the settings group render. Without a sign-in, the status item says "Sign in needed". One round-trip test proves the hunk splitter; it fails when an offset bug is planted.

A second hidden run replays the `id: string` → `number` change in a copy of `user.service.ts`. After line 7 it suggests line 17, then line 22, then line 40. Clicking line 54 suggests the `.toString()` fix on line 53, Tab applies it, and the `Number(id)` fix on line 66 shows at once. One parser test covers the reply format: nearest copy wins, misses and no-ops are skipped, and bad JSON is rejected.

![Ghost text](screenshots/ai-next-edit-ghost.png)
![Status panel](screenshots/ai-next-edit-status.png)
![Settings](screenshots/ai-next-edit-settings.png)

**Open:** no automatic jump to edits in other files (you open the file and the guess appears). Remote (SSH) worktrees get suggestions too, but Git-ignore checks run only for local repos, so on remote hosts only the secret-file rule applies.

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

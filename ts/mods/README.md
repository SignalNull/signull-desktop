# ts/mods

All SigNull additions live in this folder. Signal's own files contain only
short hook lines marked with `// MOD HOOK` (`git grep "MOD HOOK"`). The current
list is generated into `core/hooks.generated.std.ts` by
`node scripts/list-mod-hooks.mjs`. The goal is that every new Signal release
can be adopted with a rebase that touches as few lines as possible.

## Architecture

| File                                      | Purpose                                                                                                                |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `main.main.ts`, `renderer.sandbox.ts`     | Lists of main-process and window mods                                                                                  |
| `runner.std.ts`                           | Starts each mod in isolation; a failing mod is disabled and logged while the app keeps running                         |
| `profile.main.ts`                         | `--profile=<name>` support with a separate data folder; must be the first import                                       |
| `settings.main.ts`, `settings.sandbox.ts` | Shared `mods.json` settings store and `mods:*` IPC helpers                                                             |
| `registry.dom.ts`                         | `registerModSection` for side-panel and settings-page sections                                                         |
| `drawer/`                                 | Accounts and mods side panel and the full settings page                                                                |
| `theme.std.ts`, `themes.main.ts`          | Theme schema, CSS generation and the signed theme catalog                                                              |
| `<group>/`                                | Feature groups (appearance, security, privacy, sync, …), each with `index.main.ts` and `index.sandbox.ts` entry points |

A new mod implements the `Mod` interface from `runner.std.ts` and is added to
its group's entry file. Setting keys use the `<group>.<setting>` format and
default to off, so Signal's behavior is preserved until the user opts in. If a
Signal file has to change, keep the hook to one to three lines and put the
logic in a function under `ts/mods/<group>/`.

## Tests

```powershell
pnpm exec cross-env NODE_ENV=test NODE_OPTIONS=--import=tsx electron-mocha --extension ts --file ts/test-node/setup.dom.ts --recursive ts/test-node/mods
pnpm run build:rolldown
pnpm exec cross-env LIBSIGNAL_TESTING=1 mocha --require ts/test-mock/setup-ci.node.ts "ts/test-mock/mods/**/*_test.node.ts"
```

Mock tests launch the real app against Signal's mock server and only use
temporary folders. Set `MODS_SCREENSHOT_DIR=<folder>` to save screenshots.

## Updating to a new Signal release

```powershell
pwsh scripts/update-mods.ps1 -Check [-Tag v8.39.0]   # try the rebase in a temporary worktree and write a report
pwsh scripts/update-mods.ps1 -Build                  # rebase onto the latest stable tag, run checks, build an installer
pwsh scripts/update-mods.ps1 -Build -Install         # also back up user data, install and relaunch
```

`-Check` never touches the working tree. It writes conflicting hook files, type
errors and failing tests to `release/mod-compat-<tag>.md`. The in-app update
banner runs `-Build -Install`.

## User data

- The display name is `SigNull`, but the data folder stays `%APPDATA%\Signal Mod`
  (`dataName` in `profile.main.ts`). Do not change this name or the `appId`.
  Otherwise existing sessions, keys and settings can no longer be found.
- Builds set `deleteAppDataOnUninstall=false`. `-Install` backs up the data to
  `%USERPROFILE%\.signal-mods\backups` before installing.
- Never install an older build over a newer one: the database cannot be
  migrated backwards.

## Writing a theme

The "Görünüm ve tema" (Appearance and theme) section has a theme store, an
editor with color pickers, and import/export. To write a theme by hand, use
"Klasörü aç" (Open folder) and drop a `.json` file into that folder. It
applies as soon as you save it. Example: [themes/signull.json](themes/signull.json).

| Field            | Description                                                                                                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`, `author` | Name and author shown in the store                                                                                                                                                                                                                                  |
| `light`, `dark`  | `background`, `surface`, `header`, `headerText`, `incomingBubble`, `incomingBorder`, `incomingText`, `incomingMeta` (timestamp), `incomingLink`, `outgoingBubble`, `outgoingText`, `outgoingMeta`, `outgoingLink`, `accent`, `text`, `secondaryText` (all optional) |
| `radius`         | `bubble` (bubble corner radius) and `tail` (tail corner), in px, 0-40                                                                                                                                                                                               |
| `density`        | `compact`, `normal` or `comfortable`                                                                                                                                                                                                                                |

Color fields accept `#hex`, `rgb()`, `hsl()`, `oklch()`, `color-mix()` and
`light-dark()`. Values that can make network requests, such as `url()`, are
rejected.

## Community theme catalog

The catalog URL (HTTPS or a local file) is set in the app. Network requests
only happen in the main process when the user clicks open, refresh, install or
update. Limits: HTTPS only, 15 s timeout, at most 3 redirects, catalog ≤256 KB,
theme ≤64 KB.

- The catalog must be signed with one of the Ed25519 keys pinned in the app.
- Each theme file's SHA-256 hash must match the catalog, and the theme must
  pass `themeSchema`.
- Themes can also carry a publisher signature. If the publisher key changes,
  an update is only installed after explicit user approval.

```powershell
node --import=tsx scripts/theme-catalog.mjs keygen
node --import=tsx scripts/theme-catalog.mjs add catalog.json theme.json --url theme.json --version 1.0.0
node --import=tsx scripts/theme-catalog.mjs sign catalog.json --out catalog.signed.json
node --import=tsx scripts/theme-catalog.mjs verify catalog.signed.json
```

Private keys never enter the repository (`.theme-catalog-keys/` and
`*.theme-key.pem` are in `.gitignore`). To pin a new key, add the `pubkey`
output to `CATALOG_PUBLIC_KEYS` in `themes.main.ts`.

## Intentionally not supported

- A plugin system that loads external JavaScript. In an app that holds
  encryption keys this is an unacceptable risk. Mods are compiled into the
  build, and themes are verified JSON only.

<!-- Copyright 2014 Signal Messenger, LLC -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# SigNull Desktop

SigNull is an **unofficial** desktop client built on the [Signal Desktop](https://github.com/signalapp/Signal-Desktop) source code. It keeps Signal's end-to-end encryption, protocol and servers untouched and adds a large set of optional customization, privacy and productivity features on top.

> SigNull is not affiliated with, endorsed by, or supported by Signal Messenger, LLC or the Signal Technology Foundation. Please do not report SigNull issues to Signal.

<p align="center">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/chat-dark.png" width="49%" alt="SigNull with the Boğaz Gece theme in dark mode: chat list and an open conversation">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/chat-light.png" width="49%" alt="SigNull with the Sakura theme in light mode: chat list and an open conversation">
</p>

## Highlights

- **26 built-in themes** with light and dark variants, a visual theme editor and a signed community theme catalog
- **Multiple accounts** running side by side, each with its own data folder, theme and settings
- **App lock, hidden chats and a privacy shield** for screen sharing, notifications and the taskbar
- **Deep layout control**: navigation bar, context menus, avatars, bubbles, fonts, wallpapers
- **Motion studio** with tunable, interruptible animations that respect reduced-motion settings
- **Update-resilient design**: every addition lives in `ts/mods/` and is carried forward to each new Signal release

Every feature is opt-in. With all mods turned off, SigNull behaves like Signal Desktop.

> The user interface is currently available in **Turkish only**.

<p align="center">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/drawer.png" width="32%" alt="Accounts and mods side panel">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/themes.png" width="32%" alt="Appearance and theme settings with live preview and theme store">
  <img src="https://raw.githubusercontent.com/SignalNull/.github/main/profile/images/studio.png" width="32%" alt="Motion studio settings">
</p>

<sub>Screenshots were taken against Signal's mock test server. All names and messages are fictional.</sub>

## Features

### Accounts and profiles

- **Multiple accounts**: each profile runs in its own process with its own data folder, so several accounts can be open at the same time. New accounts are added by linking with a QR code from your phone.
- **Accounts panel**: a side panel lists every account with its unread count and lets you switch between them.
- **Profile color and badge** to tell accounts apart at a glance.
- **Single-window switching**: switching accounts brings the target account's window into the same position.
- **Cross-account notifications** that only show the account name and a message count, never content.
- **Start at login** per profile (Windows), starting in the tray.
- **Per-profile proxy** (HTTP, HTTPS or SOCKS5).

### Themes

- **26 built-in themes**, including a collection of 20 original themes such as Boğaz Gece, Sakura, Kobalt, Orman, Kutup, Mürekkep, Buzlu Cam (frosted menus and panels) and Akşamüstü, which gradually warms its colors around local sunset.
- **Theme editor** with color pickers for light and dark mode, bubble corner radius and density.
- **Theme files**: themes are plain JSON. Drop a file into the theme folder and it applies instantly. Values that could make network requests (such as `url()`) are rejected.
- **Community catalog**: install themes from a catalog URL of your choice. Catalogs must be signed with an Ed25519 key built into the app, every theme file is verified by its SHA-256 hash, and themes can carry an additional publisher signature. If a publisher's key changes, updates require your explicit approval. Themes are data only and never execute code.
- **Theme share card**: export a preview image of any theme.
- **Live preview and undo**: every change is previewed in a mock conversation and can be undone from the settings page.
- **Title bar color** that follows the theme on Windows 11.

### Appearance

- **Fonts**: custom font family, message text size and line height.
- **Chat wallpaper**: your own image with blur and dimming, or animated patterns with adjustable density and opacity.
- **Bubbles**: separate corner radii for the first, middle and last message in a group.
- **Avatars**: circle, rounded square or square, with separate sizes for the chat list and the conversation.
- **Read receipts and unread badges**: custom colors and shapes.
- **Consistent name colors**: the same color for a person in every group.
- **Timestamps**: 12 or 24 hour format and optional relative times.
- **Scrollbars, link previews, typing indicator style**, zoom presets and custom app and tray icons.
- **Reduce motion**: turn off animations, GIF autoplay and hover effects.

### Navigation and layout

- **Navigation bar**: reorder or hide tabs and place the bar on the left, right or bottom.
- **Icon packs**: five icon styles, selectable per theme.
- **Context menus**: reorder or hide items in the message and chat-list menus.
- **Hide interface elements** you never use. Essential controls cannot be hidden.
- **Side-by-side chat**: on wide windows, open a second conversation next to the current one with its own scrollable history and composer.
- **Chat list tools**: auto-hiding sidebar, vertical folder bar, back to the previous chat (Alt+Left), manual ordering, drag-and-drop reordering of pinned chats and folders, and local color tags with a filter bar.
- **Narrow-window mode** and performance modes (Normal, Adaptive, Saver) with automatic saver mode on battery.

### Motion studio

- **Motion profiles**: Off, Fluid or Plain, with adjustable duration, spring tension and damping.
- **Effects**: message send flight, photo open transition, spoiler reveal from the tap point, shared avatar transitions, folder and archive transitions, sliding tab indicator, animated unread counters and a floating mini player for voice messages.
- **Interruptible animations** that continue from their current position.
- **Frame budget**: effects pause automatically when frames take longer than 85 ms.
- The **Plain** profile and the operating system's reduced-motion setting also silence Signal's own animations.

### Messaging

- **Confirm before sending**: the draft stays editable until you confirm, with an undo option.
- **Recipient check**: if a contact's name looks similar to another contact's, SigNull asks you to confirm the recipient before sending, forwarding, or replying to a story.
- **Sending account indicator** in the message box.
- **Snippets**: type `/shortcut` to expand saved text.
- **Starred messages**, stored on this device only.
- **Code blocks and syntax highlighting** for JavaScript, TypeScript, JSON, Python and Bash.
- **Copy buttons** next to phone numbers and email addresses, reaction details on hover, character and word counter, Caps Lock warning, and an adjustable "read more" length.
- **Per-chat colors**, bulk selection (mark read, mute or archive several chats at once) and quick mute.

### Groups

- Hide group system messages by category.
- Local nicknames for group members, visible only on your device.
- Search and sort the member list.

### Search

- **Find in chat** (Ctrl+F) with highlighting.
- **Advanced search** by text or regular expression, case sensitivity, sender, date range and file type, with surrounding context and saved searches.

### Media and calls

- **Voice messages**: playback speed from 0.5x to 3x, noise suppression for recordings, and a hold-to-record gesture: slide up to lock, slide left to cancel.
- **Images**: compress to a target size, zoom and pan in the viewer, gallery slideshow, and a warning when a photo you attach contains location (EXIF) data.
- **Video**: frame-by-frame stepping and playback speed control.
- **Screenshot tool** (Ctrl+Alt+S) that attaches the captured region to the open chat.
- **Save all media** from a chat. Dangerous file types are skipped.
- **Local GIF library** and **read message aloud** (text-to-speech).
- **Calls**: push-to-talk with a key of your choice, a suggestion to mute when your microphone is silent, and call statistics computed from your call history.

### Notifications

- Custom notification sounds (built-in or your own file).
- Mentions-and-replies-only mode for groups.
- VIP contacts that notify even in muted chats.
- Preview length limit and an option to hide profile photos.
- Bundled notifications that collapse into a single card without content.

### Security and privacy

- **App lock** with a password, Windows Hello or a pattern. It can lock automatically when idle, when the window loses focus, when Windows locks, or on sleep.
- **Panic key**: one shortcut hides and locks the window.
- **Locked and hidden chats** behind a separate chat password.
- **Decoy password**: opens the app with locked and hidden chats left out.
- **Privacy shield**:
  - Blurs the window when it is in the background.
  - Hides Alt+Tab and taskbar previews.
  - Blurs chats while you share your screen.
  - Uses a plain window title.
  - Shows a dot instead of the unread count.
- **Notification privacy** per chat: generic "New message" only, content only while unlocked, or silent.
- **Presentation mode** masks names, avatars, messages and search results. It can turn on automatically when you share your screen in a call.
- **Shoulder-surf blur** for chosen chats until you hover over them.
- **Per-chat screenshot blocking** and a default screen-share source.
- **Link check**: shows the destination domain before a link opens in your browser.
- **Identity hints**: notices when a contact recently changed their name, and a badge for contacts you have not verified.
- **Network safety**: proxy indicator, a proxy kill switch, a VPN-only mode, a VPN-drop warning and a TLS certificate report.
- **Encrypted settings backup**: export your mod settings with a password. Messages and account data are never included.
- **Storage tools**: attachment size per chat, cleanup of old attachments with a preview, and a database integrity check.

### Sync and performance

- **Faster catch-up** after being offline: chat-list updates are merged during startup sync, with a progress indicator that separates connection, message processing and attachment downloads.
- **Battery-aware downloads**: media auto-download pauses on battery or below a battery level.
- **Adaptive image memory budget** based on free memory, with a memory meter in settings.
- **Background profiles sleep**: hidden accounts stop rendering while notifications keep working.

### Mod platform

- **Mod manager**: turn any mod on or off. Before you enable a mod, a permission card shows what it declares it accesses (files, messages, network).
- **Crash quarantine**: a mod that fails to start three times in a row is disabled automatically and can be restored from the mod manager.
- **Mod health**: status of each mod, recent crashes, a compatibility report for new Signal versions and the list of hooks into Signal's code.
- **Performance panel**: memory, CPU and event-loop lag per process.
- **Developer tools** (opt-in): network log, IPC monitor, log viewer, feature flags and a `custom.css` file.

### Updates

Signal's own auto-updater is disabled in SigNull builds, because an official update would replace the modified app. SigNull checks Signal's public release manifest every six hours instead. When a new Signal version is available, a banner offers to update. The update script then:

1. Moves the mods to the new Signal version.
2. Builds and tests it.
3. Backs up your account data.
4. Installs the new build.

## Building and installing

No prebuilt installers are published; SigNull is built from source. It is currently tested on **Windows** only.

Requirements: the Node.js version in [`.nvmrc`](.nvmrc), [pnpm](https://pnpm.io) and Git.

```powershell
git clone https://github.com/SignalNull/signull-desktop.git
cd signull-desktop
pnpm install --frozen-lockfile
node scripts/prepare_mod_build.mjs
pnpm run build
git checkout -- package.json
```

The installer is written to `release/`. It is not code-signed, so Windows SmartScreen will show a warning. For development, run `pnpm run generate` and then `pnpm start`.

SigNull installs as a separate application next to the official Signal app and keeps its own data folder. Uninstalling SigNull does not delete your account data. `scripts/update-mods.ps1 -Build -Install` backs up your data before every install.

See [`ts/mods/README.md`](ts/mods/README.md) for the architecture, tests and theme format.

## Relationship to Signal

- SigNull is based on [Signal Desktop](https://github.com/signalapp/Signal-Desktop) by Signal Messenger, LLC. It is distributed under the same [GNU AGPLv3](LICENSE) license, and all modifications are published in this repository.
- SigNull connects to Signal's servers, so the [Signal Terms of Service](https://signal.org/legal/) apply to you when you use it.
- "Signal" and the Signal logo are trademarks of the Signal Technology Foundation. SigNull does not use them as its name or logo and mentions Signal only to credit the source code.
- Report SigNull issues here, not to Signal.

Signal is an independent nonprofit. If you find SigNull useful, please consider [donating to Signal](https://signal.org/donate).

## Cryptography Notice

This distribution includes cryptographic software. The country in which you currently reside may have restrictions on the import, possession, use, and/or re-export to another country, of encryption software.
BEFORE using any encryption software, please check your country's laws, regulations and policies concerning the import, possession, or use, and re-export of encryption software, to see if this is permitted.
See <http://www.wassenaar.org/> for more information.

The U.S. Government Department of Commerce, Bureau of Industry and Security (BIS), has classified this software as Export Commodity Control Number (ECCN) 5D002.C.1, which includes information security software using or performing cryptographic functions with asymmetric algorithms.
The form and manner of this distribution makes it eligible for export under the License Exception ENC Technology Software Unrestricted (TSU) exception (see the BIS Export Administration Regulations, Section 740.13) for both object code and source code.

## License

Copyright 2013-2024 Signal Messenger, LLC

Modifications copyright 2026 SigNull contributors

Licensed under the GNU AGPLv3: https://www.gnu.org/licenses/agpl-3.0.html

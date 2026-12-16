// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Hesaplar (profiller) arası ortak kayıt: her çalışan profil kendi adını,
// avatarını ve okunmamış sayısını
//   %APPDATA%\<uygulama>-shared\profiles\<id>.json
// dosyasına yazar; diğer profiller bu klasörü izleyip yan panelde gösterir.
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Notification,
  dialog,
} from 'electron';

import {
  currentProfile,
  dataName,
  inheritedEnv,
  PROFILE_NAME_PATTERN,
} from './profile.main.ts';
import { drop } from '../util/drop.std.ts';
import type { Mod } from './runner.std.ts';
import {
  checkInviteCode,
  CORE_KEY,
  formatBoundsArg,
  INVITE_PROBLEM_TEXT,
  INVITE_SOURCE_LABEL,
  MAX_INVITE_TEXT,
  parseBoundsArg,
  parseProfileBadge,
  parseInviteText,
  parseProfileColor,
  switchState,
} from './core/core.std.ts';
import type {
  InviteSource,
  ProfileColorId,
  WindowBounds,
} from './core/core.std.ts';
import { getModSetting, onModSettingChange } from './settings.main.ts';

export const DEFAULT_PROFILE = 'default';
const MAX_AVATAR_BYTES = 256 * 1024;

export type ProfileInfo = Readonly<{
  id: string;
  name: string;
  avatar: string | null;
  unread: number;
  pid: number | null;
  current: boolean;
  color: ProfileColorId | null;
  badge: string | null;
  /** Bu profilin penceresinin son odaklandığı an (tek pencere geçişi için). */
  focusedAt: number;
}>;

const setupMethod = z.enum(['qr', 'phone']);
const initialSetup = currentProfile?.startsWith('new-')
  ? setupMethod.safeParse(process.env.SIGNAL_MOD_SETUP)
  : undefined;
delete process.env.SIGNAL_MOD_SETUP;
let settingUp = initialSetup?.success === true;
let adding = false;
export function isAccountSetup(): boolean {
  return settingUp;
}

function startAccountSetup(win: BrowserWindow, method: unknown): void {
  const mode = setupMethod.parse(method);
  if (adding || !isMainWindow(win)) throw new Error('Kurulum kullanılamıyor.');
  const id = 'new-' + randomUUID().replaceAll('-', '').slice(0, 24);
  const bounds = win.getNormalBounds();
  const args = profileArgs(id);
  const env: NodeJS.ProcessEnv = { ...inheritedEnv, SIGNAL_MOD_SETUP: mode };
  if (!app.isPackaged && process.env.MOCK_TEST === 'true') {
    const config = z
      .object({
        storagePath: z.string().min(1),
        serverUrl: z.string().startsWith('https://localhost:'),
      })
      .passthrough()
      .parse(JSON.parse(process.env.SIGNAL_CI_CONFIG ?? '{}'));
    config.storagePath = join(config.storagePath, id);
    env.SIGNAL_CI_CONFIG = JSON.stringify(config);
    args[0] = join(app.getAppPath(), 'ci.js');
  }
  args.push(formatBoundsArg({ ...bounds, maximized: win.isMaximized() }));
  const child = spawn(process.execPath, args, { stdio: 'ignore', env });
  adding = true;
  const restore = () => {
    adding = false;
    if (pendingSwitch?.id === id) {
      clearInterval(pendingSwitch.timer);
      pendingSwitch = undefined;
    }
    try {
      const profile = z
        .object({ name: z.string() })
        .parse(
          JSON.parse(readFileSync(join(sharedDir(), id + '.json'), 'utf8'))
        );
      if (profile.name) return;
    } catch {
      // Başlatma tamamlanmadan kapanırsa önceki pencereye dön.
    }
    if (!win.isDestroyed()) {
      win.webContents.send('mods:studio:switch', false);
      win.show();
      win.focus();
    }
  };
  child.once('exit', restore);
  child.once('error', restore);
  child.unref();
  trackSwitch(id, win);
}

const selfId = currentProfile ?? DEFAULT_PROFILE;
const sharedDir = () =>
  join(app.getPath('appData'), `${dataName}-shared`, 'profiles');
const selfPath = () => join(sharedDir(), `${selfId}.json`);

let self = {
  id: selfId,
  name: '',
  avatar: null as string | null,
  unread: 0,
  pid: process.pid as number | null,
  color: null as ProfileColorId | null,
  badge: null as string | null,
  focusedAt: 0,
};

// Bu süreçte Signal'in captcha isteği (kayıt veya hız sınırı) yanıt bekliyor.
let captchaWaiting = false;

function writeSelf(): void {
  writeFileSync(selfPath(), JSON.stringify({ ...self, captchaWaiting }));
}

/**
 * Windows signalcaptcha:// bağlantısını hep profilsiz süreci açarak verir;
 * captcha ise kaydı yürüten profil sürecinde bekleniyor. Burada bekleyen istek
 * yoksa ve başka bir açık profil bekliyorsa bağlantıyı ona iletir.
 * true: iletildi, bu süreç işlemesin.
 */
export function routeCaptcha(captchaId: string): boolean {
  if (captchaWaiting) {
    captchaWaiting = false;
    writeSelf();
    return false;
  }
  let target: { id: string; focusedAt: number } | undefined;
  try {
    for (const file of readdirSync(sharedDir())) {
      const id = file.slice(0, -'.json'.length);
      if (
        !file.endsWith('.json') ||
        id === selfId ||
        (id !== DEFAULT_PROFILE && !PROFILE_NAME_PATTERN.test(id))
      ) {
        continue;
      }
      const raw = JSON.parse(
        readFileSync(join(sharedDir(), file), 'utf8')
      ) as Partial<ProfileInfo> & { captchaWaiting?: unknown };
      const focusedAt = typeof raw.focusedAt === 'number' ? raw.focusedAt : 0;
      if (
        raw.captchaWaiting === true &&
        isAlive(raw.pid ?? null) &&
        (!target || focusedAt > target.focusedAt)
      ) {
        target = { id, focusedAt };
      }
    }
  } catch {
    return false;
  }
  if (!target) return false;
  // Hedefin tek-örnek kilidi bağlantıyı çalışan sürece iletir
  // (app/main.main.ts second-instance -> captcha yolu).
  const child = spawn(
    process.execPath,
    [...profileArgs(target.id), `signalcaptcha://${captchaId}`],
    { detached: true, stdio: 'ignore', env: inheritedEnv }
  );
  child.once('error', () => undefined);
  child.unref();
  return true;
}

function isAlive(pid: number | null): boolean {
  if (!pid) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function listProfiles(): Promise<ReadonlyArray<ProfileInfo>> {
  const files = (await readdir(sharedDir())).filter(f => f.endsWith('.json'));
  const all = await Promise.all(
    files.map(async file => {
      try {
        const raw = JSON.parse(
          await readFile(join(sharedDir(), file), 'utf8')
        ) as Partial<ProfileInfo>;
        const id = file.slice(0, -'.json'.length);
        if (id.startsWith('new-') && !raw.name && !isAlive(raw.pid ?? null))
          return undefined;
        if (id !== DEFAULT_PROFILE && !PROFILE_NAME_PATTERN.test(id)) {
          return undefined;
        }
        return {
          id,
          name: typeof raw.name === 'string' && raw.name ? raw.name : id,
          avatar:
            typeof raw.avatar === 'string' &&
            raw.avatar.startsWith('data:image/')
              ? raw.avatar
              : null,
          unread: typeof raw.unread === 'number' ? raw.unread : 0,
          pid: isAlive(raw.pid ?? null) ? (raw.pid ?? null) : null,
          current: id === selfId,
          color: parseProfileColor(raw.color),
          badge: parseProfileBadge(raw.badge),
          focusedAt: typeof raw.focusedAt === 'number' ? raw.focusedAt : 0,
        };
      } catch {
        return undefined;
      }
    })
  );
  return all
    .filter((p): p is ProfileInfo => p !== undefined)
    .sort((a, b) => {
      if (a.id === DEFAULT_PROFILE) {
        return -1;
      }
      if (b.id === DEFAULT_PROFILE) {
        return 1;
      }
      return a.id.localeCompare(b.id);
    });
}

function profileArgs(id: string): Array<string> {
  if (id !== DEFAULT_PROFILE && !PROFILE_NAME_PATTERN.test(id)) {
    throw new Error('Geçersiz profil adı');
  }
  const args = app.isPackaged ? [] : [app.getAppPath()];
  if (id !== DEFAULT_PROFILE) {
    args.push(`--profile=${id}`);
  }
  return args;
}

export function openProfile(
  id: string,
  bounds?: WindowBounds
): ReturnType<typeof spawn> {
  const args = profileArgs(id);
  if (bounds) {
    args.push(formatBoundsArg(bounds));
  }
  // Profil zaten açıksa Signal'in tek-örnek kilidi onun penceresini öne getirir.
  // Ortam: bu profilin proxy'si (218) diğerine sızmasın.
  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: 'ignore',
    env: inheritedEnv,
  });
  child.unref();
  return child;
}

// --- 212: tek pencerede geçiş -------------------------------------------------
// Signal'in mimarisi (tek DB, tek Redux, tek WebSocket) aynı süreçte iki hesabı
// taşıyamaz. En yakın güvenli çözüm: hedef profil penceresi bu pencerenin
// konum/boyutunda öne gelir, o odaklandığında bu pencere gizlenir.

const isMainWindow = (win: BrowserWindow) =>
  !win.isDestroyed() && win.webContents.getURL().includes('background.html');

function applyBounds(win: BrowserWindow, bounds: WindowBounds): void {
  if (bounds.maximized) {
    win.maximize();
    return;
  }
  if (win.isMaximized()) {
    win.unmaximize();
  }
  win.setBounds(bounds);
}

let pendingSwitch:
  | {
      id: string;
      since: number;
      win: BrowserWindow;
      timer: NodeJS.Timeout;
      launcherExited: boolean;
    }
  | undefined;

function startSwitch(id: string, win: BrowserWindow | null): void {
  if (!win || !getModSetting(CORE_KEY.singleWindow, false)) {
    openProfile(id);
    return;
  }
  const { x, y, width, height } = win.getNormalBounds();
  const child = openProfile(id, {
    x,
    y,
    width,
    height,
    maximized: win.isMaximized(),
  });
  trackSwitch(id, win);
  const switching = pendingSwitch;
  // Başlatılan süreç ya hedefin kendisidir ya da tek-örnek kilidine takılıp
  // hemen çıkan ikinci örnektir; çıkınca hedefin süreci yaşıyor mu bakılır.
  const exited = () => {
    if (switching && pendingSwitch === switching) {
      switching.launcherExited = true;
      drop(checkSwitch());
    }
  };
  child.once('exit', exited);
  child.once('error', exited);
}

function endSwitch(hide: boolean): void {
  if (!pendingSwitch) return;
  const { id, win, timer } = pendingSwitch;
  clearInterval(timer);
  pendingSwitch = undefined;
  if (hide && id.startsWith('new-')) adding = false;
  if (win.isDestroyed()) return;
  if (hide) {
    win.hide();
  } else {
    win.show();
  }
  win.webContents.send('mods:studio:switch', false);
}

function trackSwitch(id: string, win: BrowserWindow): void {
  if (pendingSwitch) {
    clearInterval(pendingSwitch.timer);
  }
  win.webContents.send('mods:studio:switch', true);
  pendingSwitch = {
    id,
    since: Date.now(),
    win,
    launcherExited: false,
    // Zaman aşımı ve hedefin çökmesi için yoklama; kapak takılı kalmaz.
    timer: setInterval(() => drop(checkSwitch()), 2000),
  };
}

async function checkSwitch(): Promise<void> {
  try {
    maybeFinishSwitch(await listProfiles());
  } catch {
    // Kayıt klasörü okunamadı: yalnız süre denetlenir.
    maybeFinishSwitch([]);
  }
}

function maybeFinishSwitch(profiles: ReadonlyArray<ProfileInfo>): void {
  if (!pendingSwitch) {
    return;
  }
  const { id, since, launcherExited } = pendingSwitch;
  const target = profiles.find(p => p.id === id);
  const state = switchState({
    since,
    now: Date.now(),
    focusedAt: target?.focusedAt,
    alive: target?.pid != null,
    launcherExited,
  });
  if (state !== 'wait') endSwitch(state === 'done');
}

function installBoundsReceiver(): void {
  const initial = parseBoundsArg(process.argv);
  if (initial) {
    app.on('browser-window-created', (_event, win) => {
      win.webContents.once('did-finish-load', () => {
        if (isMainWindow(win)) {
          applyBounds(win, initial);
        }
      });
    });
  }
  // Profil zaten açıksa: Signal'in kendi second-instance dinleyicisi pencereyi
  // gösterir, bu da konumu eşitler.
  app.on('second-instance', (_event, argv) => {
    const bounds = parseBoundsArg(argv);
    const win = BrowserWindow.getAllWindows().find(isMainWindow);
    if (bounds && win) {
      applyBounds(win, bounds);
    }
  });
  app.on('browser-window-focus', (_event, win) => {
    if (isMainWindow(win)) {
      self = { ...self, focusedAt: Date.now() };
      writeSelf();
    }
  });
}

// --- 214: diğer profillerde yeni mesaj bildirimi (sadece sayı) ----------------

let lastUnread: Map<string, number> | undefined;

function notifyOtherProfiles(profiles: ReadonlyArray<ProfileInfo>): void {
  const previous = lastUnread;
  lastUnread = new Map(profiles.map(p => [p.id, p.unread]));
  if (
    !previous ||
    !getModSetting(CORE_KEY.crossProfileNotify, false) ||
    !Notification.isSupported()
  ) {
    return;
  }
  for (const profile of profiles) {
    const added = profile.unread - (previous.get(profile.id) ?? 0);
    if (profile.current || profile.pid == null || added <= 0) {
      continue;
    }
    const notification = new Notification({
      title: app.getName(),
      body:
        getModSetting('studio.hide-profiles', false) ||
        getModSetting('studio.present', false) ||
        getModSetting('studio.batch', false)
          ? 'Başka bir hesapta yeni ileti var'
          : `${profile.name} hesabında ${added} yeni mesaj`,
      silent: true,
    });
    notification.on('click', () => {
      startSwitch(
        profile.id,
        BrowserWindow.getAllWindows().find(isMainWindow) ?? null
      );
    });
    notification.show();
  }
}

// --- 215: Windows açılışında hangi profiller başlasın ------------------------

export type LoginItemState = Readonly<{
  id: string;
  supported: boolean;
  openAtLogin: boolean;
}>;

const loginItemName = (id: string) => `${dataName} (${id})`;

function getLoginItems(
  profiles: ReadonlyArray<ProfileInfo>
): ReadonlyArray<LoginItemState> {
  if (process.platform !== 'win32') {
    return profiles.map(p => ({
      id: p.id,
      supported: false,
      openAtLogin: false,
    }));
  }
  const { launchItems } = app.getLoginItemSettings();
  return profiles.map(p => ({
    id: p.id,
    // Varsayılan profilin girdisini Signal'in kendi ayarı yönetir.
    supported: p.id !== DEFAULT_PROFILE,
    openAtLogin:
      launchItems.find(item => item.name === loginItemName(p.id))?.enabled ??
      false,
  }));
}

function setLoginItem(id: string, openAtLogin: boolean): void {
  if (process.platform !== 'win32' || id === DEFAULT_PROFILE) {
    throw new Error('Desteklenmiyor');
  }
  app.setLoginItemSettings({
    openAtLogin,
    enabled: openAtLogin,
    name: loginItemName(id),
    path: process.execPath,
    args: [...profileArgs(id), '--start-in-tray'],
  });
}

// Ürün adı değişince exe adı da değişir (Signal Mod.exe -> SigNull.exe);
// açılışta başlayan profil kayıtlarını yeni exe yoluna taşı.
function repairLoginItems(): void {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  for (const item of app.getLoginItemSettings().launchItems) {
    if (
      item.name.startsWith(`${dataName} (`) &&
      item.enabled &&
      item.path.toLowerCase() !== process.execPath.toLowerCase()
    ) {
      app.setLoginItemSettings({
        openAtLogin: true,
        enabled: true,
        name: item.name,
        path: process.execPath,
        args: item.args,
      });
    }
  }
}

export const profilesMod: Mod = {
  id: 'profiles',
  start() {
    repairLoginItems();
    ipcMain.on('challenge:request', () => {
      captchaWaiting = true;
      writeSelf();
    });
    mkdirSync(sharedDir(), { recursive: true });
    try {
      self = {
        ...self,
        ...(JSON.parse(readFileSync(selfPath(), 'utf8')) as object),
        pid: process.pid,
      };
    } catch {
      // ilk açılış
    }
    const syncAppearance = () => {
      self = {
        ...self,
        color: parseProfileColor(getModSetting(CORE_KEY.profileColor, null)),
        badge: parseProfileBadge(getModSetting(CORE_KEY.profileBadge, null)),
      };
    };
    syncAppearance();
    writeSelf();
    onModSettingChange(key => {
      if (key === CORE_KEY.profileColor || key === CORE_KEY.profileBadge) {
        syncAppearance();
        writeSelf();
      }
    });
    installBoundsReceiver();
    // 214 için başlangıç sayıları: açılışta var olan okunmamışlar bildirilmez.
    void (async () => {
      try {
        notifyOtherProfiles(await listProfiles());
      } catch {
        // klasör henüz yok/okunamadı; ilk değişiklikte sayılar alınır
      }
    })();

    ipcMain.handle('mods:profiles:add', (event, method: unknown) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || settingUp) throw new Error('Kurulum kullanılamıyor.');
      startAccountSetup(win, method);
    });
    ipcMain.handle('mods:profiles:setup', () =>
      settingUp && initialSetup?.success ? initialSetup.data : null
    );
    ipcMain.on('mods:profiles:back', event => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (settingUp && win && isMainWindow(win)) app.quit();
    });
    ipcMain.handle('mods:profiles:list', () => listProfiles());
    ipcMain.handle('mods:profiles:open', (event, id: unknown) => {
      if (typeof id !== 'string') {
        throw new Error('Geçersiz profil adı');
      }
      profileArgs(id); // doğrula
      startSwitch(id, BrowserWindow.fromWebContents(event.sender));
    });
    // Kullanıcı kapağa tıklayıp geçişten vazgeçebilir.
    ipcMain.on('mods:profiles:cancel-switch', event => {
      if (pendingSwitch?.win.webContents === event.sender) endSwitch(false);
    });
    ipcMain.handle('mods:profiles:login-items', async () =>
      getLoginItems(await listProfiles())
    );
    ipcMain.handle(
      'mods:profiles:set-login-item',
      (_event, id: unknown, openAtLogin: unknown) => {
        if (typeof id !== 'string' || typeof openAtLogin !== 'boolean') {
          throw new Error('Geçersiz değer');
        }
        setLoginItem(id, openAtLogin);
      }
    );
    ipcMain.on('mods:profiles:self', (_event, info: unknown) => {
      settingUp = false;
      const { name, avatar } = (info ?? {}) as {
        name?: unknown;
        avatar?: unknown;
      };
      self = {
        ...self,
        name: typeof name === 'string' ? name.slice(0, 128) : self.name,
        avatar:
          typeof avatar === 'string' &&
          avatar.startsWith('data:image/') &&
          avatar.length <= MAX_AVATAR_BYTES
            ? avatar
            : self.avatar,
      };
      writeSelf();
    });
    // Signal'in kendi okunmamış sayısı kanalı; ikinci dinleyici zararsız.
    ipcMain.on('update-tray-icon', (_event, unread: unknown) => {
      if (typeof unread === 'number' && unread !== self.unread) {
        self = { ...self, unread };
        writeSelf();
      }
    });
    app.on('will-quit', () => {
      self = { ...self, pid: null };
      writeSelf();
    });

    let timer: NodeJS.Timeout | undefined;
    watch(sharedDir(), () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        for (const win of BrowserWindow.getAllWindows()) {
          win.webContents.send('mods:profiles:changed');
        }
        try {
          const profiles = await listProfiles();
          maybeFinishSwitch(profiles);
          notifyOtherProfiles(profiles);
        } catch {
          // klasör geçici olarak okunamadı; bir sonraki olayda tekrar denenir
        }
      }, 200);
    });
  },
};

const showInvite = (win: BrowserWindow, value: string) => {
  // Signal'in kendi davet akışı (show-group-via-link) bu pencerede açılır.
  if (!win.isDestroyed())
    win.webContents.send('show-group-via-link', { value });
};

// 59: bozuk davet için anlaşılır hata ve kurtarma yolu. Davet içeriği ne
// gösterilir ne loglanır.
async function recoverInvite(
  win: BrowserWindow,
  detail: string,
  retry?: () => Promise<void>
): Promise<void> {
  if (win.isDestroyed()) return;
  const buttons = retry
    ? ['Tekrar dene', 'Panodan yapıştır', 'Vazgeç']
    : ['Panodan yapıştır', 'Vazgeç'];
  const cancelId = buttons.length - 1;
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'SigNull',
    message: 'Grup daveti açılamadı.',
    detail,
    buttons,
    cancelId,
    defaultId: cancelId,
  });
  if (response === cancelId || response < 0) return;
  if (retry && response === 0) {
    await retry();
    return;
  }
  let text = '';
  try {
    text = (await clipboard.readText()).slice(0, MAX_INVITE_TEXT + 1);
  } catch {
    // Pano okunamadı: boş pano gibi davran.
  }
  const pasted = parseInviteText(text);
  if (pasted.ok) {
    await chooseInviteProfile(win, pasted.code, 'Pano');
  } else {
    await recoverInvite(win, INVITE_PROBLEM_TEXT[pasted.problem]);
  }
}

/**
 * Signal'in tanımadığı (route'a uymayan) davet benzeri argümanlar: yanlış şema
 * veya bozuk yol. Ayar kapalıyken Signal'in davranışı korunur.
 */
export function reportBrokenInvite(
  win: BrowserWindow | null | undefined,
  argv: ReadonlyArray<string>
): void {
  if (!win || !getModSetting('studio.invites', false)) return;
  const arg = argv.find(item =>
    /^[a-z][a-z0-9+.-]*:\/*(?:signal\.group|joingroup)/i.test(item)
  );
  if (arg === undefined) return;
  const checked = parseInviteText(arg);
  void (checked.ok
    ? chooseInviteProfile(win, checked.code, 'Harici')
    : recoverInvite(
        win,
        INVITE_PROBLEM_TEXT[
          checked.problem === 'empty' ? 'scheme' : checked.problem
        ]
      ));
}

export async function chooseInviteProfile(
  win: BrowserWindow,
  rawCode: string,
  source: InviteSource
): Promise<void> {
  const checked = checkInviteCode(rawCode);
  if (!checked.ok) {
    await recoverInvite(win, INVITE_PROBLEM_TEXT[checked.problem]);
    return;
  }
  const { code } = checked;
  try {
    const profiles = (await listProfiles()).filter(
      item => item.current || (app.isPackaged && !item.name.startsWith('new-'))
    );
    if (win.isDestroyed()) return;
    const hide =
      getModSetting('studio.hide-profiles', false) ||
      getModSetting('studio.present', false);
    const buttons = profiles.map(
      (item, index) =>
        (hide
          ? 'Hesap ' + (index + 1)
          : item.name.replaceAll('&', '&&').slice(0, 42)) +
        (item.current ? ' (bu hesap)' : '')
    );
    if (!buttons.length) {
      buttons.push('Bu hesap');
    }
    const cancelId = buttons.length;
    const { response } = await dialog.showMessageBox(win, {
      title: 'SigNull',
      message: 'Grup daveti hangi hesapta açılsın?',
      detail: 'Kaynak: ' + INVITE_SOURCE_LABEL[source],
      buttons: [...buttons, 'Vazgeç'],
      cancelId,
      defaultId: cancelId,
    });
    if (response === cancelId || response < 0) return;
    const target = profiles[response];
    if (!target || target.current) {
      showInvite(win, code);
      return;
    }
    if (!app.isPackaged) throw new Error('Davet aktarımı kullanılamıyor');
    // Hedef kapalıysa bu süreç onun kendisi olur (davet açılışta okunur);
    // açıksa tek-örnek kilidi daveti çalışan sürece iletir ve pencereyi öne
    // getirir (app/main.main.ts second-instance).
    const child = spawn(process.execPath, profileArgs(target.id), {
      detached: true,
      stdio: 'ignore',
      env: {
        ...inheritedEnv,
        SIGNULL_GROUP_INVITE: 'sgnl://signal.group/#' + code,
      },
    });
    await new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', () => resolve());
    });
    child.unref();
  } catch {
    await recoverInvite(
      win,
      'Seçilen hesap başlatılamadı. Hesabın kurulu olduğundan emin olup tekrar dene.',
      () => chooseInviteProfile(win, code, source)
    );
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Tema motoru (main): yerleşik + kullanıcı temaları (%APPDATA%\<uygulama>\themes\*.json),
// seçili tema ayar deposunda ('theme'). Klasör izlenir; dosya kaydedilince tüm pencereler
// temayı anında yeniden yükler. Ayrıca: düzenleyiciden kaydetme, içe/dışa aktarma ve
// Windows 11'de başlık çubuğunu tema rengine boyama ('themes.titlebar').
// Topluluk kataloğu: imzalı katalogdan kurulan temalar themes\catalog\<id>.json,
// kurulum kayıtları (SHA-256, sürüm) sadece main'in yazdığı ayrı dosyada.
import { execFile } from 'node:child_process';
import { watch } from 'node:fs';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { release } from 'node:os';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  shell,
} from 'electron';

import { createLogger } from '../logging/log.std.ts';
import {
  getModSetting,
  onModSettingChange,
  setModSetting,
} from './settings.main.ts';
import type { Mod } from './runner.std.ts';
import {
  MAX_THEME_BYTES,
  compileThemeCss,
  hexToColorRef,
  parseThemeJson,
  themeFileName,
  themeSchema,
  titleBarColors,
  uniqueThemeName,
} from './theme.std.ts';
import type { ThemeType } from './theme.std.ts';
import {
  CatalogError,
  MAX_CATALOG_BYTES,
  compareVersions,
  parseCatalogSource,
  publisherFingerprint,
  publisherKeyChanged,
  readLimited,
  resolveThemeUrl,
  sha256Hex,
  verifyCatalog,
  verifyThemeBytes,
} from './theme-catalog.node.ts';
import type { CatalogType } from './theme-catalog.node.ts';
import collection from './themes/signull.json' with { type: 'json' };
import amoledBlack from './themes/amoled-black.json' with { type: 'json' };
import sepia from './themes/sepia.json' with { type: 'json' };
import whatsappJade from './themes/whatsapp-jade.json' with { type: 'json' };
import instaRose from './themes/insta-rose.json' with { type: 'json' };
import sienna from './themes/sienna.json' with { type: 'json' };
import telegramBlue from './themes/telegram-blue.json' with { type: 'json' };

const log = createLogger('mods:themes');

const BUILT_IN: Readonly<Record<string, unknown>> = {
  'telegram-blue': telegramBlue,
  sienna,
  'insta-rose': instaRose,
  'whatsapp-jade': whatsappJade,
  'amoled-black': amoledBlack,
  sepia,
  ...collection,
};

export const TITLEBAR_SETTING = 'themes.titlebar';
export const CATALOG_URL_SETTING = 'themes.catalog-url';

// Katalog imzası için sabitlenmiş Ed25519 açık anahtarları (ham 32 bayt, base64).
// Yeni anahtar: `node --import=tsx scripts/theme-catalog.mjs keygen`, çıktıdaki
// açık anahtarı buraya ekle. Anahtar döndürürken eskisini bir sürüm boyunca tut.
const CATALOG_PUBLIC_KEYS: ReadonlyArray<string> = [
  // Signal Mod topluluk kataloğu (özel anahtar: ~/.signal-mods/theme-catalog-ed25519.pem)
  'xjv/8BNLPmLFAx1xRszaDVGH+Kb+oN6IcIkxtgpRBsU=',
];

// Mock testleri kendi TEST anahtarıyla imzalar; sadece paketlenmemiş uygulama
// + MOCK_TEST ortamında eklenir (paketli sürümde etkisiz).
function catalogKeys(): ReadonlyArray<string> {
  const testKey = process.env.MODS_THEME_TEST_CATALOG_KEY;
  if (!app.isPackaged && process.env.MOCK_TEST === 'true' && testKey) {
    return [...CATALOG_PUBLIC_KEYS, testKey];
  }
  return CATALOG_PUBLIC_KEYS;
}

type ThemeSource = 'builtin' | 'catalog' | 'local';
type ThemeEntry = {
  id: string;
  name: string;
  author?: string;
  source: ThemeSource;
  theme: ThemeType;
};
type ThemeList = {
  active: string;
  themes: ReadonlyArray<ThemeEntry>;
  errors: ReadonlyArray<string>;
};
type ActionResult =
  | Readonly<{ ok: true; id?: string }>
  | Readonly<{ ok: false; error: string }>;

const themesDir = () => join(app.getPath('userData'), 'themes');
const catalogDir = () => join(themesDir(), 'catalog');
// themes\ dışında: kullanıcının açtığı klasörde değil, renderer da yazamaz.
const installedPath = () =>
  join(app.getPath('userData'), 'mods-theme-catalog.json');

// publisherKey: null = yayıncı imzasız kuruldu; alan yoksa eski kayıt (bilinmiyor).
type Installed = Record<
  string,
  { sha256: string; version: string; publisherKey?: string | null }
>;

async function readInstalled(): Promise<Installed> {
  try {
    const parsed: unknown = JSON.parse(await readFile(installedPath(), 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Installed)
      : {};
  } catch {
    return {};
  }
}

async function writeInstalled(installed: Installed): Promise<void> {
  const tmp = `${installedPath()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(installed, null, 2)}\n`);
  await rename(tmp, installedPath());
}

const hashTheme = (theme: ThemeType) =>
  sha256Hex(Buffer.from(JSON.stringify(theme)));

async function loadAll(): Promise<{
  themes: Map<string, ThemeType>;
  sources: Map<string, ThemeSource>;
  files: Array<string>;
  errors: Array<string>;
}> {
  const themes = new Map<string, ThemeType>();
  const sources = new Map<string, ThemeSource>();
  const errors: Array<string> = [];
  const add = (id: string, raw: unknown, source: ThemeSource) => {
    const result = themeSchema.safeParse(raw);
    if (result.success) {
      themes.set(id, result.data);
      sources.set(id, source);
    } else {
      errors.push(
        `${id}: ${result.error.issues.map(i => `${i.path.join('.')} ${i.message}`).join(', ')}`
      );
    }
  };

  for (const [id, raw] of Object.entries(BUILT_IN)) {
    add(id, raw, 'builtin');
  }
  // Eski approved-themes.json yerine: yerleşik temanın birebir kopyası da yerleşik sayılır.
  const builtInHashes = new Set([...themes.values()].map(hashTheme));
  const files = await readdir(themesDir()).catch(() => []);
  const jsonFiles = files.filter(f => f.endsWith('.json')).sort();
  const contents = await Promise.allSettled(
    jsonFiles.map(file => readFile(join(themesDir(), file), 'utf8'))
  );
  contents.forEach((content, i) => {
    const id = `user:${jsonFiles[i]}`;
    try {
      if (content.status === 'rejected') {
        throw content.reason;
      }
      const raw: unknown = JSON.parse(content.value);
      const parsed = themeSchema.safeParse(raw);
      add(
        id,
        raw,
        parsed.success && builtInHashes.has(hashTheme(parsed.data))
          ? 'builtin'
          : 'local'
      );
    } catch (error) {
      errors.push(`${id}: JSON okunamadı (${String(error)})`);
    }
  });

  // Katalog temaları: dosya baytlarının SHA-256'sı kurulumda katalogdan gelen
  // değerle eşleşiyorsa doğrulanmış; elle değiştirilmişse yerel sayılır.
  const installed = await readInstalled();
  const catalogFiles = (await readdir(catalogDir()).catch(() => []))
    .filter(f => f.endsWith('.json'))
    .sort();
  await Promise.all(
    catalogFiles.map(async file => {
      const id = `catalog:${file.slice(0, -'.json'.length)}`;
      try {
        const bytes = await readFile(join(catalogDir(), file));
        const record = installed[id.slice('catalog:'.length)];
        add(
          id,
          JSON.parse(bytes.toString('utf8')),
          record?.sha256 === sha256Hex(bytes) ? 'catalog' : 'local'
        );
      } catch (error) {
        errors.push(`${id}: JSON okunamadı (${String(error)})`);
      }
    })
  );
  return { themes, sources, files, errors };
}

async function listThemes(): Promise<ThemeList> {
  const { themes, sources, errors } = await loadAll();
  return {
    active: getModSetting('theme', 'none'),
    themes: [...themes].map(([id, theme]) => ({
      id,
      name: theme.name,
      author: theme.author,
      source: sources.get(id) ?? 'local',
      theme,
    })),
    errors,
  };
}

async function activeTheme(): Promise<ThemeType | undefined> {
  const { themes } = await loadAll();
  return themes.get(getModSetting('theme', 'none'));
}

async function activeCss(): Promise<string> {
  const selected = await activeTheme();
  return selected ? compileThemeCss(selected) : '';
}

function broadcastChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('mods:themes:changed');
  }
}

/** Doğrulanmış temayı yeni dosyaya yazar (ad ve dosya adı çakışmasız), uygular. */
async function saveNewTheme(theme: ThemeType): Promise<ActionResult> {
  const { themes, files } = await loadAll();
  const names = [...themes.values()].map(t => t.name);
  const named = { ...theme, name: uniqueThemeName(theme.name, names) };
  const file = themeFileName(named.name, files);
  await mkdir(themesDir(), { recursive: true });
  // wx: yarışta var olan dosyanın üstüne asla yazma.
  await writeFile(
    join(themesDir(), file),
    `${JSON.stringify(named, null, 2)}\n`,
    { flag: 'wx' }
  );
  const id = `user:${file}`;
  await setModSetting('theme', id);
  broadcastChanged();
  return { ok: true, id };
}

async function exportTheme(
  win: BrowserWindow | null,
  id: unknown
): Promise<ActionResult> {
  const { themes } = await loadAll();
  const theme = typeof id === 'string' ? themes.get(id) : undefined;
  if (!theme) {
    return { ok: false, error: 'Bilinmeyen tema' };
  }
  const options = {
    title: 'Temayı dışa aktar',
    defaultPath: join(app.getPath('downloads'), themeFileName(theme.name, [])),
    filters: [{ name: 'Tema (JSON)', extensions: ['json'] }],
  };
  const { canceled, filePath } = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);
  if (canceled || !filePath) {
    return { ok: false, error: '' };
  }
  await writeFile(filePath, `${JSON.stringify(theme, null, 2)}\n`);
  return { ok: true, id: id as string };
}

async function importTheme(win: BrowserWindow | null): Promise<ActionResult> {
  const options = {
    title: 'Tema içe aktar',
    properties: ['openFile' as const],
    filters: [{ name: 'Tema (JSON)', extensions: ['json'] }],
  };
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  const [source] = filePaths;
  if (canceled || !source) {
    return { ok: false, error: '' };
  }
  const info = await stat(source);
  if (!info.isFile() || info.size > MAX_THEME_BYTES) {
    return { ok: false, error: 'Dosya en fazla 64 KB olabilir.' };
  }
  const parsed = parseThemeJson(await readFile(source, 'utf8'));
  if (!parsed.ok) {
    return parsed;
  }
  return saveNewTheme(parsed.theme);
}

// --- Topluluk kataloğu ---
// Ağ isteği sadece kullanıcı mağazada kataloğu açınca/yenileyince (catalog IPC).
// Kurulum sadece son doğrulanan katalogdaki girdilerden yapılır; renderer adres
// veya SHA gönderemez, sadece tema kimliği.
let lastCatalog: { url: URL; catalog: CatalogType } | undefined;

function toUserError(error: unknown, fallback: string): string {
  if (error instanceof CatalogError) {
    return error.message;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return 'Zaman aşımı';
  }
  log.warn(fallback, error instanceof Error ? error.name : 'unknown');
  return fallback;
}

type CatalogResult =
  | Readonly<{
      ok: true;
      name: string;
      themes: ReadonlyArray<
        CatalogType['themes'][number] & {
          installedVersion?: string;
          updateAvailable: boolean;
          publisherFingerprint?: string;
          publisherChanged: boolean;
        }
      >;
    }>
  | Readonly<{ ok: false; error: string }>;

async function fetchCatalog(): Promise<CatalogResult> {
  lastCatalog = undefined;
  const source = getModSetting<unknown>(CATALOG_URL_SETTING, '');
  if (typeof source !== 'string' || !source.trim()) {
    return { ok: false, error: 'Önce katalog adresini gir.' };
  }
  try {
    const url = parseCatalogSource(source);
    const catalog = verifyCatalog(
      await readLimited(url, MAX_CATALOG_BYTES),
      catalogKeys()
    );
    lastCatalog = { url, catalog };
    const installed = await readInstalled();
    return {
      ok: true,
      name: catalog.name,
      themes: catalog.themes.map(entry => {
        const installedVersion = installed[entry.id]?.version;
        return {
          ...entry,
          installedVersion,
          publisherFingerprint: entry.publisherKey
            ? publisherFingerprint(entry.publisherKey)
            : undefined,
          publisherChanged: publisherKeyChanged(
            installed[entry.id]?.publisherKey,
            entry.publisherKey
          ),
          updateAvailable:
            installedVersion !== undefined &&
            compareVersions(entry.version, installedVersion) > 0,
        };
      }),
    };
  } catch (error) {
    return { ok: false, error: toUserError(error, 'Katalog alınamadı') };
  }
}

async function installFromCatalog(
  id: unknown,
  acceptPublisherChange: unknown
): Promise<ActionResult> {
  const entry = lastCatalog?.catalog.themes.find(t => t.id === id);
  if (!lastCatalog || !entry) {
    return { ok: false, error: 'Tema katalogda yok; kataloğu yenile.' };
  }
  try {
    // 63: yayıncı anahtarı değiştiyse kullanıcı açıkça onaylamadan kurma.
    if (
      acceptPublisherChange !== true &&
      publisherKeyChanged(
        (await readInstalled())[entry.id]?.publisherKey,
        entry.publisherKey
      )
    ) {
      return {
        ok: false,
        error:
          'Yayıncı anahtarı değişti; güncellemeden önce onaylaman gerekiyor.',
      };
    }
    const bytes = await readLimited(
      resolveThemeUrl(entry.url, lastCatalog.url),
      MAX_THEME_BYTES
    );
    verifyThemeBytes(bytes, entry.sha256);
    await mkdir(catalogDir(), { recursive: true });
    const installed = await readInstalled();
    installed[entry.id] = {
      sha256: entry.sha256,
      version: entry.version,
      publisherKey: entry.publisherKey ?? null,
    };
    await writeInstalled(installed);
    await writeFile(join(catalogDir(), `${entry.id}.json`), bytes);
    const themeId = `catalog:${entry.id}`;
    await setModSetting('theme', themeId);
    broadcastChanged();
    return { ok: true, id: themeId };
  } catch (error) {
    return { ok: false, error: toUserError(error, 'Tema kurulamadı') };
  }
}

async function removeCatalogTheme(id: unknown): Promise<ActionResult> {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) {
    return { ok: false, error: 'Bilinmeyen tema' };
  }
  try {
    await rm(join(catalogDir(), `${id}.json`), { force: true });
    const installed = await readInstalled();
    delete installed[id];
    await writeInstalled(installed);
    if (getModSetting('theme', 'none') === `catalog:${id}`) {
      await setModSetting('theme', 'none');
    }
    broadcastChanged();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: toUserError(error, 'Tema kaldırılamadı') };
  }
}

// --- Başlık çubuğu (Windows 11, DWMWA_CAPTION_COLOR / DWMWA_TEXT_COLOR) ---
// Signal Windows'ta yerel çerçeve kullanır (titleBarStyle: 'default'); Electron
// başlık rengini açmıyor, bu yüzden DwmSetWindowAttribute'u PowerShell ile çağırıyoruz.
// Betiğe sadece sayılar gömülür (HWND ve COLORREF), kullanıcı metni girmez.
const DWM_DEFAULT = -1; // 0xFFFFFFFF = DWMWA_COLOR_DEFAULT

function supportsCaptionColor(): boolean {
  const build = Number(release().split('.')[2]);
  return process.platform === 'win32' && build >= 22000;
}

function hwndOf(win: BrowserWindow): string {
  const handle = win.getNativeWindowHandle();
  return handle.length >= 8
    ? handle.readBigUInt64LE(0).toString()
    : String(handle.readUInt32LE(0));
}

let titleBarQueue: Promise<void> = Promise.resolve();
// Hiç boyamadıysak kapalıyken PowerShell başlatmaya gerek yok.
let painted = false;

async function applyTitleBar(): Promise<void> {
  if (!supportsCaptionColor()) {
    return;
  }
  const enabled = getModSetting<unknown>(TITLEBAR_SETTING, true) === true;
  if (!enabled && !painted) {
    return;
  }
  const theme = enabled ? await activeTheme() : undefined;
  const colors = nativeTheme.shouldUseDarkColors ? theme?.dark : theme?.light;
  const bar = titleBarColors(colors);
  const caption = hexToColorRef(bar.caption) ?? DWM_DEFAULT;
  const text = hexToColorRef(bar.text) ?? DWM_DEFAULT;

  const targets = BrowserWindow.getAllWindows()
    .filter(win => !win.isDestroyed())
    .map(win =>
      [
        `$c = ${caption}; $x = ${text}; $h = [IntPtr][long]${hwndOf(win)}`,
        '"$($t::DwmSetWindowAttribute($h, 35, [ref]$c, 4)) $($t::DwmSetWindowAttribute($h, 36, [ref]$x, 4))"',
      ].join('\n')
    );
  if (!targets.length) {
    return;
  }
  painted = enabled;
  const script = [
    '$t = Add-Type -PassThru -Name Dwm -Namespace SignalMods -MemberDefinition \'[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);\'',
    ...targets,
  ].join('\n');

  await new Promise<void>(resolve => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 15_000 },
      (error, stdout) => {
        // Her pencere için "HRESULT HRESULT" satırı; 0 dışı her değer hata.
        if (
          error ||
          stdout
            .trim()
            .split(/\s+/)
            .some(code => code !== '0')
        ) {
          log.warn('başlık çubuğu rengi uygulanamadı', error ?? stdout.trim());
        }
        resolve();
      }
    );
  });
}

function scheduleTitleBar(): void {
  // Sırayla çalıştır: üst üste değişikliklerde son durum kazanır.
  const previous = titleBarQueue;
  titleBarQueue = (async () => {
    await previous;
    try {
      await applyTitleBar();
    } catch (error) {
      log.warn('başlık çubuğu rengi uygulanamadı', error);
    }
  })();
}

export const themesMod: Mod = {
  id: 'themes',
  async start() {
    ipcMain.handle('mods:themes:share-card', async (_event, raw: unknown) => {
      if (
        typeof raw !== 'string' ||
        raw.length > 3000000 ||
        !raw.startsWith('data:image/png;base64,iVBORw0KGgo')
      )
        return false;
      const bytes = Buffer.from(
        raw.slice('data:image/png;base64,'.length),
        'base64'
      );
      if (
        bytes.length < 32 ||
        bytes.readUInt32BE(16) !== 1200 ||
        bytes.readUInt32BE(20) !== 720
      )
        return false;
      const { filePath, canceled } = await dialog.showSaveDialog({
        title: 'Tema kartını kaydet',
        defaultPath: 'SigNull.png',
        filters: [{ name: 'PNG', extensions: ['png'] }],
      });
      if (canceled || !filePath || !filePath.toLowerCase().endsWith('.png'))
        return false;
      await writeFile(filePath, bytes);
      return true;
    });
    ipcMain.handle('mods:themes:list', () => listThemes());
    ipcMain.handle('mods:themes:css', () => activeCss());
    ipcMain.handle('mods:themes:set', async (_event, id: unknown) => {
      const { themes } = await loadAll();
      // Sadece var olan bir tema id'si yazılabilir (renderer'a güvenme).
      if (typeof id !== 'string' || (id !== 'none' && !themes.has(id))) {
        throw new Error('Bilinmeyen tema');
      }
      await setModSetting('theme', id);
      broadcastChanged();
    });
    ipcMain.handle(
      'mods:themes:save',
      async (_event, raw: unknown): Promise<ActionResult> => {
        // Renderer'ın gönderdiği taslak dosyadan gelen temayla aynı şemadan geçer.
        const parsed = themeSchema.safeParse(raw);
        if (!parsed.success) {
          return { ok: false, error: 'Tema geçersiz' };
        }
        return saveNewTheme(parsed.data);
      }
    );
    ipcMain.handle('mods:themes:export', (event, id: unknown) =>
      exportTheme(BrowserWindow.fromWebContents(event.sender), id)
    );
    ipcMain.handle('mods:themes:import', event =>
      importTheme(BrowserWindow.fromWebContents(event.sender))
    );
    ipcMain.handle('mods:themes:open-folder', () =>
      shell.openPath(themesDir())
    );
    ipcMain.handle('mods:themes:catalog', () => fetchCatalog());
    ipcMain.handle(
      'mods:themes:catalog-install',
      (_event, id: unknown, acceptPublisherChange: unknown) =>
        installFromCatalog(id, acceptPublisherChange)
    );
    ipcMain.handle('mods:themes:catalog-remove', (_event, id: unknown) =>
      removeCatalogTheme(id)
    );

    // Handler'lar önce: pencere mkdir bitmeden tema isteyebilir.
    await mkdir(themesDir(), { recursive: true });
    let timer: NodeJS.Timeout | undefined;
    watch(themesDir(), () => {
      clearTimeout(timer);
      // Editörler tek kayıtta birkaç olay atar; tek yeniden yükleme yeter.
      timer = setTimeout(() => {
        broadcastChanged();
        scheduleTitleBar();
      }, 200);
    });

    if (supportsCaptionColor()) {
      onModSettingChange(key => {
        if (key === 'theme' || key === TITLEBAR_SETTING) {
          scheduleTitleBar();
        }
      });
      nativeTheme.on('updated', scheduleTitleBar);
      app.on('browser-window-created', scheduleTitleBar);
      scheduleTitleBar();
    }
  },
};

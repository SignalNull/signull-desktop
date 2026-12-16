# ts/mods

SigNull'un bütün eklemeleri bu klasörde. Signal dosyalarında yalnızca
`// MOD HOOK` yorumlu kısa kanca satırları var (`git grep "MOD HOOK"`); güncel
liste `core/hooks.generated.std.ts` dosyasında, `node scripts/list-mod-hooks.mjs`
ile üretilir. Amaç, her yeni Signal sürümüne rebase'in az çakışmayla geçmesi.

## Yapı

| Dosya                                     | Görev                                                                                                                        |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `main.main.ts`, `renderer.sandbox.ts`     | Ana süreç ve pencere modlarının listesi                                                                                      |
| `runner.std.ts`                           | Her modu yalıtılmış başlatır; hata veren mod kapanır, uygulama açılmaya devam eder                                           |
| `profile.main.ts`                         | `--profile=<ad>` ile ayrı veri klasörü; ilk import olmalı                                                                    |
| `settings.main.ts`, `settings.sandbox.ts` | Ortak `mods.json` ayar deposu ve `mods:*` IPC yardımcıları                                                                   |
| `registry.dom.ts`                         | `registerModSection` ile yan panel ve ayarlar sayfası bölümleri                                                              |
| `drawer/`                                 | Hesaplar ve modlar yan paneli, ayarlar sayfası                                                                               |
| `theme.std.ts`, `themes.main.ts`          | Tema şeması, CSS üretimi, imzalı katalog                                                                                     |
| `<grup>/`                                 | Özellik grupları (appearance, security, privacy, sync…); her birinin `index.main.ts` ve `index.sandbox.ts` giriş dosyası var |

Yeni mod `Mod` arayüzüyle (`runner.std.ts`) yazılır ve grubunun giriş
dosyasındaki diziye eklenir. Ayar anahtarları `<grup>.<ayar>` biçimindedir ve
varsayılan olarak kapalıdır. Signal dosyasına dokunmak gerekiyorsa kanca 1-3
satırı geçmemeli, mantık `ts/mods/<grup>/` altındaki bir fonksiyonda durmalıdır.

## Testler

```powershell
pnpm exec cross-env NODE_ENV=test NODE_OPTIONS=--import=tsx electron-mocha --extension ts --file ts/test-node/setup.dom.ts --recursive ts/test-node/mods
pnpm run build:rolldown
pnpm exec cross-env LIBSIGNAL_TESTING=1 mocha --require ts/test-mock/setup-ci.node.ts "ts/test-mock/mods/**/*_test.node.ts"
```

Mock testleri Signal'in sahte sunucusuyla gerçek uygulamayı açar ve yalnızca
geçici klasör kullanır. `MODS_SCREENSHOT_DIR=<klasör>` ile ekran görüntüsü alır.

## Signal güncellemesi

```powershell
pwsh scripts/update-mods.ps1 -Check [-Tag v8.39.0]   # geçici worktree'de dener, rapor yazar
pwsh scripts/update-mods.ps1 -Build                  # son kararlı sürüme rebase, kontroller, kurulum dosyası
pwsh scripts/update-mods.ps1 -Build -Install         # + veriyi yedekler, kurar, başlatır
```

`-Check` çalışma ağacına dokunmaz; çakışan kanca dosyalarını, tip hatalarını
ve başarısız testleri `release/mod-compat-<tag>.md` dosyasına yazar.
Uygulamadaki güncelleme çubuğu `-Build -Install` komutunu çalıştırır.

## Hesap verisi

- Görünen ad `SigNull`, veri klasörü `%APPDATA%\Signal Mod` (`profile.main.ts`
  içindeki `dataName`). Bu ad ve `appId` değiştirilmez; aksi halde mevcut
  oturum, anahtarlar ve ayarlar bulunamaz.
- Kurulum `deleteAppDataOnUninstall=false` ile yapılır. `-Install`, kurmadan
  önce veriyi `%USERPROFILE%\.signal-mods\backups` altına yedekler.
- Eski bir sürüm yeni sürümün üstüne kurulmaz; veritabanı geriye taşınamaz.

## Tema yazmak

Ayarlarda "Görünüm ve tema" bölümünde mağaza, renk seçicili düzenleyici ve
içe/dışa aktarma var. Elle yazmak için "Klasörü aç" ile açılan klasöre bir
`.json` dosyası bırakın; kaydettiğiniz anda uygulanır. Örnek:
[themes/signull.json](themes/signull.json).

| Alan             | Açıklama                                                                                                                                                                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`, `author` | Panelde görünen ad ve yazar                                                                                                                                                                                                                                          |
| `light`, `dark`  | `background`, `surface`, `header`, `headerText`, `incomingBubble`, `incomingBorder`, `incomingText`, `incomingMeta` (saat), `incomingLink`, `outgoingBubble`, `outgoingText`, `outgoingMeta`, `outgoingLink`, `accent`, `text`, `secondaryText` (hepsi isteğe bağlı) |
| `radius`         | `bubble` (balon köşe yarıçapı) ve `tail` (kuyruk köşesi), px cinsinden, 0-40 arası                                                                                                                                                                                   |
| `density`        | `compact`, `normal` veya `comfortable`                                                                                                                                                                                                                               |

Renk alanları `#hex`, `rgb()`, `hsl()`, `oklch()`, `color-mix()` ve
`light-dark()` kabul eder. `url()` gibi dışarıya istek atabilen değerler
reddedilir.

## Topluluk tema kataloğu

Katalog adresi (HTTPS veya yerel dosya) ayarlardan girilir. Ağ isteği yalnızca
"Kataloğu aç", "Yenile", "Kur" ve "Güncelle" ile ana süreçte yapılır (HTTPS
zorunlu, 15 sn zaman aşımı, en fazla 3 yönlendirme, katalog ≤256 KB, tema
≤64 KB). Katalog uygulamada sabitlenmiş bir Ed25519 anahtarıyla imzalı olmalı;
tema dosyasının SHA-256 özeti katalogdakiyle eşleşmeli ve `themeSchema`'dan
geçmeli. Temalar isteğe bağlı olarak yayıncı anahtarıyla da imzalanabilir;
yayıncı anahtarı değişirse kullanıcı açıkça onaylamadan güncelleme kurulmaz.

```powershell
node --import=tsx scripts/theme-catalog.mjs keygen
node --import=tsx scripts/theme-catalog.mjs add catalog.json tema.json --url tema.json --version 1.0.0
node --import=tsx scripts/theme-catalog.mjs sign catalog.json --out catalog.signed.json
node --import=tsx scripts/theme-catalog.mjs verify catalog.signed.json
```

Özel anahtar depoya girmez (`.theme-catalog-keys/` ve `*.theme-key.pem`
.gitignore'da). Yeni anahtarı sabitlemek için `pubkey` çıktısını
`themes.main.ts` içindeki `CATALOG_PUBLIC_KEYS` listesine ekleyin.

## Bilinçli olarak yapılmayanlar

- Dışarıdan JavaScript yükleyen eklenti sistemi: şifreleme anahtarlarına
  erişen bir uygulamada kabul edilemez risk. Modlar derlemeye gömülür,
  temalar yalnızca doğrulanmış JSON'dur.

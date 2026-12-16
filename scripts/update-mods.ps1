# SPDX-License-Identifier: AGPL-3.0-only
#
# Modları son kararlı Signal sürümüne taşır ve (istenirse) build alır.
#   pwsh scripts/update-mods.ps1            # sadece güncelle + tip kontrolü
#   pwsh scripts/update-mods.ps1 -Build     # + kurulum dosyası (release/)
#   pwsh scripts/update-mods.ps1 -Build -Install  # + veriyi yedekle, kur, başlat
#   pwsh scripts/update-mods.ps1 -Tag v8.39.0
#   pwsh scripts/update-mods.ps1 -Check [-Tag v8.39.0]
#       Uyumluluk denetimi: çalışma ağacına dokunmaz. Geçici bir git worktree'de
#       hedef sürüme rebase dener, çakışma yoksa install, generate, tsc, mod
#       birim ve mock testlerini çalıştırır; raporu release/mod-compat-<tag>.md
#       (+ .json, .log) olarak yazar. Çıkış kodu: 0 uyumlu, 1 değil.
[CmdletBinding()]
param(
  [string]$Tag,
  [switch]$Build,
  # -Build ile: Signal Mod kapanınca hesap verisini yedekler, kurar, başlatır.
  [switch]$Install,
  [switch]$Check,
  # -Check için denetlenecek dal/commit (yoksa HEAD).
  [string]$Source = 'mods',
  # -Check: mock (gerçek uygulama) testlerini atla; hızlı tip/birim denetimi.
  [switch]$SkipMock
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location (Join-Path $PSScriptRoot '..')
# Repo'nun verifyDepsBeforeRun: prompt ayarı etkileşimsiz çalışmada takılıyor;
# install'u zaten aşağıda biz yapıyoruz.
$env:pnpm_config_verify_deps_before_run = 'false'

function Write-Step([string]$Message) { Write-Host "==> $Message" -ForegroundColor Cyan }

# Hesap verisi (oturum, anahtarlar, mesajlar, ayarlar). Kurulum buraya
# dokunmaz (deleteAppDataOnUninstall=false); yine de kurmadan önce yedeklenir.
$ModDataDirs = @(
  (Join-Path $env:APPDATA 'Signal Mod'),
  (Join-Path $env:APPDATA 'Signal Mod-shared')
)
$BackupRoot = Join-Path $env:USERPROFILE '.signal-mods\backups'
$KeepBackups = 3

function Backup-ModData {
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $dest = Join-Path $BackupRoot $stamp
  foreach ($dir in $ModDataDirs | Where-Object { Test-Path $_ }) {
    $target = Join-Path $dest (Split-Path $dir -Leaf)
    $PSNativeCommandUseErrorActionPreference = $false
    # Önbellekler ve loglar yeniden oluşur; geri kalan her şey kopyalanır.
    robocopy $dir $target /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP `
      /XD Cache 'Code Cache' GPUCache DawnCache DawnGraphiteCache DawnWebGPUCache logs Crashpad | Out-Null
    $code = $LASTEXITCODE
    $PSNativeCommandUseErrorActionPreference = $true
    if ($code -ge 8) { throw "Yedek alınamadı ($dir, robocopy $code). Kurulum yapılmadı." }
  }
  $db = Join-Path $dest 'Signal Mod\sql\db.sqlite'
  if ((Test-Path (Join-Path $ModDataDirs[0] 'sql\db.sqlite')) -and -not (Test-Path $db)) {
    throw "Yedekte veritabanı yok ($db). Kurulum yapılmadı."
  }
  Get-ChildItem $BackupRoot -Directory | Sort-Object Name -Descending |
    Select-Object -Skip $KeepBackups | Remove-Item -Recurse -Force
  Write-Step "Hesap verisi yedeklendi: $dest"
}

function Install-ModBuild {
  $installer = Get-ChildItem release -Filter 'signal-desktop-mod-win-x64-*.exe' |
    Where-Object { $_.Name -notmatch 'uninstaller' } |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $installer) { throw 'release/ içinde kurulum dosyası yok.' }

  # Veritabanı açıkken kopyalanmasın ve kurulum dosyaları kilitli kalmasın:
  # uygulamayı kullanıcı kendisi kapatır (zorla öldürmek veri bozabilir).
  if (Get-Process -Name 'SigNull', 'Signal Mod' -ErrorAction SilentlyContinue) {
    Write-Host ''
    Write-Host 'SigNull açık. Kapatın: tepsi simgesi > Çıkış (veya Ctrl+Q).' -ForegroundColor Yellow
    Write-Host 'Kapanınca yedek alınıp kurulum otomatik devam edecek.' -ForegroundColor Yellow
    while (Get-Process -Name 'SigNull', 'Signal Mod' -ErrorAction SilentlyContinue) {
      Start-Sleep -Seconds 2
    }
  }

  Backup-ModData

  Write-Step "Kuruluyor: $($installer.Name)"
  $proc = Start-Process -FilePath $installer.FullName -ArgumentList '/S' -PassThru -Wait
  if ($proc.ExitCode -ne 0) { throw "Kurulum başarısız (çıkış $($proc.ExitCode)). Veriler yedekte duruyor." }

  $exe = @('SigNull.exe', 'Signal Mod.exe') |
    ForEach-Object { Join-Path $env:LOCALAPPDATA "Programs\signal-desktop-mod\$_" } |
    Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($exe) {
    Start-Process $exe
    Write-Step 'SigNull güncellendi ve başlatıldı. Bu pencereyi kapatabilirsiniz.'
  }
}

if ($Check) {
  . (Join-Path $PSScriptRoot 'mod-compat-check.ps1')
  exit (Invoke-ModCompatCheck -Tag $Tag -Source $Source -SkipMock:$SkipMock)
}

# prepare_mod_build.mjs build sırasında package.json'u değiştirir; geri al.
git checkout -- package.json

if (git status --porcelain --untracked-files=no) {
  throw 'Commit edilmemiş değişiklik var. Önce commit et veya stash yap.'
}
if ((git branch --show-current) -ne 'mods') {
  throw "'mods' dalında değilsin."
}

Write-Step 'Upstream sürümleri çekiliyor'
git fetch --tags upstream

# Alpha/beta etiketleri (v8.40.0-beta.1 gibi) '-' içerir; sadece kararlılar.
$stableTags = git tag --list 'v*' --sort=-v:refname | Where-Object { $_ -notmatch '-' }
$current = git describe --tags --abbrev=0 --match 'v*' --exclude '*-*' HEAD
$target = if ($Tag) { $Tag } else { $stableTags | Select-Object -First 1 }

if (-not $target) { throw 'Kararlı Signal etiketi bulunamadı.' }

if ($current -eq $target) {
  Write-Step "Zaten güncel: $current"
} else {
  Write-Step "Modlar taşınıyor: $current -> $target"
  try {
    git rebase --onto $target $current mods
  } catch {
    Write-Host ''
    Write-Host 'Çakışma var. Çakışan dosyalar:' -ForegroundColor Yellow
    git diff --name-only --diff-filter=U
    Write-Host ''
    Write-Host 'Çöz, sonra: git add <dosya>; git rebase --continue'
    Write-Host 'Vazgeçmek için: git rebase --abort'
    exit 1
  }
}

Write-Step 'Bağımlılıklar kuruluyor'
pnpm install --frozen-lockfile

Write-Step 'MOD HOOK listesi üretiliyor'
node scripts/list-mod-hooks.mjs

Write-Step 'Tip kontrolü (upstream API değiştiyse burada patlar)'
# fs-xattr sadece macOS'ta kurulur; Windows'ta upstream kodu da bu hatayı verir.
$PSNativeCommandUseErrorActionPreference = $false
$typeErrors = pnpm exec tsc --noEmit 2>&1 | Where-Object { $_ -match 'error TS' -and $_ -notmatch 'fs-xattr' }
$PSNativeCommandUseErrorActionPreference = $true
if ($typeErrors) {
  $typeErrors | Write-Host -ForegroundColor Red
  throw 'Tip hataları var (yukarıda).'
}

Write-Step 'Mod uyumluluk denetimi'
$report = Join-Path $env:TEMP ("signal-mods-" + (git rev-parse --short HEAD) + "-" + (Get-Date -Format yyyyMMdd-HHmmss) + ".log")
Write-Host "Uyumluluk raporu $report"
$PSNativeCommandUseErrorActionPreference = $false
pnpm run build:styles:prod 2>&1 | Tee-Object -FilePath $report
if ($LASTEXITCODE) { throw "Stil derlemesi başarısız. $report" }
pnpm run build:rolldown 2>&1 | Tee-Object -FilePath $report -Append
if ($LASTEXITCODE) { throw "Uygulama derlemesi başarısız. $report" }
pnpm exec cross-env LIBSIGNAL_TESTING=1 mocha --require ts/test-mock/setup-ci.node.ts ts/test-mock/mods/drawer_test.node.ts ts/test-mock/mods/theme/theme_test.node.ts 2>&1 | Tee-Object -FilePath $report -Append
if ($LASTEXITCODE) { throw "Arayüz uyumsuzluğu. $report" }
Write-Step 'Mod testleri'
pnpm exec cross-env NODE_ENV=test NODE_OPTIONS=--import=tsx electron-mocha --extension ts --file ts/test-node/setup.dom.ts --recursive ts/test-node/mods 2>&1 | Tee-Object -FilePath $report -Append
if ($LASTEXITCODE) { throw "Mod testleri başarısız. $report" }
$PSNativeCommandUseErrorActionPreference = $true

if ($Build) {
  Write-Step 'Modlu build hazırlanıyor'
  node scripts/prepare_mod_build.mjs
  try {
    pnpm run build
  } finally {
    git checkout -- package.json
  }
  Write-Step 'Bitti. Kurulum dosyası: release/'
  if ($Install) {
    Install-ModBuild
  }
} else {
  Write-Step "Bitti ($target). Kurulum dosyası için: pwsh scripts/update-mods.ps1 -Build"
}

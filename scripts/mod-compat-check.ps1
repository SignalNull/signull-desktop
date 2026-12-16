# SPDX-License-Identifier: AGPL-3.0-only
#
# update-mods.ps1 -Check: yeni Signal sürümüyle mod uyumluluğu denetimi.
# Ana çalışma ağacına dokunmaz: her şey geçici bir git worktree'de olur, sonunda
# silinir. Sadece rapor dosyaları release/ altına yazılır (ve uygulama
# kuruluysa %APPDATA%\Signal Mod\mods-compat.json'a kopyalanır; "Mod sağlığı"
# ekranı onu gösterir). Testler ekran görüntüsü almaz (MODS_SCREENSHOT_DIR silinir).

Set-StrictMode -Version Latest

# --- Saf yardımcılar (mod-compat-check.test.ps1 test eder) --------------------

# 'ts/mods/<grup>/...' veya 'ts/test-*/mods/<grup>/...' -> grup; kanca dosyası
# -> 'hook'; diğer Signal dosyası -> 'signal'.
function Get-ModGroup([string]$File, [string[]]$HookFiles = @()) {
  $path = $File -replace '\\', '/'
  if ($path -match '^ts/(?:test-[a-z]+/)?mods/([a-z]+)/') { return $Matches[1] }
  if ($path -match '^ts/(?:test-[a-z]+/)?mods/') { return 'core' }
  if ($HookFiles -contains $path) { return 'hook' }
  return 'signal'
}

# tsc satırı: 'dosya(satır,sütun): error TSxxxx: mesaj'
function ConvertFrom-TscLine([string]$Line, [string[]]$HookFiles = @()) {
  if ($Line -notmatch '^(?<file>[^(]+)\((?<line>\d+),\d+\): error (?<code>TS\d+): (?<msg>.*)$') {
    return $null
  }
  $file = $Matches.file.Trim() -replace '\\', '/'
  [ordered]@{
    file    = "${file}:$($Matches.line)"
    group   = Get-ModGroup $file $HookFiles
    message = "$($Matches.code) $($Matches.msg)".Substring(0, [Math]::Min(200, "$($Matches.code) $($Matches.msg)".Length))
  }
}

# mocha json raporundan başarısız testler.
function Get-FailedTests([string]$JsonPath, [string[]]$HookFiles = @()) {
  if (-not (Test-Path $JsonPath)) { return @() }
  try {
    $data = Get-Content $JsonPath -Raw | ConvertFrom-Json
  } catch {
    return @()
  }
  $failures = $data.PSObject.Properties['failures'] ? @($data.failures) : @()
  @($failures | ForEach-Object {
      $file = $_.PSObject.Properties['file'] ? [string]$_.file : ''
      $rel = ($file -replace '\\', '/') -replace '^.*?(?=ts/test-)', ''
      $err = $_.PSObject.Properties['err'] ? $_.err : $null
      $message = ($err -and $err.PSObject.Properties['message']) ? ([string]$err.message -split "`n")[0] : ''
      [ordered]@{
        title   = [string]$_.fullTitle
        group   = $rel ? (Get-ModGroup $rel $HookFiles) : ''
        message = $message.Substring(0, [Math]::Min(200, $message.Length))
      }
    })
}

function Get-CompatStatus($Conflicts, $Steps) {
  if (@($Conflicts).Count) { return 'conflict' }
  if (@($Steps | Where-Object { -not $_.ok }).Count) { return 'failed' }
  return 'ok'
}

function Format-CompatMarkdown($Report) {
  $label = @{ ok = 'UYUMLU'; conflict = 'ÇAKIŞMA'; failed = 'BAŞARISIZ' }[$Report.status]
  $lines = [System.Collections.Generic.List[string]]::new()
  $lines.Add("# Mod uyumluluk raporu: $($Report.tag)")
  $lines.Add('')
  $lines.Add("- Sonuç: **$label**")
  $lines.Add("- Temel sürüm: $($Report.base) -> hedef: $($Report.tag)")
  $lines.Add("- Kaynak: $($Report.source)")
  $lines.Add("- Tarih: $($Report.createdAt)")
  $lines.Add('')
  $lines.Add('## Adımlar')
  $lines.Add('')
  $lines.Add('| Adım | Sonuç | Süre (sn) |')
  $lines.Add('| --- | --- | --- |')
  foreach ($step in $Report.steps) {
    $lines.Add("| $($step.name) | $($step.ok ? 'geçti' : 'BAŞARISIZ') | $($step.seconds) |")
  }
  $lines.Add('')
  $lines.Add('## Çakışan dosyalar')
  $lines.Add('')
  if (@($Report.conflicts).Count) {
    foreach ($c in $Report.conflicts) {
      $hook = $c.hook ? " (MOD HOOK: $($c.groups -join ', '))" : ''
      $lines.Add("- ``$($c.file)``$hook")
    }
  } else { $lines.Add('Yok.') }
  $lines.Add('')
  $lines.Add('## Tip hataları')
  $lines.Add('')
  if (@($Report.typeErrors).Count) {
    foreach ($e in $Report.typeErrors) {
      $lines.Add("- [$($e.group)] ``$($e.file)``: $($e.message)")
    }
  } else { $lines.Add('Yok.') }
  $lines.Add('')
  $lines.Add('## Başarısız testler')
  $lines.Add('')
  if (@($Report.failedTests).Count) {
    foreach ($t in $Report.failedTests) {
      $why = $t.message ? ": $($t.message)" : ''
      $lines.Add("- [$($t.group)] $($t.title)$why")
    }
  } else { $lines.Add('Yok.') }
  $lines.Add('')
  $lines.Add('## Uyumsuz diye kapanan modlar')
  $lines.Add('')
  if (@($Report.incompatibleMods).Count) {
    foreach ($m in $Report.incompatibleMods) { $lines.Add("- ``$m``") }
  } elseif ($Report.mockRan) { $lines.Add('Yok.') } else { $lines.Add('Denetlenmedi (mock testleri çalışmadı).') }
  $lines.Add('')
  $lines.Add("Ayrıntılı çıktı: $($Report.log)")
  $lines -join "`n"
}

# --- Denetim ------------------------------------------------------------------

function Invoke-ModCompatCheck([string]$Tag, [string]$Source, [switch]$SkipMock) {
  $ErrorActionPreference = 'Stop'
  $PSNativeCommandUseErrorActionPreference = $false
  $repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $env:pnpm_config_verify_deps_before_run = 'false'
  Remove-Item Env:MODS_SCREENSHOT_DIR -ErrorAction SilentlyContinue

  Write-Host '==> Upstream sürümleri çekiliyor' -ForegroundColor Cyan
  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  git -C $repo fetch --tags --quiet upstream
  if ($LASTEXITCODE) { Write-Warning 'git fetch başarısız; yerel etiketlerle devam ediliyor.' }

  git -C $repo rev-parse --verify --quiet "$Source^{commit}" *> $null
  $sourceRef = $LASTEXITCODE ? 'HEAD' : $Source
  $sourceSha = (git -C $repo rev-parse $sourceRef).Trim()
  $base = (git -C $repo describe --tags --abbrev=0 --match 'v*' --exclude '*-*' $sourceSha).Trim()
  $target = if ($Tag) { $Tag } else {
    git -C $repo tag --list 'v*' --sort=-v:refname | Where-Object { $_ -notmatch '-' } | Select-Object -First 1
  }
  git -C $repo rev-parse --verify --quiet "$target^{commit}" *> $null
  if (-not $target -or $LASTEXITCODE) { throw "Etiket bulunamadı: $target" }
  if ($target -notmatch '^v\d+\.\d+\.\d+(-beta\.\d+)?$') { throw "Geçersiz etiket: $target" }

  $releaseDir = Join-Path $repo 'release'
  New-Item -ItemType Directory -Force $releaseDir | Out-Null
  $log = Join-Path $releaseDir "mod-compat-$target.log"
  Set-Content -Path $log -Value "mod-compat $target ($sourceRef $sourceSha)"

  # Kaynaktaki MOD HOOK'lu Signal dosyaları ve grupları.
  $hookGroups = @{}
  foreach ($line in (git -C $repo grep -n 'MOD HOOK' $sourceSha -- . ':!ts/mods' ':!scripts' ':!*.md')) {
    $rest = $line.Substring($sourceSha.Length + 1)
    $file = $rest.Substring(0, $rest.IndexOf(':'))
    $group = if ($rest -match 'ts/mods/([a-z]+)/') { $Matches[1] } else { 'core' }
    if (-not $hookGroups.ContainsKey($file)) { $hookGroups[$file] = [System.Collections.Generic.SortedSet[string]]::new() }
    [void]$hookGroups[$file].Add($group)
  }
  $hookFiles = [string[]]$hookGroups.Keys

  $steps = [System.Collections.Generic.List[object]]::new()
  $conflicts = @()
  $typeErrors = @()
  $failedTests = @()
  $incompatible = @()
  $mockRan = $false

  $work = Join-Path ([IO.Path]::GetTempPath()) "signal-mods-check-$target-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
  Write-Host "==> Geçici worktree: $work" -ForegroundColor Cyan
  git -C $repo worktree add --detach $work $sourceSha 2>&1 | Add-Content $log
  if ($LASTEXITCODE) { throw 'Geçici worktree oluşturulamadı.' }

  # Adım çalıştırıcı: çıktı loga, süre ve sonuç rapora.
  $runStep = {
    param([string]$Name, [scriptblock]$Block)
    Write-Host "==> $Name" -ForegroundColor Cyan
    Add-Content $log "`n===== $Name ====="
    $watch = [Diagnostics.Stopwatch]::StartNew()
    $output = & $Block 2>&1 | ForEach-Object { "$_" }
    $ok = $LASTEXITCODE -eq 0
    $output | Add-Content $log
    $steps.Add([ordered]@{ name = $Name; ok = $ok; seconds = [Math]::Round($watch.Elapsed.TotalSeconds) })
    return ,$output
  }

  Push-Location $work
  try {
    if ($base -ne $target) {
      # Tüm çakışmaları tek seferde: modların toplam farkını hedefe uygula.
      $merge = git merge-tree --write-tree --name-only --no-messages "--merge-base=$base" $target $sourceSha 2>&1
      $mergeConflicts = $LASTEXITCODE -eq 1 ? @($merge | Select-Object -Skip 1 | Where-Object { $_ }) : @()
      $null = & $runStep "rebase $base -> $target" { git rebase --onto $target $base }
      if (-not $steps[-1].ok) {
        $rebaseConflicts = @(git diff --name-only --diff-filter=U)
        git rebase --abort 2>&1 | Add-Content $log
        $conflicts = @(($mergeConflicts + $rebaseConflicts) | Sort-Object -Unique | ForEach-Object {
            [ordered]@{
              file   = $_
              hook   = $hookGroups.ContainsKey($_)
              groups = $hookGroups.ContainsKey($_) ? @($hookGroups[$_]) : @()
            }
          })
        if (-not $conflicts.Count) {
          $conflicts = @([ordered]@{ file = '(rebase başarısız, ayrıntı logda)'; hook = $false; groups = @() })
        }
      }
    } else {
      Write-Host "==> Kaynak zaten $target üstünde; rebase gerekmiyor" -ForegroundColor Cyan
    }

    if (-not $conflicts.Count) {
      $null = & $runStep 'install' { pnpm install --frozen-lockfile }
      if ($steps[-1].ok) { $null = & $runStep 'generate' { pnpm run generate } }
      if ($steps[-1].ok) {
        # MOD HOOK listesi kaynaktaki satır numaralarını taşır; hedefte tazele.
        $null = & $runStep 'list-mod-hooks' { node scripts/list-mod-hooks.mjs }
        $tsc = & $runStep 'tsc' { pnpm exec tsc --noEmit }
        # fs-xattr sadece macOS'ta kurulur; Windows'ta upstream kodu da bu hatayı verir.
        $typeErrors = @($tsc | Where-Object { $_ -match 'error TS' -and $_ -notmatch 'fs-xattr' } |
            ForEach-Object { ConvertFrom-TscLine $_ $hookFiles } | Where-Object { $_ })
        $steps[-1].ok = $typeErrors.Count -eq 0

        $unitJson = Join-Path $work 'mod-unit.json'
        $null = & $runStep 'birim testleri' {
          pnpm exec cross-env NODE_ENV=test NODE_OPTIONS=--import=tsx electron-mocha --extension ts --file ts/test-node/setup.dom.ts --recursive ts/test-node/mods --reporter json --reporter-option "output=$unitJson"
        }
        $failedTests += Get-FailedTests $unitJson $hookFiles

        if (-not $SkipMock) {
          $null = & $runStep 'build (stil + bundle)' {
            pnpm run build:styles:prod
            if (-not $LASTEXITCODE) { pnpm run build:rolldown }
          }
          if ($steps[-1].ok) {
            $mockJson = Join-Path $work 'mod-mock.json'
            $compatOut = Join-Path $work 'mod-incompatible.json'
            $env:MODS_COMPAT_OUT = $compatOut
            try {
              $null = & $runStep 'mock testleri' {
                pnpm exec cross-env LIBSIGNAL_TESTING=1 mocha --require ts/test-mock/setup-ci.node.ts 'ts/test-mock/mods/**/*_test.node.ts' --reporter json --reporter-option "output=$mockJson"
              }
            } finally {
              Remove-Item Env:MODS_COMPAT_OUT -ErrorAction SilentlyContinue
            }
            $mockRan = Test-Path $compatOut
            if ($mockRan) {
              $incompatible = @(Get-Content $compatOut -Raw | ConvertFrom-Json | ForEach-Object { [string]$_ })
            }
            $failedTests += Get-FailedTests $mockJson $hookFiles
          }
        }
      }
    }
  } finally {
    Pop-Location
    Write-Host '==> Geçici worktree siliniyor' -ForegroundColor Cyan
    git -C $repo worktree remove --force $work 2>&1 | Add-Content $log
    if (Test-Path $work) { Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue }
    git -C $repo worktree prune
  }

  $report = [ordered]@{
    version          = 1
    tag              = $target
    base             = $base
    source           = "$sourceRef $($sourceSha.Substring(0, 10))"
    createdAt        = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    status           = Get-CompatStatus $conflicts $steps
    conflicts        = @($conflicts)
    steps            = @($steps)
    typeErrors       = @($typeErrors)
    failedTests      = @($failedTests)
    incompatibleMods = @($incompatible)
    mockRan          = $mockRan
    log              = "release/mod-compat-$target.log"
  }
  $json = $report | ConvertTo-Json -Depth 6
  $mdPath = Join-Path $releaseDir "mod-compat-$target.md"
  $jsonPath = Join-Path $releaseDir "mod-compat-$target.json"
  Set-Content -Path $jsonPath -Value $json -Encoding utf8NoBOM
  Set-Content -Path $mdPath -Value (Format-CompatMarkdown $report) -Encoding utf8NoBOM

  # Kurulu modlu uygulama varsa "Mod sağlığı" ekranı için kopyala (klasör oluşturmaz).
  $appDir = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'Signal Mod'
  if (Test-Path $appDir) {
    Set-Content -Path (Join-Path $appDir 'mods-compat.json') -Value $json -Encoding utf8NoBOM
  }

  foreach ($step in $steps) {
    Write-Host ("    {0,-28} {1}" -f $step.name, ($step.ok ? 'geçti' : 'BAŞARISIZ'))
  }
  $color = $report.status -eq 'ok' ? 'Green' : 'Red'
  Write-Host "==> Sonuç: $($report.status). Rapor: $mdPath" -ForegroundColor $color
  return ($report.status -eq 'ok' ? 0 : 1)
}

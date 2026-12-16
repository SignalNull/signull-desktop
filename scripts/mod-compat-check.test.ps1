# SPDX-License-Identifier: AGPL-3.0-only
#
# mod-compat-check.ps1 saf yardımcılarının testi (Pester gerekmez):
#   pwsh scripts/mod-compat-check.test.ps1
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'mod-compat-check.ps1')

function Assert-Equal($Actual, $Expected, [string]$Name) {
  if ("$Actual" -ne "$Expected") { throw "$Name`: beklenen '$Expected', gelen '$Actual'" }
}

$hooks = @('app/main.main.ts')
Assert-Equal (Get-ModGroup 'ts/mods/media/x.dom.tsx') 'media' 'mod grubu'
Assert-Equal (Get-ModGroup 'ts\test-mock\mods\core\a_test.node.ts') 'core' 'test grubu'
Assert-Equal (Get-ModGroup 'ts/mods/registry.dom.ts') 'core' 'çekirdek dosya'
Assert-Equal (Get-ModGroup 'app/main.main.ts' $hooks) 'hook' 'kanca dosyası'
Assert-Equal (Get-ModGroup 'ts/util/x.std.ts' $hooks) 'signal' 'Signal dosyası'

$e = ConvertFrom-TscLine "ts/mods/chatlist/a.dom.tsx(12,5): error TS2339: Property 'x' does not exist." $hooks
Assert-Equal $e.file 'ts/mods/chatlist/a.dom.tsx:12' 'tsc dosya'
Assert-Equal $e.group 'chatlist' 'tsc grup'
Assert-Equal $e.message "TS2339 Property 'x' does not exist." 'tsc mesaj'
Assert-Equal (ConvertFrom-TscLine 'Found 3 errors.') '' 'tsc dışı satır'

$tmp = New-TemporaryFile
try {
  Set-Content $tmp '{"failures":[{"fullTitle":"mods/x kırılır","file":"C:\\r\\ts\\test-mock\\mods\\search\\s_test.node.ts","err":{"message":"Timeout\nayrıntı"}}],"passes":[]}'
  $failed = @(Get-FailedTests $tmp.FullName $hooks)
  Assert-Equal $failed.Count 1 'başarısız test sayısı'
  Assert-Equal $failed[0].group 'search' 'başarısız test grubu'
  Assert-Equal $failed[0].message 'Timeout' 'hata mesajının ilk satırı'
  Assert-Equal @(Get-FailedTests 'yok.json').Count 0 'rapor yoksa boş'
} finally {
  Remove-Item $tmp
}

Assert-Equal (Get-CompatStatus @(@{ file = 'a' }) @()) 'conflict' 'çakışma durumu'
Assert-Equal (Get-CompatStatus @() @(@{ ok = $true }, @{ ok = $false })) 'failed' 'başarısız adım'
Assert-Equal (Get-CompatStatus @() @(@{ ok = $true })) 'ok' 'uyumlu'

$md = Format-CompatMarkdown ([ordered]@{
    tag = 'v9.0.0'; base = 'v8.38.0'; source = 'mods abc'; createdAt = 'x'; status = 'conflict'
    steps = @(@{ name = 'rebase'; ok = $false; seconds = 1 })
    conflicts = @(@{ file = 'app/main.main.ts'; hook = $true; groups = @('core') })
    typeErrors = @(); failedTests = @(); incompatibleMods = @(); mockRan = $false; log = 'l'
  })
if ($md -notmatch '`app/main.main.ts` \(MOD HOOK: core\)') { throw "markdown çakışma satırı yok:`n$md" }

Write-Host 'mod-compat-check: tüm testler geçti' -ForegroundColor Green

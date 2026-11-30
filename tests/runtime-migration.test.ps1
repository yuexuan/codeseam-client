$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$root=Join-Path $env:TEMP ('codeseam-migration-fixture-' + [guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path (Join-Path $root 'backup\payload\guest') -Force
$backup=Join-Path $root 'backup'
$candidate=Join-Path $root 'candidate'
$oldHome=$env:USERPROFILE
$env:USERPROFILE=Join-Path $root 'User'
$script=(Resolve-Path (Join-Path $PSScriptRoot '../src-tauri/src/platform/windows/migration_restore.ps1')).Path
$key=New-Object byte[] 32
$rng=[Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($key) } finally { $rng.Dispose() }
function New-Entry($group,$file,$path,$text) {
  $bytes=[Text.Encoding]::UTF8.GetBytes($text)
  $aes=[Security.Cryptography.Aes]::Create()
  $aes.Key=$key
  $aes.GenerateIV()
  $encrypted=$aes.CreateEncryptor().TransformFinalBlock($bytes,0,$bytes.Length)
  $target=Join-Path $backup ('payload\guest\' + $file)
  [IO.File]::WriteAllBytes($target,[byte[]]($aes.IV + $encrypted))
  $aes.Dispose()
  @{group=$group;path=$path;file=$file;cipher=(Get-FileHash -LiteralPath $target).Hash;sha256=[Convert]::ToBase64String([Security.Cryptography.SHA256]::Create().ComputeHash($bytes))}
}
function Run-Restore($action) {
  $request=@{action=$action;backup=$backup;candidate=$candidate}
  $result=& ([ScriptBlock]::Create([IO.File]::ReadAllText($script))) | ConvertFrom-Json
  if (!$result.verified) { throw "$action returned no evidence" }
}
try {
  $entries=@(
    (New-Entry 'browser' '00000000.bin' 'Default\Bookmarks' 'fixture-bookmarks'),
    (New-Entry 'code' '00000001.bin' 'settings.json' '{}'),
    (New-Entry 'code' '00000002.bin' 'projects\example\session.jsonl' '{"fixture":1}')
  )
  $descriptor=@{schema=1;browser='edge';key=[Convert]::ToBase64String($key);entries=$entries} | ConvertTo-Json -Depth 7 -Compress
  $sealed=[Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($descriptor),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
  [IO.File]::WriteAllBytes((Join-Path $backup 'guest-manifest.dpapi'),$sealed)
  Run-Restore 'verify'
  Run-Restore 'restore'
  Run-Restore 'restore'
  Run-Restore 'stage_apps'
  Run-Restore 'plan'
  $settings=Join-Path $env:USERPROFILE '.claude\settings.json'
  if (Test-Path -LiteralPath $settings) { throw 'Staging changed live config' }
  $null=New-Item -ItemType Directory -Path (Split-Path $settings) -Force
  [IO.File]::WriteAllText($settings,'{"original":true}')
  $conflict=$false
  try { Run-Restore 'apps' } catch { $conflict=$_.Exception.Message -like '*本机已有*' }
  if (!$conflict) { throw 'Existing different settings were not protected' }
  [IO.File]::WriteAllText($settings,'{}')
  Run-Restore 'apps'
  Run-Restore 'apps'
  Run-Restore 'rollback_apps'
  if (!(Test-Path -LiteralPath $settings)) { throw 'Rollback touched existing config' }
  $session=Join-Path $env:USERPROFILE '.claude\projects\example\session.jsonl'
  if (Test-Path -LiteralPath $session) { throw 'Rollback left newly installed config' }
  $target=Join-Path $backup 'payload\guest\00000000.bin'
  [IO.File]::WriteAllText($target,'tampered')
  $rejected=$false
  try { Run-Restore 'verify' } catch { $rejected=$_.Exception.Message -like '*校验失败*' }
  if (!$rejected) { throw 'Tampered backup was accepted' }
  'PASS: encrypted payload, retry, app staging, conflicts, rollback, tamper rejection'
} finally {
  $env:USERPROFILE=$oldHome
  $resolved=(Resolve-Path -LiteralPath $root).Path
  if ((Split-Path $resolved -Parent) -eq (Resolve-Path -LiteralPath $env:TEMP).Path -and (Split-Path $resolved -Leaf) -match '^codeseam-migration-fixture-[a-f0-9]{32}$') {
      Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}

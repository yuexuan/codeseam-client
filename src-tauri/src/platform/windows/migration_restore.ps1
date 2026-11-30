$ErrorActionPreference = 'Stop'
$backup = [string]$request.backup
$candidate = [string]$request.candidate
if ($request.action -eq 'publish') {
    $name = 'Claude (CodeSeam).lnk'
    $shortcut = Join-Path $candidate ('Shortcuts\' + $name)
    $desktop = [Environment]::GetFolderPath('DesktopDirectory')
    Copy-Item -LiteralPath $shortcut -Destination (Join-Path $desktop $name) -Force
    @{published=$true} | ConvertTo-Json -Compress
    return
}
if ($request.action -eq 'close') {
    $path = Join-Path $candidate 'managed-profile.json'
    if (Test-Path -LiteralPath $path) {
        $profile = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
        $expected = Join-Path $candidate ($profile.browserId + '\User Data')
        if ($profile.browserId -notin @('edge','chrome') -or $profile.profilePath -ine $expected) { throw '候选 Profile 路径不一致。' }
        $running = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object {
            $_.CommandLine -and $_.CommandLine.IndexOf($expected,[StringComparison]::OrdinalIgnoreCase) -ge 0
        })
        if ($running.Count) { throw '请关闭本机专用浏览器窗口后继续。' }
    }
    @{closed=$true} | ConvertTo-Json -Compress
    return
}
Add-Type -AssemblyName System.Security
$sealed = [IO.File]::ReadAllBytes((Join-Path $backup 'guest-manifest.dpapi'))
$bytes = [Security.Cryptography.ProtectedData]::Unprotect($sealed,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
$descriptor = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
if ($descriptor.schema -ne 1 -or $descriptor.browser -notin @('edge','chrome')) { throw '无法识别加密备份清单。' }
$key = [Convert]::FromBase64String($descriptor.key)
$browser = if ($candidate) { Join-Path $candidate ($descriptor.browser + '\User Data') }
$roots = @{
    browser=$browser
    code=(Join-Path $env:USERPROFILE '.claude')
    desktop=(Join-Path $env:APPDATA 'Claude')
    'desktop-msix'=(Join-Path $env:LOCALAPPDATA 'Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude')
}
if ($request.action -eq 'stage_apps') {
    foreach ($group in @('code','desktop','desktop-msix')) {
        $roots[$group] = Join-Path $candidate ('RestoredApps\' + $group)
    }
}
$journalPath = Join-Path $backup 'created-apps.dpapi'
$journal = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
if ($request.action -in @('apps','rollback_apps') -and (Test-Path -LiteralPath $journalPath)) {
    $old = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($journalPath),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    foreach ($name in ([Text.Encoding]::UTF8.GetString($old) | ConvertFrom-Json)) { $null = $journal.Add($name) }
}
function Save-Journal {
    $data = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject @($journal) -Compress))
    $protected = [Security.Cryptography.ProtectedData]::Protect($data,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    $tmp = $journalPath + '.tmp'
    [IO.File]::WriteAllBytes($tmp,$protected)
    Move-Item -LiteralPath $tmp -Destination $journalPath -Force
}
function Get-MigrationTarget($Entry) {
    $root = $roots[$Entry.group]
    if (!$root -or $Entry.path -notmatch '^[^:/\\]+(?:\\[^:/\\]+)*$' -or ($Entry.path -split '\\') -contains '..' -or ($Entry.path -split '\\') -contains '.') {
        throw '备份文件路径无效。'
    }
    $root = [IO.Path]::GetFullPath($root)
    $target = [IO.Path]::GetFullPath((Join-Path $root $Entry.path))
    if (!$target.StartsWith($root.TrimEnd('\') + '\',[StringComparison]::OrdinalIgnoreCase)) { throw '备份文件路径超出目标目录。' }
    for ($path = $target; $path; $path = Split-Path $path) {
        if ((Test-Path -LiteralPath $path) -and ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw '目标路径包含重解析点。'
        }
    }
    return $target
}
function Get-ContentHash($stream) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [Convert]::ToBase64String($sha.ComputeHash($stream)) } finally { $sha.Dispose() }
}
function Test-ExistingFile($target,$entry) {
    if (!(Test-Path -LiteralPath $target)) { return $false }
    $file = [IO.File]::OpenRead($target)
    try { $hash=Get-ContentHash $file } finally { $file.Dispose() }
    if ($hash -ne $entry.sha256) { throw ('本机已有不同内容的 ' + $entry.group + ' 文件：' + [IO.Path]::GetFileName($target) + '。请先保留现有文件并移到其他位置，再重试。') }
    return $true
}
function Read-Payload($entry,$target) {
    if ($entry.file -notmatch '^\d{8}\.bin$') { throw '加密备份文件名无效。' }
    $path = Join-Path $backup ('payload\guest\' + $entry.file)
    if ((Get-FileHash -LiteralPath $path).Hash -cne $entry.cipher) { throw '加密备份完整性校验失败。' }
    $file = [IO.File]::OpenRead($path)
    $aes = [Security.Cryptography.Aes]::Create()
    try {
        $iv = New-Object byte[] 16
        if ($file.Read($iv,0,16) -ne 16) { throw '加密备份文件不完整。' }
        $aes.Key=$key
        $aes.IV=$iv
        $stream = [Security.Cryptography.CryptoStream]::new($file,$aes.CreateDecryptor(),'Read')
        try {
            if (!$target) {
                if ((Get-ContentHash $stream) -cne $entry.sha256) { throw '备份内容与清单不符。' }
                return
            }
            $null = [IO.Directory]::CreateDirectory((Split-Path $target))
            $tmp = $target + '.migration-' + [guid]::NewGuid().ToString('N')
            try {
                $output = [IO.File]::Open($tmp,'CreateNew','ReadWrite','None')
                try {
                    $stream.CopyTo($output)
                    $output.Position=0
                    if ((Get-ContentHash $output) -cne $entry.sha256) { throw '恢复文件与清单不符。' }
                } finally { $output.Dispose() }
                [IO.File]::Move($tmp,$target)
            } finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force } }
        } finally { $stream.Dispose() }
    } finally { $aes.Dispose(); $file.Dispose() }
}
$counts = @{browser=0;code=0;desktop=0}
$selected = [Collections.Generic.List[object]]::new()
$seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($entry in $descriptor.entries) {
    if (!$roots.ContainsKey($entry.group)) { throw '加密备份包含未知恢复范围。' }
    if (!$seen.Add($entry.group + ':' + $entry.path)) { throw '加密备份清单包含重复文件。' }
    $group = if ($entry.group -eq 'desktop-msix') { 'desktop' } else { $entry.group }
    $counts[$group]++
    if ($request.action -eq 'verify') { Read-Payload $entry $null; continue }
    if (($request.action -eq 'restore') -ne ($group -eq 'browser')) { continue }
    $target = Get-MigrationTarget $entry
    if ($request.action -eq 'rollback_apps') {
        if ($journal.Contains($entry.file) -and (Test-Path -LiteralPath $target -PathType Leaf)) {
            $file = [IO.File]::OpenRead($target)
            try { $hash = Get-ContentHash $file } finally { $file.Dispose() }
            if ($hash -ceq $entry.sha256) { Remove-Item -LiteralPath $target -Force }
        }
        continue
    }
    if (!(Test-ExistingFile $target $entry)) { $selected.Add(@{entry=$entry;target=$target}) }
}
if ($counts.browser -eq 0) { throw '加密备份中没有专用浏览器 Profile。' }
if ($request.action -in @('restore','stage_apps','apps')) {
    if ($request.action -eq 'apps' -and $selected.Count -gt 0) {
        if (@(Get-Process -Name 'claude','claude-code' -ErrorAction SilentlyContinue).Count) {
            throw '请关闭本机 Claude Code 和 Claude Desktop，再提交切换。'
        }
        foreach ($item in $selected) { $null = $journal.Add($item.entry.file) }
        Save-Journal
    }
    $created = [Collections.Generic.List[object]]::new()
    try {
        foreach ($item in $selected) {
            Read-Payload $item.entry $item.target
            $created.Add($item)
        }
        if ($request.action -eq 'stage_apps') {
            foreach ($entry in $descriptor.entries | Where-Object path -in @('settings.json','claude_desktop_config.json')) {
                $null = Get-Content -LiteralPath (Get-MigrationTarget $entry) -Raw | ConvertFrom-Json
            }
        }
    } catch {
        foreach ($item in $created) {
            if (Test-ExistingFile $item.target $item.entry) { Remove-Item -LiteralPath $item.target -Force }
        }
        throw
    }
}
if ($request.action -eq 'rollback_apps' -and (Test-Path -LiteralPath $journalPath)) {
    Remove-Item -LiteralPath $journalPath -Force
}
@{verified=$true; browser=$descriptor.browser; counts=$counts} | ConvertTo-Json -Compress

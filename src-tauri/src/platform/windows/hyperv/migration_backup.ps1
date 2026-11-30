$source = $request.config.profile
$backup = [string]$request.config.backup
$checkpoint = Get-Content -LiteralPath $recordPath -Raw | ConvertFrom-Json
if ($checkpoint.vmId -ne $source.runtimeId -or $source.browserId -notin @('edge','chrome')) {
    throw '正式浏览器与来源虚拟机不一致，无法备份。'
}
$vm = Get-VM -Id ([guid]$source.runtimeId) -ErrorAction Stop
if ($vm.State -ne 'Running') { throw '请先启动正式虚拟机，再开始切换。' }
Add-Type -AssemblyName System.Security
$key = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($key) } finally { $rng.Dispose() }
$keyText = [Convert]::ToBase64String($key)
$credential = Import-Clixml -LiteralPath (Join-Path $root 'guest-credential.xml')
$session = New-PSSession -VMId $vm.Id -Credential $credential -ErrorAction Stop
$stage = 'CodeSeam-Migration-' + [guid]::NewGuid().ToString('N')
try {
    $manifest = Invoke-Command -Session $session -ArgumentList $source.browserId,$source.profilePath,$keyText,$stage -ScriptBlock {
        param($Browser,$Profile,$KeyText,$Stage)
        $ErrorActionPreference = 'Stop'
        $user = Get-LocalUser -Name CodeSeam -ErrorAction Stop
        $desktop = Get-CimInstance Win32_UserProfile | Where-Object SID -eq $user.SID.Value | Select-Object -First 1
        if (!$desktop.LocalPath) { throw '未找到 Guest 桌面用户目录。' }
        $homePath = $desktop.LocalPath
        $expected = Join-Path $homePath ('AppData\Local\CodeSeam\Browser\' + $Browser + '\User Data')
        if ($Profile -ine $expected -or !(Test-Path -LiteralPath $Profile -PathType Container)) {
            throw 'Guest 专用浏览器 Profile 与正式基线不一致。'
        }
        $active = @(Get-CimInstance Win32_Process | Where-Object {
            $_.Name -match '^(claude|claude-code)\.exe$' -or
                ($_.Name -in @('msedge.exe','chrome.exe') -and $_.CommandLine -like "*$Profile*")
        })
        if ($active.Count) { throw 'Guest Claude 或专用浏览器仍在使用，请关闭后重试。' }
        $stagePath = Join-Path ([IO.Path]::GetTempPath()) $Stage
        $null = New-Item -Path $stagePath -ItemType Directory
        $entries = [Collections.Generic.List[object]]::new()
        function Add-MigrationPath($Group, $Base, $Relative, [string[]]$Extensions = @()) {
            $path = Join-Path $Base $Relative
            if (!(Test-Path -LiteralPath $path)) { return }
            $item = Get-Item -LiteralPath $path -Force
            for ($parent = $item; $parent; $parent = $parent.Parent) {
                if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw '迁移路径包含重解析点。' }
                if (!$parent.PSIsContainer) { $parent = $parent.Directory; if (!$parent) { break } }
                if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw '迁移路径包含重解析点。' }
            }
            if ($item.PSIsContainer) {
                foreach ($child in Get-ChildItem -LiteralPath $path -Force) {
                    Add-MigrationPath $Group $Base (Join-Path $Relative $child.Name) $Extensions
                }
                return
            }
            if ($Extensions.Count -and $item.Extension -notin $Extensions) { return }
            $name = '{0:D8}.bin' -f $entries.Count
            $aes = [Security.Cryptography.Aes]::Create()
            $aes.Key = [Convert]::FromBase64String($KeyText)
            $aes.GenerateIV()
            try {
                $file = [IO.File]::OpenRead($item.FullName)
                try {
                    $sha = [Security.Cryptography.SHA256]::Create()
                    try { $hash = [Convert]::ToBase64String($sha.ComputeHash($file)) } finally { $sha.Dispose() }
                    $file.Position = 0
                    $target = [IO.File]::Open((Join-Path $stagePath $name), 'CreateNew')
                    try {
                        $target.Write($aes.IV, 0, 16)
                        $crypto = [Security.Cryptography.CryptoStream]::new($target,$aes.CreateEncryptor(),'Write')
                        try { $file.CopyTo($crypto) } finally { $crypto.Dispose() }
                    } finally { $target.Dispose() }
                } finally { $file.Dispose() }
            } finally { $aes.Dispose() }
            $entries.Add(@{group=$Group;path=$Relative;file=$name;sha256=$hash;cipher=(Get-FileHash -LiteralPath (Join-Path $stagePath $name)).Hash})
        }
        foreach ($name in @('Preferences','Secure Preferences','Bookmarks','Bookmarks.bak','Cookies','Cookies-journal',
            'Network\Cookies','Network\Cookies-journal','Local Storage','IndexedDB','Session Storage',
            'Extensions','Local Extension Settings','Sync Extension Settings')) {
            Add-MigrationPath 'browser' $Profile ('Default\' + $name)
        }
        $code = Join-Path $homePath '.claude'
        Add-MigrationPath 'code' $code 'settings.json'
        Add-MigrationPath 'code' $code 'projects' @('.jsonl')
        foreach ($location in @('AppData\Roaming\Claude','AppData\Local\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude')) {
            $desktopData = Join-Path $homePath $location
            if (!(Test-Path -LiteralPath $desktopData -PathType Container)) { continue }
            $group = if ($location -like '*Packages*') { 'desktop-msix' } else { 'desktop' }
            Add-MigrationPath $group $desktopData 'claude_desktop_config.json'
            Add-MigrationPath $group $desktopData 'local-agent-mode-sessions' @('.json','.jsonl')
        }
        if (!@($entries | Where-Object group -eq 'browser').Count) { throw '来源专用浏览器没有可备份的 Profile 文件。' }
        @{path=$stagePath; entries=@($entries.ToArray())} | ConvertTo-Json -Depth 6 -Compress
    }
    $manifest = $manifest | ConvertFrom-Json
    $data = Join-Path $backup 'payload'
    $null = New-Item -Path $data -ItemType Directory
    Copy-Item -LiteralPath $manifest.path -Destination (Join-Path $data 'guest') -Recurse -FromSession $session
    $descriptor = @{schema=1; browser=$source.browserId; key=$keyText; entries=@($manifest.entries)}
    $bytes = [Text.Encoding]::UTF8.GetBytes(($descriptor | ConvertTo-Json -Depth 7 -Compress))
    $sealed = [Security.Cryptography.ProtectedData]::Protect($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    [IO.File]::WriteAllBytes((Join-Path $backup 'guest-manifest.dpapi'),$sealed)
    @{copied=$true} | ConvertTo-Json -Compress
} finally {
    try { Invoke-Command -Session $session -ArgumentList $stage -ScriptBlock {
        param($Stage)
        if ($Stage -notmatch '^CodeSeam-Migration-[a-f0-9]{32}$') { throw '备份临时目录标识无效。' }
        $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
        $path = [IO.Path]::GetFullPath((Join-Path $temp $Stage))
        if ((Split-Path $path) -ieq $temp.TrimEnd('\') -and (Test-Path -LiteralPath $path)) {
            Get-ChildItem -LiteralPath $path -File | Remove-Item -Force
            Remove-Item -LiteralPath $path -Force
        }
    } -ErrorAction SilentlyContinue } finally { Remove-PSSession $session }
}

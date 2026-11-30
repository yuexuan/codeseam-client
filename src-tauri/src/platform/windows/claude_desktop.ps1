# 即使当前以 Guest SYSTEM 身份运行，也将 MSIX 注册限定在交互式用户配置文件中。
function Get-ClaudeDesktopInstall([string]$DesktopHome) {
    $queryError = $null
    try {
        $user = @{}
        if ($DesktopHome -ine $env:USERPROFILE) {
            $profile = Get-CimInstance Win32_UserProfile -ErrorAction Stop |
                Where-Object LocalPath -eq $DesktopHome | Select-Object -First 1
            if (!$profile.SID) { throw '无法确定当前运行环境桌面用户的 SID' }
            $user.User = $profile.SID
        }
        $package = Get-AppxPackage -Name Claude @user -ErrorAction Stop |
            Where-Object PackageFamilyName -eq 'Claude_pzs8sxrjxfjjc' | Select-Object -First 1
        if ($package.InstallLocation) {
            $exe = Join-Path $package.InstallLocation 'app\Claude.exe'
            if (Test-Path -LiteralPath $exe -PathType Leaf -ErrorAction Stop) {
                return @{path=$exe; appId=($package.PackageFamilyName + '!Claude')}
            }
        }
    } catch { $queryError = $_ }
    $local = Join-Path $DesktopHome 'AppData\Local'
    $squirrel = Join-Path $local 'AnthropicClaude'
    $versions = Get-ChildItem $squirrel -Directory -Filter 'app-*' -ErrorAction SilentlyContinue |
        Sort-Object { try { [version]$_.Name.Substring(4) } catch { [version]'0.0' } } -Descending
    $paths = @($versions | ForEach-Object { Join-Path $_.FullName 'Claude.exe' }) +
        @((Join-Path $squirrel 'Claude.exe'), (Join-Path $local 'Programs\Claude\Claude.exe'))
    foreach ($path in $paths) {
        if (Test-Path -LiteralPath $path -PathType Leaf) { return @{path=$path} }
    }
    if ($queryError) { throw $queryError }
}
function Test-ClaudeDesktopPath([string]$Path) {
    return $Path -match '\\(?:AnthropicClaude\\|Claude\\app-|Programs\\Claude\\|WindowsApps\\(?:Claude_[^\\]+__pzs8sxrjxfjjc|Anthropic[^\\]*)\\)'
}

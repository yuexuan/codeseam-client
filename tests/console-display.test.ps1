$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../src-tauri/src/platform/windows/hyperv/console_display.ps1')
$directory = Join-Path ([IO.Path]::GetTempPath()) ('codeseam-display-' + [guid]::NewGuid().ToString('N'))
$id = [guid]::NewGuid().ToString()
try {
    $cases = @(
        @{ Name='small laptop'; Width=1366; Height=728; ExpectedWidth=960; ExpectedHeight=540 },
        @{ Name='1080p'; Width=1920; Height=1040; ExpectedWidth=1376; ExpectedHeight=774 },
        @{ Name='1440p'; Width=2560; Height=1380; ExpectedWidth=1600; ExpectedHeight=900 },
        @{ Name='4K'; Width=3840; Height=2080; ExpectedWidth=1600; ExpectedHeight=900 },
        @{ Name='ultrawide'; Width=3440; Height=1380; ExpectedWidth=1600; ExpectedHeight=900 },
        @{ Name='portrait'; Width=1080; Height=1880; ExpectedWidth=800; ExpectedHeight=450 }
    )
    foreach ($case in $cases) {
        $size = Get-GuestConsoleDesktopSize $case.Width $case.Height
        if ($size.Width -ne $case.ExpectedWidth -or $size.Height -ne $case.ExpectedHeight) { throw ('Unexpected desktop size: ' + $case.Name) }
        if ($size.Width -gt $case.Width * 0.75 -or $size.Height -gt $case.Height * 0.75) { throw ('Desktop leaves insufficient host space: ' + $case.Name) }
        if ($size.Width * 9 -ne $size.Height * 16) { throw ('Desktop aspect ratio changed: ' + $case.Name) }
    }
    $tiny = Get-GuestConsoleDesktopSize 240 240
    if ($tiny.Width -ne 200 -or $tiny.Height -ne 200) { throw 'Preserve the minimum supported desktop size on unusually small work areas' }
    $size = Get-GuestConsoleDesktopSize 2560 1380
    Save-GuestConsoleDisplay $id $size.Width $size.Height $directory
    $path = Join-Path $directory ('vmconnect.rdp.' + $id + '.config')
    $document = [xml](Get-Content -LiteralPath $path -Raw)
    $section = $document.configuration.'Microsoft.Virtualization.Client.RdpOptions'
    function Value($name) { $section.SelectSingleNode("setting[@name='$name']/value").InnerText }
    if ((Value 'SaveButtonChecked') -ne 'True' -or (Value 'SavedConfigExists') -ne 'True') { throw 'Settings must skip the connection prompt' }
    if ((Value 'DesktopSize') -ne '1600, 900' -or (Value 'FullScreen') -ne 'False' -or (Value 'UseAllMonitors') -ne 'False') { throw 'Default must fit a single monitor work area' }
    $resource = $document.CreateElement('setting'); $resource.SetAttribute('name','ClipboardRedirection'); $resource.SetAttribute('type','System.Boolean'); $resource.InnerXml='<value>False</value>'; $null=$section.AppendChild($resource)
    $section.SelectSingleNode("setting[@name='FullScreen']/value").InnerText='True'
    $document.Save($path)
    $size = Get-GuestConsoleDesktopSize 1366 728
    Save-GuestConsoleDisplay $id $size.Width $size.Height $directory
    $document = [xml](Get-Content -LiteralPath $path -Raw)
    $section = $document.configuration.'Microsoft.Virtualization.Client.RdpOptions'
    if ((Value 'DesktopSize') -ne '960, 540' -or (Value 'ClipboardRedirection') -ne 'False' -or (Value 'FullScreen') -ne 'True') { throw 'Screen changes must preserve resource and display mode preferences' }
    'PASS: adaptive desktop sizing, aspect ratio, large-screen cap, per-VM settings and saved preferences'
} finally {
    $resolved = [IO.Path]::GetFullPath($directory)
    if (!$resolved.StartsWith([IO.Path]::GetTempPath(), [StringComparison]::OrdinalIgnoreCase) -or (Split-Path $resolved -Leaf) -notlike 'codeseam-display-*') { throw 'Unexpected test directory' }
    Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction SilentlyContinue
}

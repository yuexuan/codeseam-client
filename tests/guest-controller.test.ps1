$ErrorActionPreference = 'Stop'
$controller = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../src-tauri/src/platform/windows/hyperv/virtual_runtime.ps1'))
$ast = [scriptblock]::Create($controller).Ast
$elevation = $ast.EndBlock.Statements | Where-Object { $_ -is [Management.Automation.Language.IfStatementAst] } | Select-Object -First 1
$tryStatement = $elevation.Clauses[0].Item2.Statements | Where-Object { $_ -is [Management.Automation.Language.TryStatementAst] }
$waitBody = $tryStatement.Body.Extent.Text
$waitBody = $waitBody.Substring(1, $waitBody.Length - 2)
$testRoot = Join-Path $env:TEMP ('codeseam-controller-test-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $testRoot
$outputPath = Join-Path $testRoot 'result.json'
$wrapperPath = Join-Path $testRoot 'controller.ps1'
$childPath = Join-Path $testRoot 'child.ps1'
$childIdPath = Join-Path $testRoot 'child-id.txt'
[IO.File]::WriteAllText($childPath, 'Start-Sleep -Seconds 30')
$worker = @'
$child = Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile', '-File', ('"' + $PSScriptRoot + '\child.ps1"')) -PassThru
$child.Id | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'child-id.txt')
'{"ready":true}' | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'result.json')
'@
[IO.File]::WriteAllText($wrapperPath, $worker)
function Start-Process {
    param($FilePath,$Verb,$WindowStyle,$ArgumentList,[switch]$PassThru,[switch]$Wait)
    if ($Wait) { throw 'Elevation must not wait for the whole process tree' }
    Microsoft.PowerShell.Management\Start-Process -FilePath $FilePath -WindowStyle $WindowStyle -ArgumentList $ArgumentList -PassThru
}
try {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $result = & ([scriptblock]::Create($waitBody)) | ConvertFrom-Json
    if (!$result.ready -or $timer.Elapsed.TotalSeconds -ge 15) { throw 'Controller did not return promptly' }
    $childId = [int](Get-Content -LiteralPath $childIdPath -Raw)
    if (!(Get-Process -Id $childId -ErrorAction SilentlyContinue)) { throw 'Console descendant must remain alive after controller completion' }
    $body = "throw 'Guest 节点复验失败'"
    $requestData = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('{}'))
    $escapedPath = $outputPath.Replace("'", "''")
    foreach ($statement in $elevation.Clauses[0].Item2.Statements) {
        if ($statement -is [Management.Automation.Language.AssignmentStatementAst] -and $statement.Left.Extent.Text -eq '$wrapped') {
            . ([scriptblock]::Create($statement.Extent.Text))
        }
    }
    [IO.File]::WriteAllText($wrapperPath, $wrapped, [Text.UTF8Encoding]::new($true))
    $failed = Microsoft.PowerShell.Management\Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile', '-File', ('"' + $wrapperPath + '"')) -PassThru
    if (!$failed.WaitForExit(10000)) { throw 'Failed controller did not exit promptly' }
    $failed.Refresh()
    if ($failed.ExitCode -eq 0 -or [IO.File]::ReadAllText($outputPath + '.err') -ne 'Guest 节点复验失败') { throw 'Elevation must return only the original error message' }
    'PASS: independent console lifetime and real Guest errors across elevated stream redirection'
} finally {
    if (Test-Path -LiteralPath $childIdPath) {
        $childId = [int](Get-Content -LiteralPath $childIdPath -Raw)
        Stop-Process -Id $childId -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $wrapperPath,$childPath,$childIdPath,$outputPath,($outputPath + '.err') -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $testRoot -ErrorAction SilentlyContinue
}

# 使用真实检查点和进度文件验证初始化操作，不执行 Hyper-V 操作。
& {
    $fixture = Join-Path $env:TEMP ('codeseam-rebind-' + [guid]::NewGuid().ToString('N'))
    $root = Join-Path $fixture 'Virtual'
    $null = New-Item -ItemType Directory -Path $root
    $recordPath = Join-Path $root 'checkpoint.json'
    $progressPath = Join-Path $root 'guest-progress.json'
    $baselinePath = Join-Path $root 'candidate-baseline.json'
    $providerPath = Join-Path $fixture 'virtual-node-v1.dpapi'
    $body = $controller.Substring($controller.IndexOf('function Save-Checkpoint'))
    $body = $body.Replace('# GUEST_BROWSER', '@{reused=$true} | ConvertTo-Json; return')
    $run = [scriptblock]::Create("`$ErrorActionPreference = 'Stop'`n" + $body)
    $old = @{id='first'; exitIp='192.0.2.1'}
    $target = @{windowsId='Tokyo Standard Time'; ianaId='Asia/Tokyo'}
    $vmId = [guid]::NewGuid().ToString()
    $fixtureState = @{active=$false; starts=0; fail=$false}
    function Get-ScheduledTask {
        param($TaskName)
        if ($fixtureState.active) { return @{State='Running'} }
    }
    function Start-Sleep {
        if ([IO.File]::ReadAllText($providerPath) -ne 'old' -or !(Test-Path -LiteralPath $baselinePath)) {
            throw 'The previous worker lost its configuration while still running'
        }
        $fixtureState.active = $false
    }
    function New-ScheduledTaskAction { param($Execute,$Argument) }
    function New-ScheduledTaskPrincipal { param($UserId,$LogonType,$RunLevel) }
    function New-ScheduledTaskSettingsSet { param($ExecutionTimeLimit,$MultipleInstances,[switch]$AllowStartIfOnBatteries,[switch]$DontStopIfGoingOnBatteries) }
    function Register-ScheduledTask { param($TaskName,$Action,$Principal,$Settings,[switch]$Force) }
    function Start-ScheduledTask {
        param($TaskName)
        $saved = Get-Content -LiteralPath $recordPath -Raw | ConvertFrom-Json
        if ($TaskName -ne ('CodeSeam-Initialize-' + $vmId) -or !$saved.deployed -or $saved.vmId -ne $vmId) { throw 'Expected reuse of deployed Windows' }
        if ($saved.node.id -ne $selected.id -or $saved.node.exitIp -ne $selected.exitIp -or $saved.timezoneTarget.windowsId -ne $target.windowsId) { throw 'Worker received the wrong target' }
        if ((Test-Path -LiteralPath $progressPath) -or (Test-Path -LiteralPath $baselinePath)) { throw 'Old completion evidence is still visible' }
        if ([IO.File]::ReadAllText($providerPath) -ne 'new') { throw 'Worker received the wrong provider' }
        if ($fixtureState.fail) { throw 'fixture launch failure' }
        $fixtureState.starts++
    }
    try {
        foreach ($selected in @(@{id='second';exitIp=$old.exitIp}, @{id=$old.id;exitIp='192.0.2.2'})) {
            @{phase='guest'; name='candidate'; deployed=$true; vmId=$vmId; node=$old} | ConvertTo-Json | Set-Content -LiteralPath $recordPath
            @{ready=$true; desktopSetupVersion=3; nodeId=$old.id; exitIp=$old.exitIp} | ConvertTo-Json | Set-Content -LiteralPath $progressPath
            '{}' | Set-Content -LiteralPath $baselinePath
            [IO.File]::WriteAllText($providerPath, 'old')
            $request = @{action='initialize';config=@{node=$selected; timezoneTarget=$target; encryptedProvider='bmV3'}}
            $fixtureState.active = $true
            $fixtureState.fail = $true
            try { & $run; throw 'Expected a launch failure' } catch { if ($_.Exception.Message -ne 'fixture launch failure') { throw } }
            $fixtureState.fail = $false
            $result = & $run | ConvertFrom-Json
            if (!$result.started) { throw 'A retry must start the worker for the new target' }
            @{ready=$true; desktopSetupVersion=3; nodeId=$selected.id; exitIp=$selected.exitIp} | ConvertTo-Json | Set-Content -LiteralPath $progressPath
            $result = & $run | ConvertFrom-Json
            if (!$result.reused) { throw 'Matching verified progress should use the readiness check' }
        }
        if ($fixtureState.starts -ne 2) { throw 'Unexpected number of worker launches' }
        'PASS: changed node or exit refreshes the existing Guest, waits for active work and retries a failed launch'
    } finally {
        Remove-Item -LiteralPath $recordPath,$progressPath,$baselinePath,$providerPath,(Join-Path $root 'guest-worker.ps1') -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $root
        Remove-Item -LiteralPath $fixture
    }
}

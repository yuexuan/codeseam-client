# 管理会话属于 CodeSeamAgent。清理操作需在当前登录的桌面账户下运行，
# 确保 HKCU、用户配置目录和 DPAPI 都指向同一账户。
$operation = $request.config.action
$ids = @($request.config.ids | Where-Object { $_ })
if ($operation -notin @('scan', 'clean', 'restore') -or @($ids | Where-Object { $_ -notin @('code','desktop','env') }).Count) {
    throw '无效的 Claude 清理操作。'
}
$task = 'CodeSeam-Claude-' + [guid]::NewGuid().ToString('N')
$folder = Invoke-Command -Session $session -ArgumentList $task -ScriptBlock {
    param($task)
    $sid = (Get-LocalUser -Name CodeSeam -ErrorAction Stop).SID.Value
    $profile = (Get-ItemProperty -LiteralPath ("HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\" + $sid)).ProfileImagePath
    $dir = Join-Path ([Environment]::ExpandEnvironmentVariables($profile)) ('AppData\Local\Temp\' + $task)
    [IO.Directory]::CreateDirectory($dir).FullName
}
try {
    Copy-Item -LiteralPath $request.config.helper -Destination (Join-Path $folder 'cleanup.exe') -ToSession $session -ErrorAction Stop
    Invoke-Command -Session $session -ArgumentList $folder,$task,$operation,($ids -join ' ') -ScriptBlock {
        param($folder,$task,$operation,$ids)
        $ErrorActionPreference = 'Stop'
        $output = Join-Path $folder 'report.txt'
        $action = New-ScheduledTaskAction -Execute (Join-Path $folder 'cleanup.exe') -Argument ('--guest-claude-cleanup "' + $output + '" ' + $operation + ' ' + $ids)
        $principal = New-ScheduledTaskPrincipal -UserId 'CodeSeam' -LogonType Interactive -RunLevel Limited
        Register-ScheduledTask -TaskName $task -Action $action -Principal $principal | Out-Null
        try {
            Start-ScheduledTask -TaskName $task
            $deadline = [DateTime]::UtcNow.AddMinutes(2)
            do {
                Start-Sleep -Milliseconds 250
                $info = Get-ScheduledTaskInfo -TaskName $task
                $state = (Get-ScheduledTask -TaskName $task).State
                if ($state -ne 'Running' -and $info.LastRunTime.Year -gt 2000) {
                    if (!(Test-Path -LiteralPath $output)) { throw 'Guest 桌面账户无法执行 Claude 配置操作。' }
                    $report = [IO.File]::ReadAllText($output)
                    if ($info.LastTaskResult -ne 0) { throw $report }
                    $report
                    return
                }
            } while ([DateTime]::UtcNow -lt $deadline)
            throw 'Guest Claude 配置操作超时，请重新扫描。'
        } finally {
            Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
            Unregister-ScheduledTask -TaskName $task -Confirm:$false
        }
    }
} finally {
    Invoke-Command -Session $session -ArgumentList $folder -ScriptBlock {
        param($folder)
        foreach ($name in 'cleanup.exe','report.txt') {
            Remove-Item -LiteralPath (Join-Path $folder $name) -Force -ErrorAction SilentlyContinue
        }
        [IO.Directory]::Delete($folder)
    }
}

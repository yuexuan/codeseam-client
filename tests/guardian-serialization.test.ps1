$ErrorActionPreference = 'Stop'
$hostPath = Join-Path $PSScriptRoot '../src-tauri/src/platform/windows/guardian/guardian_host.ps1'
$hostAst = [scriptblock]::Create([IO.File]::ReadAllText($hostPath)).Ast
$assignment = @($hostAst.FindAll({
    param($node)
    $node -is [Management.Automation.Language.AssignmentStatementAst] -and
        $node.Left.Extent.Text -eq '$result' -and $node.Right.Extent.Text.Contains('heartbeat=')
}, $true))
if ($assignment.Count -ne 1) { throw 'Expected one production Guardian status assignment' }
$publish = [scriptblock]::Create($assignment[0].Extent.Text + '; $result | ConvertTo-Json -Depth 28 -Compress')
# Start-Job 使用与 Guest 状态传递相同的反序列化集合。
$job = Start-Job {
    [pscustomobject]@{checks=@()}
    [pscustomobject]@{checks=@(@{id='browser';status='satisfied'})}
    [pscustomobject]@{checks=@(@{id='dns';status='satisfied'},@{id='browser';status='satisfied'})}
}
try {
    $statuses = @($job | Wait-Job | Receive-Job -ErrorAction Stop)
    $at = [DateTime]::UtcNow
    $config = @{generation='fixture';runtimeId='fixture'}
    $vm = $null; $vmState = 'Running'; $state = 'locked'; $reason = 'browser version changed'; $events = @()
    foreach ($fresh in @($true, $false)) {
        for ($count = 0; $count -lt $statuses.Count; $count++) {
            $last = $statuses[$count]
            $snapshot = & $publish | ConvertFrom-Json
            $expectedCount = if ($fresh) { $count } else { 0 }
            if ($snapshot.checks -isnot [array] -or $snapshot.checks.Count -ne $expectedCount) {
                throw "Guardian checks must remain an array: fresh=$fresh, count=$count"
            }
            if ($fresh -and $count -and $snapshot.checks[-1].id -ne 'browser') {
                throw 'Guardian serialization lost a check'
            }
            if ($snapshot.error -ne $reason) { throw 'Guardian serialization lost the failure reason' }
        }
    }
    'PASS: fresh/stale Guardian checks remain arrays for zero, one and multiple deserialized checks'
} finally {
    Remove-Job $job -Force
}

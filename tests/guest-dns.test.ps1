$ErrorActionPreference = 'Stop'
. ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path $PSScriptRoot '../src-tauri/src/platform/windows/hyperv/guest_install.ps1'))))

function Invoke-Command { param($Session,$ScriptBlock,$ErrorAction) & $ScriptBlock }
function Start-Sleep { param($Seconds) }
function Resolve-DnsName {
    param($Name,$Type,[switch]$DnsOnly,[switch]$NoHostsFile,[switch]$QuickTimeout,[switch]$TcpOnly,$Server,$ErrorAction)
    if ($Server -and $script:mode -eq 'upstream') { throw 'SERVFAIL' }
    if (!$Server -and $TcpOnly -and $script:mode -eq 'system') { throw 'TCP failed' }
    [pscustomobject]@{Type='A';IPAddress='192.0.2.10'}
}
function Get-NetAdapter {
    foreach ($i in 1,2) { [pscustomobject]@{ifIndex=$i;Status='Up';InterfaceGuid="{$i}"} }
}
function Get-DnsClientServerAddress {
    param($InterfaceIndex,$AddressFamily)
    [pscustomobject]@{InterfaceIndex=$InterfaceIndex;ServerAddresses=$script:servers[$InterfaceIndex]}
}
function Get-ItemProperty {
    param($LiteralPath)
    @{NameServer=$(if ($LiteralPath.EndsWith('{2}')) { '192.0.2.2,192.0.2.3' })}
}
function Set-DnsClientServerAddress {
    param($ServerAddresses,[switch]$ResetServerAddresses)
    process {
        $script:writes++
        $script:servers[$_.InterfaceIndex] = if ($ResetServerAddresses) { '192.0.2.1' } else { $ServerAddresses }
    }
}
foreach ($script:mode in 'upstream','system','working') {
    $script:servers = @{1=@('192.0.2.1');2=@('192.0.2.2','192.0.2.3')}
    $script:writes = 0
    $result = Set-GuestVerifiedDns 'fixture'
    if ($script:mode -eq 'working') {
        if ($result.status -ne 'satisfied' -or $script:writes -ne 2) { throw 'Working DNS must be applied and verified' }
    } else {
        if ($result.status -ne 'deferred' -or $script:servers[1] -ne '192.0.2.1' -or ($script:servers[2] -join ',') -ne '192.0.2.2,192.0.2.3') { throw 'Deferral must preserve static and DHCP DNS' }
        if ($script:mode -eq 'upstream' -and $script:writes -ne 0) { throw 'Unavailable resolver must never be installed' }
        if ($script:mode -eq 'system' -and $script:writes -ne 4) { throw 'Failed effective query must restore both adapters' }
    }
}
'PASS: upstream failure leaves adapters untouched, system query failure restores DNS, verified DNS succeeds'

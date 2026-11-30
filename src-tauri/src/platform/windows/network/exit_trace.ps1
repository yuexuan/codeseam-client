function Get-CodeSeamExitTrace([int]$TimeoutSec) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $lastError = $null
    $invalid = $null
    $partial = $null
    foreach ($url in ('__EXIT_TRACE_ENDPOINTS__' -split '\s+')) {
        try {
            $body = (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec $TimeoutSec -ErrorAction Stop).Content
        } catch { $lastError = $_.Exception.Message; continue }
        $lines = @($body -split "`n" | Where-Object { $_.StartsWith('ip=') })
        $ip = $null
        $raw = if ($lines.Count -eq 1) { $lines[0].Substring(3).Trim() }
        if (!$raw -or ![Net.IPAddress]::TryParse($raw, [ref]$ip) -or
            ($ip.AddressFamily -eq 'InterNetwork' -and $raw -ne $ip.ToString())) {
            $invalid = '出口检测未返回唯一有效的 IP'
            continue
        }
        $locations = @($body -split "`n" | Where-Object { $_.StartsWith('loc=') })
        $country = $null
        if ($locations.Count -eq 1 -and $locations[0].Trim() -cmatch '^loc=([A-Z]{2})$' -and $Matches[1] -ne 'XX') {
            $country = $Matches[1]
        }
        $exit = @{ip=$ip.ToString(); country=$country}
        if ($country) { return $exit }
        if (!$partial) { $partial = $exit }
    }
    if ($partial) { return $partial }
    if ($invalid) { throw $invalid }
    throw [TimeoutException]::new('出口探测暂时不可用：' + $lastError)
}

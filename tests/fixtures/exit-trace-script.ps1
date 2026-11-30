function Expand-ExitTraceScript([string]$Script) {
    $src = Join-Path $PSScriptRoot '../../src-tauri/src'
    $helper = [IO.File]::ReadAllText((Join-Path $src 'platform/windows/network/exit_trace.ps1'))
    $urls = [IO.File]::ReadAllText((Join-Path $src 'domain/exit_trace_endpoints.txt')).Trim()
    $Script.Replace('# EXIT_TRACE_HELPER', $helper).Replace('__EXIT_TRACE_ENDPOINTS__', $urls)
}

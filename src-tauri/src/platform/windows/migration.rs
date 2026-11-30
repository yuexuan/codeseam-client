use super::{hyperv, powershell};
use serde_json::{json, Value};
use std::{path::Path, time::Duration};

pub(crate) fn backup(profile: &Value, folder: &Path) -> Result<Value, String> {
    hyperv::run(
        "migration_backup",
        json!({ "profile": profile, "backup": folder }),
        None,
    )?;
    run("verify", folder, None)
}

pub(crate) fn run(action: &str, folder: &Path, candidate: Option<&Path>) -> Result<Value, String> {
    powershell::request(
        include_str!("migration_restore.ps1"),
        &json!({ "action": action, "backup": folder, "candidate": candidate }),
        Duration::from_secs(540),
    )
}

pub(crate) fn detect_browser(browser: &str) -> Result<bool, String> {
    let script = r#"
        $relative = switch ($request.browser) {
            'edge' { 'Microsoft\Edge\Application\msedge.exe' }
            'chrome' { 'Google\Chrome\Application\chrome.exe' }
            default { throw '无法识别来源浏览器类型' }
        }
        $found = @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA) |
            Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ $relative) -PathType Leaf) }
        [bool]$found | ConvertTo-Json -Compress
    "#;
    powershell::request(
        script,
        &json!({ "browser": browser }),
        Duration::from_secs(30),
    )
}

use super::mihomo_process;
use super::powershell;
use crate::{domain::nodes::NodeSummary, infrastructure::vault};
use serde_json::{json, Value};
use std::{path::Path, time::Duration};

pub(super) const DRIVER: &str = include_str!("browser.ps1");
pub(super) fn worker() -> String {
    powershell::with_exit_trace(include_str!("browser_worker.ps1"))
}

pub(crate) fn guest_request(
    browser: &str,
    action: &str,
    node: &NodeSummary,
    locked: bool,
) -> Value {
    json!({"browser":browser,"action":action,"node":node,"runtimeLocked":locked,"script":DRIVER,"worker":worker()})
}

pub(crate) fn run_native(
    browser: &str,
    action: &str,
    node: &NodeSummary,
    timezone: &super::runtime::TimezoneTarget,
    node_config: Value,
    locked: bool,
    profile_root: Option<&Path>,
    migration_pending: bool,
) -> Result<String, String> {
    let root = vault::dir()?;
    let default_profile_root = root.join("Browser/native");
    let profile_root = profile_root.unwrap_or(&default_profile_root);
    let request = json!({
        "root": profile_root,
        "desktopPath": migration_pending.then(|| profile_root.join("Shortcuts")),
        "browser": browser, "action": action, "runtimeLocked": locked,
        "nodeId": node.id, "nodeName": node.name, "exitIp": node.exit_ip,
        "timezoneTarget": timezone, "nodeConfig": node_config,
        "mihomo": mihomo_process::binary_path(&root.join("mihomo")), "worker": worker(),
    });
    let result: Value = powershell::request(DRIVER, &request, Duration::from_secs(720))?;
    Ok(result.to_string())
}

#[cfg(all(test, windows))]
mod tests;

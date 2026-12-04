mod application;
mod desktop;
mod domain;
mod infrastructure;
mod platform;

pub use desktop::{export_bindings, run};

pub fn network_helper(token: &str) -> i32 {
    platform::network::helper(token)
}
pub fn claude_cleanup_report(action: &str, ids: Vec<String>) -> Result<String, String> {
    let report = application::claude::execute(action, ids)?;
    serde_json::to_string(&report).map_err(|e| e.to_string())
}

pub fn uninstall() -> Result<(), String> {
    application::recovery::restore_cli()?;
    application::recovery::finish_legacy_session()
}

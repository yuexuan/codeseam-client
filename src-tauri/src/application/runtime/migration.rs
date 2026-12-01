use crate::{
    application::{browser, nodes, runtime},
    domain::nodes::NodeSummary,
    infrastructure::vault,
    platform,
};
use serde_json::{json, Value};
use std::{path::PathBuf, time::SystemTime};

pub(crate) fn is_to_native(record: &Value) -> bool {
    record["virtualRuntime"] == true && record["reconfiguration"]["virtualRuntime"] == false
}

fn state(record: &Value) -> &Value {
    &record["reconfiguration"]["migration"]
}

pub(crate) fn prepare_backup(record: &Value, progress: &dyn Fn(&str)) -> Result<Value, String> {
    progress("close");
    super::management::observe(record, "pause_apps")?;
    progress("backup");
    let id = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos()
        .to_string();
    let path = vault::dir()?.join("RuntimeHistory").join(&id);
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    platform::migration::backup(&record["baseline"]["profile"], &path)?;
    progress("verify");
    let evidence = platform::migration::run("verify", &path, None)?;
    Ok(json!({"id":id,"browser":evidence["browser"],"counts":evidence["counts"]}))
}

pub(crate) fn shutdown_source(record: &mut Value) -> Result<(), String> {
    id(state(record))?;
    let result = super::management::observe(record, "exit_runtime")?;
    if result["state"] != "Off" || result["stopped"] != true {
        return Err("来源虚拟机尚未正常关机，请检查 Hyper-V 状态后重试关机".into());
    }
    record["reconfiguration"]["migration"]["sourceStopped"] = json!(true);
    Ok(())
}

fn folder(record: &Value) -> Result<PathBuf, String> {
    Ok(vault::dir()?
        .join("RuntimeHistory")
        .join(id(state(record))?))
}

fn id(migration: &Value) -> Result<&str, String> {
    migration["id"]
        .as_str()
        .filter(|id| !id.is_empty() && id.bytes().all(|byte| byte.is_ascii_digit()))
        .ok_or_else(|| "请先完成迁移备份及校验".into())
}

pub(crate) fn browser_root(record: &Value) -> Result<Option<PathBuf>, String> {
    let migration = if is_to_native(record) {
        state(record)
    } else {
        &record["nativeMigration"]
    };
    if migration.is_null() {
        return Ok(None);
    }
    Ok(Some(
        vault::dir()?
            .join("Browser")
            .join(format!("migration-{}", id(migration)?)),
    ))
}

pub(crate) fn close_candidate(record: &Value) -> Result<(), String> {
    if let Some(root) = browser_root(record)? {
        platform::migration::run("close", &folder(record)?, Some(&root))?;
    }
    Ok(())
}

fn source_country(record: &Value, source: Option<&NodeSummary>) -> Result<String, String> {
    record["nodeCountry"]["code"]
        .as_str()
        .map(str::to_owned)
        .or_else(|| {
            let node = source?;
            (node.exit_ip.as_deref()
                == record["baseline"]["profile"]["verification"]["exitIp"].as_str())
            .then(|| node.country_code.clone())
            .flatten()
        })
        .filter(|code| code.len() == 2 && !code.eq_ignore_ascii_case("XX"))
        .ok_or_else(|| "无法核对原环境出口国家，请先复验原节点".into())
}

pub(crate) fn select(record: &mut Value, target: &str) -> Result<(), String> {
    id(state(record))?;
    if state(record)["restored"] == true {
        return Err("数据已恢复。如需更换节点，请取消此切换任务后重新开始".into());
    }
    let snapshot = nodes::read()?;
    let source_id = record["baseline"]["profile"]["nodeId"].as_str();
    let source = snapshot
        .nodes
        .iter()
        .find(|node| Some(node.id.as_str()) == source_id);
    let country = source_country(record, source)?;
    let target = nodes::recovery::validate_switch(&snapshot, target)?;
    if !target
        .country_code
        .as_deref()
        .is_some_and(|code| code.eq_ignore_ascii_case(&country))
    {
        return Err("请选择原出口国家内已通过连接测试的节点".into());
    }
    nodes::verify_runtime_exit(target)?;
    nodes::select(target.id.clone())?;
    record["reconfiguration"]["migration"]["nodeId"] = json!(target.id);
    Ok(())
}

pub(crate) fn restore(record: &mut Value) -> Result<(), String> {
    let root = browser_root(record)?.ok_or("缺少本机候选 Profile")?;
    let report = candidate_runtime(record)?;
    if !platform::migration::detect_browser(browser_id(record)?)? {
        return Err("请先在本机安装与来源相同的专用浏览器，再重新检测".into());
    }
    if state(record)["restored"] != true {
        platform::migration::run("restore", &folder(record)?, Some(&root))?;
        platform::migration::run("stage_apps", &folder(record)?, Some(&root))?;
        record["reconfiguration"]["migration"]["restored"] = json!(true);
    }
    record["reconfiguration"]["migration"]["runtimeRevision"] = json!(report.revision);
    Ok(())
}

pub(crate) fn verify(record: &mut Value) -> Result<(), String> {
    if state(record)["restored"] != true {
        return Err("请先恢复备份".into());
    }
    let report = candidate_runtime(record)?;
    let root = browser_root(record)?.ok_or("缺少本机候选 Profile")?;
    close_candidate(record)?;
    let backup = folder(record)?;
    platform::migration::run("verify", &backup, None)?;
    platform::migration::run("plan", &backup, Some(&root))?;
    let selected = browser_id(record)?.to_string();
    let result = browser::execute(false, selected, "confirm".into())?;
    let proof: Value = serde_json::from_str(&result).map_err(|error| error.to_string())?;
    if proof["profile"]["verification"]["ok"] != true
        || proof["profile"]["verification"]["exitIp"].as_str() != report.node.exit_ip.as_deref()
    {
        return Err("本机专用浏览器或出口验收未通过".into());
    }
    let migration = &mut record["reconfiguration"]["migration"];
    migration["runtimeRevision"] = json!(report.revision);
    migration["verified"] = json!(true);
    migration["loginOpened"] = Value::Null;
    migration["loginConfirmed"] = Value::Null;
    Ok(())
}

pub(crate) fn invalidate_verification(record: &mut Value) {
    let migration = &mut record["reconfiguration"]["migration"];
    if migration.is_object() {
        migration["verified"] = Value::Null;
        migration["loginOpened"] = Value::Null;
        migration["loginConfirmed"] = Value::Null;
    }
}

pub(crate) fn open_login(record: &mut Value) -> Result<(), String> {
    verified_runtime(record)?;
    browser::execute(
        false,
        browser_id(record)?.to_string(),
        "migration_login".into(),
    )?;
    record["reconfiguration"]["migration"]["loginOpened"] = json!(true);
    Ok(())
}

pub(crate) fn confirm_login(record: &mut Value) -> Result<(), String> {
    verified_runtime(record)?;
    if state(record)["loginOpened"] != true {
        return Err("请先在候选专用浏览器中确认登录".into());
    }
    close_candidate(record)?;
    record["reconfiguration"]["migration"]["loginConfirmed"] = json!(true);
    Ok(())
}

pub(crate) fn validate_commit(record: &Value, browser: &str) -> Result<(), String> {
    if state(record)["sourceStopped"] != true {
        return Err("来源虚拟机尚未确认关机".into());
    }
    let power = super::management::observe(record, "power_state")?;
    if power["state"] != "Off" {
        return Err("来源虚拟机已再次启动。请正常关闭该虚拟机后重新确认切换".into());
    }
    verified_runtime(record)?;
    if state(record)["loginConfirmed"] != true || browser_id(record)? != browser {
        return Err("请先完成本机验收并确认登录状态".into());
    }
    close_candidate(record)
}

pub(crate) fn apply_apps(record: &Value) -> Result<(), String> {
    let root = browser_root(record)?.ok_or("缺少本机候选 Profile")?;
    platform::migration::run("apps", &folder(record)?, Some(&root))?;
    Ok(())
}

pub(crate) fn rollback_apps(record: &Value) -> Result<(), String> {
    if let Some(root) = browser_root(record)? {
        let backup = folder(record)?;
        if backup.join("created-apps.dpapi").is_file() {
            platform::migration::run("rollback_apps", &backup, Some(&root))?;
        }
    }
    Ok(())
}

pub(crate) fn publish_shortcut(record: &Value) -> Result<(), String> {
    let root = browser_root(record)?.ok_or("缺少本机候选 Profile")?;
    platform::migration::run("publish", &folder(record)?, Some(&root))?;
    Ok(())
}

pub(crate) fn browser_id(record: &Value) -> Result<&str, String> {
    state(record)["browser"]
        .as_str()
        .ok_or_else(|| "缺少备份浏览器类型".into())
}

pub(crate) fn detect_browser(record: &Value) -> Result<Value, String> {
    let browser = browser_id(record)?;
    Ok(json!({"browser":browser,"installed":platform::migration::detect_browser(browser)?}))
}

fn candidate_runtime(record: &Value) -> Result<crate::domain::runtime::RuntimeReport, String> {
    id(state(record))?;
    let report = runtime::read()?;
    if !report.ready || !report.confirmed || state(record)["nodeId"] != report.node.id {
        return Err("本机环境或已选节点已变化，请返回准备本机并重新检测".into());
    }
    let snapshot = nodes::read()?;
    let source_id = record["baseline"]["profile"]["nodeId"].as_str();
    let source = snapshot
        .nodes
        .iter()
        .find(|node| Some(node.id.as_str()) == source_id);
    let country = source_country(record, source)?;
    if !report
        .node
        .country_code
        .as_deref()
        .is_some_and(|code| code.eq_ignore_ascii_case(&country))
    {
        return Err("目标节点出口国家已变化，请复验后重新选择".into());
    }
    Ok(report)
}

fn verified_runtime(record: &Value) -> Result<(), String> {
    let report = candidate_runtime(record)?;
    if state(record)["verified"] != true || state(record)["runtimeRevision"] != report.revision {
        return Err("请重新执行本机验收".into());
    }
    Ok(())
}

//! 日常状态观察和单一候选运行环境；仅在最终校验通过后提交。
use crate::infrastructure::vault;
use serde_json::{json, Value};
use super::migration;

pub(crate) use crate::platform::guardian::app_action;

pub fn observe(record: &Value, action: &str) -> Result<Value, String> {
    if action == "pause_apps" {
        let result = app_action(record, "stop", "", true)?;
        if result["stopped"] != true {
            return Err("仍有身份无法确认的进程，未暂停守护，请先保存并手动关闭后重试".into());
        }
        app_action(record, "suspend", "", false)?;
        crate::application::guardian::stop(record)?;
        return Ok(result);
    }
    let mut value = crate::platform::runtime::snapshot(record, action)?;
    if record["virtualRuntime"] == true || matches!(action, "read_browser" | "unlock_apps") {
        return Ok(value);
    }
    let runtime = crate::application::runtime::read()?;
    for (id, source) in [("exit", "exit"), ("dns", "dns")] {
        if let Some(check) = runtime.checks.iter().find(|c| c.id == source) {
            if let Some(target) = value["checks"]
                .as_array_mut()
                .and_then(|checks| checks.iter_mut().find(|c| c["id"] == id))
            {
                target["value"] = json!(check.value);
                target["status"] =
                    serde_json::to_value(&check.status).map_err(|e| e.to_string())?;
                target["label"] = json!(
                    if matches!(check.status, crate::domain::Status::Satisfied) {
                        "已复验"
                    } else {
                        "待复验"
                    }
                );
            }
        }
    }
    value["exitIp"] = json!(runtime.node.exit_ip);
    value["runtime"] = serde_json::to_value(runtime).map_err(|e| e.to_string())?;
    Ok(value)
}
fn now() -> String {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("system time")
        .as_secs()
        .to_string()
}

pub fn begin(record: &mut Value, input: &Value, progress: &dyn Fn(&str)) -> Result<(), String> {
    if record["nodeRepair"].is_object() {
        return Err("请先完成节点修复后再切换运行环境".into());
    }
    if record["reconfiguration"].is_object() {
        return Err("已有运行环境重新配置任务，请继续或取消该任务".into());
    }
    let target = input["virtualRuntime"]
        .as_bool()
        .ok_or("缺少目标运行环境")?;
    // 任何准备操作前，先保留不可变的正式基线和 Native 检查点。
    let backup = format!(
        "RuntimeHistory/{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_nanos()
    );
    std::fs::create_dir_all(vault::dir()?.join(&backup)).map_err(|e| e.to_string())?;
    for name in [
        "workbench-v1.dpapi",
        "runtime-v1.dpapi",
        "virtual-node-v1.dpapi",
        "proxy-nodes-v1.dpapi",
        "preferences-v1.dpapi",
    ] {
        if let Some(bytes) = vault::read(name)? {
            vault::save(&format!("{backup}/{name}"), &bytes)?;
        }
    }
    let payload = if record["virtualRuntime"] == true && !target {
        match migration::prepare_backup(record, progress) {
            Ok(payload) => payload,
            Err(error) => {
                return match resume(record) {
                    Ok(()) => Err(error),
                    Err(resume_error) => Err(format!("{error}；原环境恢复启动失败：{resume_error}")),
                };
            }
        }
    } else {
        observe(record, "pause_apps")?;
        Value::Null
    };
    record["reconfiguration"] = json!({"virtualRuntime":target,"startedAt":now(),"backup":backup});
    if !payload.is_null() {
        record["reconfiguration"]["migration"] = payload;
    }
    Ok(())
}

pub(crate) fn resume(record: &Value) -> Result<(), String> {
    observe(record, "unlock_apps")?;
    crate::application::guardian::ensure(record, false)
}

pub fn cancel(record: &mut Value) -> Result<(), String> {
    let backup = record["reconfiguration"]["backup"]
        .as_str()
        .ok_or("没有待取消的运行环境任务")?;
    if migration::is_to_native(record) {
        migration::close_candidate(record)?;
        migration::rollback_apps(record)?;
        if let Some(id) = record["baseline"]["profile"]["nodeId"].as_str() {
            crate::application::nodes::select(id.to_string())?;
        }
    }
    if let Some(bytes) = vault::read(&format!("{backup}/runtime-v1.dpapi"))? {
        vault::save("runtime-v1.dpapi", &bytes)?;
    } else {
        vault::remove("runtime-v1.dpapi")?;
    }
    if migration::is_to_native(record) && record["reconfiguration"]["migration"].is_object() {
        // 先启动原 Guest，启动失败时保留任务供重试，随后才能解锁原应用。
        observe(record, "start")?;
    }
    record["reconfiguration"] = Value::Null;
    record["observation"] = Value::Null;
    Ok(())
}

pub fn validate_confirmation(
    previous: Option<&Value>,
    target: Option<bool>,
) -> Result<bool, String> {
    if let Some(record) = previous {
        if !record["reconfiguration"].is_object() {
            return Err("已有正式基线，请从工作台查看当前环境".into());
        }
        if record["reconfiguration"]["virtualRuntime"].as_bool() != target {
            return Err("目标运行环境与重新配置任务不一致".into());
        }
    }
    target.ok_or_else(|| "缺少运行环境".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn replacement_requires_explicit_switch_and_the_selected_target() {
        assert!(validate_confirmation(None, Some(true)).is_ok());
        assert!(validate_confirmation(Some(&json!({"virtualRuntime":true})), Some(false)).is_err());
        let old = json!({"virtualRuntime":true,"reconfiguration":{"virtualRuntime":false}});
        assert!(validate_confirmation(Some(&old), Some(true)).is_err());
        assert!(validate_confirmation(Some(&old), Some(false)).is_ok());
        let same = json!({"virtualRuntime":true,"reconfiguration":{"virtualRuntime":true}});
        assert!(validate_confirmation(Some(&same), Some(true)).is_ok());
        assert_eq!(old["virtualRuntime"], true);
    }
    #[test]
    #[cfg(windows)]
    fn cancel_restores_checkpoint_and_keeps_formal_baseline_and_guest_data() {
        let _guard = crate::infrastructure::TEST_HOME_LOCK.lock().unwrap();
        let root = std::env::temp_dir().join(format!("codeseam-reconfigure-{}", now()));
        let prior = std::env::var_os("CODESEAM_TEST_DATA_DIR");
        std::env::set_var("CODESEAM_TEST_DATA_DIR", &root);
        let outcome = std::panic::catch_unwind(|| {
            let data = vault::dir().unwrap();
            std::fs::create_dir_all(data.join("RuntimeHistory/test")).unwrap();
            std::fs::create_dir_all(data.join("Virtual")).unwrap();
            std::fs::write(data.join("Virtual/kept-profile.txt"), b"old guest data").unwrap();
            vault::save("RuntimeHistory/test/runtime-v1.dpapi", b"old checkpoint").unwrap();
            vault::save("runtime-v1.dpapi", b"candidate checkpoint").unwrap();
            let mut record = json!({"virtualRuntime":true,"baseline":{"profileId":"original"},"reconfiguration":{"virtualRuntime":false,"backup":"RuntimeHistory/test"}});
            cancel(&mut record).unwrap();
            assert_eq!(
                vault::read("runtime-v1.dpapi").unwrap().unwrap(),
                b"old checkpoint"
            );
            assert_eq!(record["virtualRuntime"], true);
            assert_eq!(record["baseline"]["profileId"], "original");
            assert!(record["reconfiguration"].is_null());
            assert_eq!(
                std::fs::read(data.join("Virtual/kept-profile.txt")).unwrap(),
                b"old guest data"
            );
        });
        match prior {
            Some(value) => std::env::set_var("CODESEAM_TEST_DATA_DIR", value),
            None => std::env::remove_var("CODESEAM_TEST_DATA_DIR"),
        };
        let resolved = root.canonicalize().unwrap();
        assert!(resolved.starts_with(std::env::temp_dir().canonicalize().unwrap()));
        std::fs::remove_dir_all(resolved).unwrap();
        if let Err(panic) = outcome {
            std::panic::resume_unwind(panic);
        }
    }
}

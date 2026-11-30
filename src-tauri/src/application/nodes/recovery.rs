//! 独立于初始化向导的节点维护流程。
use crate::application::{browser, runtime, runtime::management};
use crate::domain::nodes::{NodeSnapshot, NodeSummary};
use crate::infrastructure::vault;
use serde_json::{json, Value};

pub fn validate_switch<'a>(
    snapshot: &'a NodeSnapshot,
    id: &str,
) -> Result<&'a NodeSummary, String> {
    let target = snapshot
        .nodes
        .iter()
        .find(|node| node.id == id)
        .ok_or("节点已不存在，请刷新后重试")?;
    if snapshot
        .nodes
        .iter()
        .any(|node| matches!(node.status.as_str(), "testing" | "queued"))
    {
        return Err("请等待节点测试完成后再切换".into());
    }
    target.validate_exit()?;
    Ok(target)
}

pub fn selected_target(snapshot: &NodeSnapshot) -> Result<&NodeSummary, String> {
    validate_switch(
        snapshot,
        snapshot
            .selected_id
            .as_deref()
            .ok_or("请选择节点并完成出口测试")?,
    )
}

pub fn backup(record: &mut Value) -> Result<(), String> {
    if record["reconfiguration"].is_object() {
        return Err("请先完成或取消运行环境切换".into());
    }
    if record["nodeRepair"].is_object() {
        return Ok(());
    }
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos()
        .to_string();
    let backup = format!("RuntimeHistory/node-{stamp}");
    std::fs::create_dir_all(vault::dir()?.join(&backup)).map_err(|e| e.to_string())?;
    for name in [
        "workbench-v1.dpapi",
        "runtime-v1.dpapi",
        "virtual-node-v1.dpapi",
    ] {
        if let Some(bytes) = vault::read(name)? {
            vault::save(&format!("{backup}/{name}"), &bytes)?;
        }
    }
    record["nodeRepair"] = json!({"backup": backup});
    Ok(())
}

pub fn apply(record: &Value, node: &NodeSummary) -> Result<(Value, Value, Value), String> {
    let virtual_runtime = record["virtualRuntime"] == true;
    management::observe(record, "pause_apps")?;
    let runtime = if virtual_runtime {
        runtime::virtual_runtime::execute(
            "repair_node".into(),
            json!({"profile": record["baseline"]["profile"]}).to_string(),
        )?;
        Value::Null
    } else {
        let report = runtime::read()?;
        if !report.ready {
            let issues = report
                .checks
                .iter()
                .filter(|check| check.blocking)
                .map(|check| format!("{}：{}", check.label, check.value))
                .collect::<Vec<_>>()
                .join("；");
            return Err(format!("本机环境与新节点不匹配，请处理后重试：{issues}"));
        }
        serde_json::to_value(runtime::confirm(report.revision)?).map_err(|e| e.to_string())?
    };
    let browser = record["baseline"]["profile"]["browserId"]
        .as_str()
        .ok_or("浏览器记录无效")?;
    browser::prepare(virtual_runtime, browser.into())?;
    let baseline: Value = serde_json::from_str(&browser::execute(
        virtual_runtime,
        browser.into(),
        "confirm".into(),
    )?)
    .map_err(|e| e.to_string())?;
    if baseline["profile"]["nodeId"] != node.id
        || baseline["profile"]["verification"]["exitIp"].as_str() != node.exit_ip.as_deref()
    {
        return Err("应用期间节点或出口已变化，请重新测试后重试".into());
    }
    Ok((
        baseline,
        runtime,
        json!({"code":node.country_code,"region":node.region}),
    ))
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    #[test]
    fn daily_switch_accepts_verified_exits_across_countries() {
        use crate::domain::nodes::{NodeSnapshot, NodeSummary, ProxyRuntime};
        let node = |id: &str, country: Option<&str>| NodeSummary {
            id: id.into(),
            name: id.into(),
            protocol: "socks5".into(),
            region: None,
            country_code: country.map(str::to_string),
            latency: Some(68),
            exit_ip: Some("192.0.2.1".into()),
            status: "connected".into(),
            error: None,
        };
        let mut snapshot = NodeSnapshot {
            nodes: vec![
                node("base", Some("sg")),
                node("same", Some("SG")),
                node("foreign", Some("us")),
                node("unknown", None),
            ],
            selected_id: Some("base".into()),
            runtime: ProxyRuntime {
                running: Some(false),
                version: None,
            },
        };
        assert!(validate_switch(&snapshot, "same").is_ok());
        assert!(validate_switch(&snapshot, "foreign").is_ok());
        assert!(validate_switch(&snapshot, "unknown").is_err());
        assert!(validate_switch(&snapshot, "missing").is_err());
        snapshot.nodes[1].exit_ip = Some("invalid".into());
        assert!(validate_switch(&snapshot, "same").is_err());
        snapshot.nodes[1].exit_ip = Some("192.0.2.1".into());
        snapshot.nodes[0].status = "testing".into();
        assert!(validate_switch(&snapshot, "same")
            .unwrap_err()
            .contains("等待"));
    }
    #[test]
    fn repair_backup_survives_failure_and_retry_without_replacing_the_baseline() {
        let _guard = crate::infrastructure::TEST_HOME_LOCK.lock().unwrap();
        let directory =
            std::env::temp_dir().join(format!("codeseam-node-repair-{}", std::process::id()));
        let previous = std::env::var_os("CODESEAM_TEST_DATA_DIR");
        std::env::set_var("CODESEAM_TEST_DATA_DIR", &directory);
        let outcome = std::panic::catch_unwind(|| {
            vault::save("workbench-v1.dpapi", b"original baseline").unwrap();
            vault::save("virtual-node-v1.dpapi", b"original provider").unwrap();
            let mut record =
                json!({"baseline":{"profile":{"profileId":"keep"}},"virtualRuntime":true});
            backup(&mut record).unwrap();
            let checkpoint = record["nodeRepair"].clone();
            let path = checkpoint["backup"].as_str().unwrap();
            assert_eq!(
                vault::read(&format!("{path}/workbench-v1.dpapi"))
                    .unwrap()
                    .unwrap(),
                b"original baseline"
            );
            assert_eq!(
                vault::read(&format!("{path}/virtual-node-v1.dpapi"))
                    .unwrap()
                    .unwrap(),
                b"original provider"
            );
            assert!(selected_target(&crate::application::nodes::read().unwrap())
                .unwrap_err()
                .contains("测试"));
            backup(&mut record).unwrap();
            assert_eq!(record["nodeRepair"], checkpoint);
            assert_eq!(record["baseline"]["profile"]["profileId"], "keep");
            assert_eq!(
                vault::read("workbench-v1.dpapi").unwrap().unwrap(),
                b"original baseline"
            );
            let mut switching = json!({"reconfiguration":{"virtualRuntime":false}});
            assert!(backup(&mut switching).is_err());
        });
        match previous {
            Some(value) => std::env::set_var("CODESEAM_TEST_DATA_DIR", value),
            None => std::env::remove_var("CODESEAM_TEST_DATA_DIR"),
        }
        let resolved = directory.canonicalize().unwrap();
        assert!(resolved.starts_with(std::env::temp_dir().canonicalize().unwrap()));
        std::fs::remove_dir_all(resolved).unwrap();
        if let Err(error) = outcome {
            std::panic::resume_unwind(error);
        }
    }
}

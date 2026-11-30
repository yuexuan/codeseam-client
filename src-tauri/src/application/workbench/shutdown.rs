use super::{guardian, load, management};
use serde_json::{json, Value};

/// 所有退出入口共用这套流程。进度只在操作完成后推进，
/// 应用和 Guest 停止前始终保持防护。
pub(crate) fn prepare_exit(force: bool, progress: impl Fn(&str, &str)) -> Result<String, String> {
    let Some(record) = load()? else {
        return Ok(json!({"stopped":true,"remaining":[]}).to_string());
    };
    run(
        record["virtualRuntime"] == true,
        &progress,
        |step| match step {
            "apps" => management::app_action(&record, "exit", "", force),
            "runtime" => management::observe(&record, "exit_runtime"),
            "guardian" => {
                if record["virtualRuntime"] != true {
                    management::app_action(&record, "shutdown", "", false)?;
                }
                guardian::stop(&record)?;
                Ok(json!({"stopped":true}))
            }
            _ => unreachable!(),
        },
    )
    .map(|result| result.to_string())
}

fn run(
    virtual_runtime: bool,
    progress: &impl Fn(&str, &str),
    mut operation: impl FnMut(&str) -> Result<Value, String>,
) -> Result<Value, String> {
    if !virtual_runtime {
        progress("runtime", "skipped");
    }
    for step in ["apps", "runtime", "guardian"] {
        if step == "runtime" && !virtual_runtime {
            continue;
        }
        progress(step, "running");
        let result = operation(step)?;
        if step == "apps" {
            let remaining = result["remaining"]
                .as_array()
                .ok_or("无法确认受管应用已退出，请重试")?;
            if !remaining.is_empty() {
                progress(step, "waiting");
                return Ok(json!({"stopped":false,"remaining":remaining}));
            }
        }
        if result["stopped"] != true {
            return Err("关闭操作尚未完成，请重试".into());
        }
        progress(step, "completed");
    }
    Ok(json!({"stopped":true,"remaining":[]}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[test]
    fn progress_tracks_operations_and_native_never_stops_the_host() {
        for virtual_runtime in [false, true] {
            let events = RefCell::new(Vec::new());
            let result = run(
                virtual_runtime,
                &|step, status| events.borrow_mut().push(format!("{step}:{status}")),
                |step| {
                    events.borrow_mut().push(format!("do:{step}"));
                    Ok(json!({"stopped":true,"remaining":[]}))
                },
            )
            .unwrap();
            let mut expected = Vec::new();
            if !virtual_runtime {
                expected.push("runtime:skipped");
            }
            expected.extend(["apps:running", "do:apps", "apps:completed"]);
            if virtual_runtime {
                expected.extend(["runtime:running", "do:runtime", "runtime:completed"]);
            }
            expected.extend(["guardian:running", "do:guardian", "guardian:completed"]);
            assert_eq!(*events.borrow(), expected);
            assert_eq!(result["stopped"], true);
        }
    }

    #[test]
    fn remaining_apps_preserve_guest_and_guardian() {
        let events = RefCell::new(Vec::new());
        let remaining = json!({"stopped":false,"remaining":[{"id":17,"app":"desktop"}]});
        let result = run(
            true,
            &|step, status| events.borrow_mut().push(format!("{step}:{status}")),
            |step| {
                assert_eq!(step, "apps");
                Ok(remaining.clone())
            },
        )
        .unwrap();
        assert_eq!(result, remaining);
        assert_eq!(*events.borrow(), ["apps:running", "apps:waiting"]);
    }

    #[test]
    fn failure_does_not_report_completion_or_continue() {
        for failed in ["apps", "runtime", "guardian"] {
            let events = RefCell::new(Vec::new());
            let result = run(
                true,
                &|step, status| events.borrow_mut().push(format!("{step}:{status}")),
                |step| {
                    if step == failed {
                        Err("fixture failure".into())
                    } else {
                        Ok(json!({"stopped":true,"remaining":[]}))
                    }
                },
            );
            assert_eq!(result.unwrap_err(), "fixture failure");
            assert_eq!(
                events.borrow().last().unwrap(),
                &format!("{failed}:running")
            );
        }
    }

    #[test]
    fn incomplete_or_conflicting_results_never_advance_shutdown() {
        for result in [
            json!({"stopped":true}),
            json!({"stopped":false,"remaining":[]}),
        ] {
            assert!(run(true, &|_, _| {}, |step| {
                assert_eq!(step, "apps");
                Ok(result.clone())
            })
            .is_err());
        }
        let remaining = json!([{ "id": 17, "app": "desktop" }]);
        let result = run(true, &|_, _| {}, |step| {
            assert_eq!(step, "apps");
            Ok(json!({"stopped":true,"remaining":remaining}))
        })
        .unwrap();
        assert_eq!(result["stopped"], false);
        assert_eq!(result["remaining"], remaining);
    }
}

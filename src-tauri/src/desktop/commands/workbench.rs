use super::*;
use tauri::Emitter;
#[tauri::command]
#[specta::specta]
pub async fn workbench_operation(
    app: tauri::AppHandle,
    state: tauri::State<'_, Operations>,
    action: String,
    payload: String,
) -> Result<String, AppError> {
    let started = Instant::now();
    let operation = format!("workbench_{}", action);
    let _guard = state.wait(&operation).await?;
    let exit = action == "exit_prepare";
    let progress_app = app.clone();
    let result = tokio::task::spawn_blocking(move || {
        if exit {
            let input: serde_json::Value =
                serde_json::from_str(&payload).map_err(|_| "工作台请求无效".to_string())?;
            application::workbench::prepare_exit(input["force"] == true, |step, status| {
                let _ = progress_app.emit(
                    "exit-progress",
                    serde_json::json!({"step":step,"status":status}),
                );
            })
        } else {
            application::workbench::execute_with_progress(action, payload, &|step| {
                let _ = progress_app.emit("migration-preparation", step);
            })
        }
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|r| r);
    let result = finish(&operation, started, result)?;
    if exit
        && serde_json::from_str::<serde_json::Value>(&result).is_ok_and(|v| {
            v["stopped"] == true
                && v["remaining"]
                    .as_array()
                    .is_some_and(|items| items.is_empty())
        })
    {
        app.exit(0);
    }
    Ok(result)
}

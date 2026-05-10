use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FrontendLogLevel {
    Debug,
    Error,
    Info,
    Trace,
    Warn,
}

#[tauri::command]
pub fn write_frontend_log(level: FrontendLogLevel, message: String, details: Option<String>) {
    let details = details
        .filter(|value| !value.trim().is_empty())
        .map(|value| format!(" {}", value))
        .unwrap_or_default();
    let message = format!("{}{}", message, details);

    match level {
        FrontendLogLevel::Debug => log::debug!(target: "frontend", "{}", message),
        FrontendLogLevel::Error => log::error!(target: "frontend", "{}", message),
        FrontendLogLevel::Info => log::info!(target: "frontend", "{}", message),
        FrontendLogLevel::Trace => log::trace!(target: "frontend", "{}", message),
        FrontendLogLevel::Warn => log::warn!(target: "frontend", "{}", message),
    }
}

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

use tauri::{AppHandle, Manager, Result};

pub fn configure_main_window(app: &AppHandle) -> Result<()> {
    let window = app.get_webview_window("main").expect("main window should exist");

    #[cfg(target_os = "macos")]
    macos::apply(window)?;

    #[cfg(target_os = "windows")]
    windows::apply(window)?;

    Ok(())
}

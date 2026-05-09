use tauri::{Result, WebviewWindow};

pub fn apply(window: WebviewWindow) -> Result<()> {
    window.set_shadow(false)?;
    Ok(())
}

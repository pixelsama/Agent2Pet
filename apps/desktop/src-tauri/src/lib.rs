mod config;
mod event_server;
mod frontend_log;
mod platform;
mod protocol;
mod state;

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager,
};

use crate::{config::AppConfig, event_server::spawn_event_server};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Trace)
                        .build(),
                )?;
            }

            let config = AppConfig::from_env();
            platform::configure_main_window(&app.handle())?;
            configure_tray(app.handle().clone())?;
            spawn_event_server(app.handle().clone(), config);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![frontend_log::write_frontend_log])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn configure_tray(app: AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(&app, "show", "Show Pet", true, None::<&str>)?;
    let hide = MenuItem::with_id(&app, "hide", "Hide Pet", true, None::<&str>)?;
    let manager = MenuItem::with_id(&app, "manager", "Open Manager", true, None::<&str>)?;
    let quit = MenuItem::with_id(&app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(&app, &[&show, &hide, &manager, &quit])?;

    TrayIconBuilder::new()
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            "hide" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            }
            "manager" => {
                if let Some(window) = app.get_webview_window("manager") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .build(&app)?;

    Ok(())
}

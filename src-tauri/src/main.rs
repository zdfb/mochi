use std::{path::PathBuf, process::Command};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, WebviewUrl, WebviewWindowBuilder,
};

fn service(app: &AppHandle, action: &str) -> Result<String, Box<dyn std::error::Error>> {
    let root = if cfg!(debug_assertions) {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
    } else {
        app.path().resource_dir()?.join("workspace")
    };
    let node = if cfg!(debug_assertions) {
        PathBuf::from("node")
    } else {
        root.join("bin/node")
    };
    let response = Command::new(node)
        .args(["server/daemon.mjs", action])
        .current_dir(root)
        .env(
            "PATH",
            format!(
                "/opt/homebrew/bin:/usr/local/bin:{}",
                std::env::var("PATH").unwrap_or_default()
            ),
        )
        .output()?;
    if !response.status.success() {
        return Err(String::from_utf8_lossy(&response.stderr)
            .into_owned()
            .into());
    }
    Ok(String::from_utf8(response.stdout)?.trim().to_owned())
}
fn open(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    if let Some(window) = app.get_webview_window("main") {
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
        return Ok(());
    }
    let url = service(app, "web")?.parse::<tauri::Url>()?;
    if url.scheme() != "http" || url.host_str() != Some("127.0.0.1") || url.port().is_none() {
        return Err("Invalid local address".into());
    }
    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url.clone()))
        .title("Mochi")
        .inner_size(1320., 860.)
        .min_inner_size(720., 540.)
        .on_navigation(move |next| next.origin() == url.origin())
        .build()?;
    Ok(())
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "打开 Mochi", true, None::<&str>)?;
            let quit =
                MenuItem::with_id(app, "quit", "退出桌面端，保留后台任务", true, None::<&str>)?;
            let stop = MenuItem::with_id(app, "stop", "停止空闲服务并退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit, &stop])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().ok_or("Missing app icon")?.clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Err(error) = open(app) {
                            eprintln!("{error}")
                        }
                    }
                    "quit" => app.exit(0),
                    "stop" => {
                        if service(app, "stop").is_ok() {
                            app.exit(0)
                        } else {
                            let _ = open(app);
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.eval("alert('后台服务未停止，请检查运行中的任务')");
                            }
                        }
                    }
                    _ => {}
                })
                .build(app)?;
            open(app.handle())?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Mochi startup failed")
        .run(|app, event| match event {
            tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } if app.get_webview_window("main").is_none() => api.prevent_exit(),
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => {
                let _ = open(app);
            }
            _ => {}
        });
}

mod service;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, WebviewUrl, WebviewWindowBuilder,
};

fn open(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    open_main(app, false)
}
fn open_main(app: &AppHandle, inbox: bool) -> Result<(), Box<dyn std::error::Error>> {
    if let Some(window) = app.get_webview_window("main") {
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
        if inbox {
            window.eval("window.dispatchEvent(new Event('mochi-inbox'))")?;
        }
        return Ok(());
    }
    let mut url = service::control("web")?.parse::<tauri::Url>()?;
    if inbox {
        let fragment = format!("{}&inbox=1", url.fragment().unwrap_or_default());
        url.set_fragment(Some(&fragment));
    }
    if url.scheme() != "http" || url.host_str() != Some("127.0.0.1") || url.port().is_none() {
        return Err("Invalid local address".into());
    }
    build_window(app, "main", url)
}
fn build_window(
    app: &AppHandle,
    label: &str,
    url: tauri::Url,
) -> Result<(), Box<dyn std::error::Error>> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(1);
    let owner = app.clone();
    let close_owner = app.clone();
    let close_label = label.to_owned();
    let source = url.clone();
    WebviewWindowBuilder::new(app, label, WebviewUrl::External(url.clone()))
        .on_new_window(move |next, _| {
            if next.origin() == source.origin() && next.path() == "/" {
                if let Some(room) = next
                    .fragment()
                    .and_then(|f| f.strip_prefix("room="))
                    .filter(|s| {
                        !s.is_empty()
                            && s.len() <= 64
                            && s.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-')
                    })
                {
                    let mut target = source.clone();
                    let session = source
                        .fragment()
                        .unwrap_or_default()
                        .split('&')
                        .next()
                        .unwrap_or_default();
                    target.set_fragment(Some(&format!("{session}&room={room}")));
                    let handle = owner.clone();
                    let id = NEXT.fetch_add(1, Ordering::Relaxed);
                    let _ = owner.run_on_main_thread(move || {
                        if build_window(&handle, &format!("project-{id}"), target).is_err() {
                            eprintln!("Could not open project window");
                        }
                    });
                }
            }
            tauri::webview::NewWindowResponse::Deny
        })
        .title("Mochi")
        // Drafts and navigation live in SQLite. Opt in only to import legacy localStorage.
        .incognito(std::env::var("MOCHI_LEGACY_WEB_STORAGE").as_deref() != Ok("1"))
        .inner_size(1320., 860.)
        .min_inner_size(720., 540.)
        .on_document_title_changed(|window, title| {
            if title == "Mochi · Development team" || title == "Mochi · 研发小队" {
                window
                    .state::<TrayLabels>()
                    .update(title == "Mochi · Development team");
            }
        })
        .initialization_script(
            "window.mochiCloseWindow = () => location.assign('/__mochi/close-window')",
        )
        .on_navigation(move |next| {
            if next.origin() != url.origin() {
                return false;
            }
            if next.path() != "/__mochi/close-window" {
                return true;
            }
            // Only the initiating WebView can request its own native close.
            if let Some(window) = close_owner.get_webview_window(&close_label) {
                let _ = close_owner.run_on_main_thread(move || {
                    if window.close().is_err() {
                        eprintln!("Could not close Mochi window");
                    }
                });
            }
            false
        })
        .build()?;
    Ok(())
}
struct TrayLabels([MenuItem<tauri::Wry>; 6]);
impl TrayLabels {
    fn update(&self, english: bool) {
        let labels = if english {
            [
                "Open Mochi",
                "Inbox and notifications",
                "Turn on Do Not Disturb",
                "Restore notifications",
                "Quit desktop and keep tasks running",
                "Stop idle service and quit",
            ]
        } else {
            [
                "打开 Mochi",
                "收件箱与通知",
                "开启勿扰",
                "恢复通知",
                "退出桌面端，保留后台任务",
                "停止空闲服务并退出",
            ]
        };
        for (item, label) in self.0.iter().zip(labels) {
            let _ = item.set_text(label);
        }
    }
}
fn main() {
    launch(|_| {});
}
pub fn launch(after_open: fn(&AppHandle)) {
    tauri::Builder::default()
        .setup(move |app| {
            let show = MenuItem::with_id(app, "show", "打开 Mochi", true, None::<&str>)?;
            let inbox=MenuItem::with_id(app,"inbox","收件箱与通知",true,None::<&str>)?;
            let quiet=MenuItem::with_id(app,"quiet","开启勿扰",true,None::<&str>)?;
            let restore=MenuItem::with_id(app,"restore-alerts","恢复通知",true,None::<&str>)?;
            let quit =
                MenuItem::with_id(app, "quit", "退出桌面端，保留后台任务", true, None::<&str>)?;
            let stop = MenuItem::with_id(app, "stop", "停止空闲服务并退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show,&inbox,&quiet,&restore,&quit,&stop])?;
            app.manage(TrayLabels([show,inbox,quiet,restore,quit,stop]));
            TrayIconBuilder::new()
                .icon(app.default_window_icon().ok_or("Missing app icon")?.clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Err(error) = open(app) {
                            eprintln!("{error}")
                        }
                    }
                    "inbox" => {
                        if let Err(error) = open_main(app,true) { eprintln!("{error}") }
                    }
                    "quiet" | "restore-alerts" => {
                        if service::control(event.id.as_ref()).is_err() {
                            let _=open_main(app,true);
                            eprintln!("Could not change notifications");
                        }
                    }
                    "quit" => app.exit(0),
                    "stop" => {
                        if service::control("stop").is_ok() {
                            app.exit(0)
                        } else {
                            let _ = open(app);
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.eval("alert(document.documentElement.lang==='en'?'Service still running. Check active tasks.':'后台服务未停止，请检查运行中的任务')");
                            }
                        }
                    }
                    _ => {}
                })
                .build(app)?;
            open(app.handle())?;
            after_open(app.handle());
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

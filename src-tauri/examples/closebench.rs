// Only this example watches the isolated fixture. Never packaged with Mochi.
#[allow(dead_code)]
#[path = "../src/main.rs"]
mod desktop;
use std::{path::PathBuf, thread, time::Duration};
use tauri::Manager;

fn main() {
    desktop::launch(|app| {
        let home = PathBuf::from(std::env::var_os("MOCHI_HOME").expect("fixture home"));
        assert!(home.is_absolute() && home.ends_with("closed"));
        let window = app.get_webview_window("main").unwrap();
        let marker = home.join("window-destroyed");
        window.on_window_event(move |event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                std::fs::write(&marker, b"1").unwrap();
            }
        });
        thread::spawn(move || {
            for _ in 0..600 {
                if home.join("close-request").is_file() {
                    window.close().expect("native close");
                    std::fs::write(home.join("close-sent"), b"1").unwrap();
                    return;
                }
                thread::sleep(Duration::from_millis(100));
            }
        });
    });
}

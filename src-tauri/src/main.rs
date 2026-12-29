use std::{
    io::{BufRead, BufReader},
    path::PathBuf,
    process::{Command, Stdio},
};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

struct Service(std::process::Child);
impl Drop for Service {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let root = if cfg!(debug_assertions) {
                PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
            } else {
                app.path().resource_dir()?.join("workspace")
            };
            let mut service = Service(
                Command::new("/usr/bin/env")
                    .arg("node")
                    .arg("server/index.mjs")
                    .current_dir(root)
                    .env("PORT", "0")
                    .env(
                        "PATH",
                        format!(
                            "/opt/homebrew/bin:/usr/local/bin:{}",
                            std::env::var("PATH").unwrap_or_default()
                        ),
                    )
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .spawn()?,
            );
            let mut ready = String::new();
            BufReader::new(service.0.stdout.take().unwrap()).read_line(&mut ready)?;
            let port = ready
                .trim()
                .strip_prefix("Mochi http://127.0.0.1:")
                .ok_or("Local service unavailable")?
                .parse::<u16>()?;
            let url = format!("http://127.0.0.1:{port}/").parse::<tauri::Url>()?;
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url.clone()))
                .title("Mochi")
                .inner_size(1320., 860.)
                .min_inner_size(720., 540.)
                .on_navigation(move |next| next.origin() == url.origin())
                .build()?;
            app.manage(std::sync::Mutex::new(Some(service)));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Mochi startup failed")
        .run(|handle, event| {
            if let tauri::RunEvent::Exit = event {
                handle
                    .state::<std::sync::Mutex<Option<Service>>>()
                    .lock()
                    .unwrap()
                    .take();
            }
        });
}

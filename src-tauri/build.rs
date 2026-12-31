mod tray;
use std::path::Path;

fn main() {
    // Finder uses the full iconset from package-macos.mjs. Only the tray uses this PNG.
    println!("cargo:rerun-if-changed=icons/icon.png");
    tray::generate(Path::new("icons/icon.png"), Path::new("gen"))
        .expect("prepare tray icon");
    tauri_build::build()
}

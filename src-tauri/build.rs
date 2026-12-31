fn main() {
    // Finder uses the full iconset from package-macos.mjs. Only the tray uses this PNG.
    println!("cargo:rerun-if-changed=icons/icon.png");
    std::fs::create_dir_all("gen").expect("create generated assets directory");
    let status = std::process::Command::new("/usr/bin/sips")
        .args(["--resampleWidth", "64", "icons/icon.png", "--out", "gen/tray.png"])
        .status()
        .expect("run sips to resize the tray icon");
    assert!(status.success(), "tray icon generation failed");
    tauri_build::build()
}

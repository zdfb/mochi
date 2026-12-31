use std::{fs, io, path::Path, process::Command};

pub fn generate(source: &Path, gen: &Path) -> io::Result<()> {
    match fs::create_dir(gen) {
        Ok(()) => {}
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {}
        Err(e) => return Err(e),
    }
    if !gen.symlink_metadata()?.is_dir() {
        return Err(io::Error::other("expected a real generated assets directory"));
    }
    let icon = gen.join("tray.png");
    match icon.symlink_metadata() {
        Ok(meta) if meta.is_file() => {}
        Ok(_) => return Err(io::Error::other("expected a regular tray icon")),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(e),
    }

    // Never let sips overwrite an existing file, including a hard link.
    let stage = gen.join(format!(".tray-{}", std::process::id()));
    fs::create_dir(&stage)?;
    let temp = stage.join("tray.png");
    let result = (|| {
        let status = Command::new("/usr/bin/sips")
            .args(["--resampleWidth", "64"])
            .arg(source)
            .arg("--out")
            .arg(&temp)
            .status()?;
        if !status.success() {
            return Err(io::Error::other("tray icon generation failed"));
        }
        fs::rename(&temp, &icon)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    let cleanup = fs::remove_dir(stage);
    result.and(cleanup)
}

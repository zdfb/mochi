#[path = "../tray.rs"]
mod tray;
use std::{fs, os::unix::fs::symlink};

#[test]
fn tray_rejects_linked_parent_and_destination() {
    let root = std::env::temp_dir().join(format!("mochi-tray-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let outside = root.join("outside");
    fs::create_dir(&outside).unwrap();
    let original = outside.join("tray.png");
    fs::write(&original, b"original").unwrap();
    let gen = root.join("gen");
    symlink(&outside, &gen).unwrap();
    let source = std::path::Path::new("icons/icon.png").canonicalize().unwrap();
    assert!(tray::generate(&source, &gen).is_err());
    fs::remove_file(&gen).unwrap();
    fs::create_dir(&gen).unwrap();
    symlink(&original, gen.join("tray.png")).unwrap();
    assert!(tray::generate(&source, &gen).is_err());
    assert_eq!(fs::read(&original).unwrap(), b"original");
    fs::remove_file(gen.join("tray.png")).unwrap();
    for _ in 0..2 {
        tray::generate(&source, &gen).unwrap();
        assert!(fs::read(gen.join("tray.png")).unwrap().starts_with(b"\x89PNG"));
    }
    fs::remove_dir_all(root).unwrap();
}

use std::{
    env, fs,
    io::{Read, Write},
    net::{SocketAddr, TcpStream},
    os::unix::{fs::MetadataExt, process::CommandExt},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const TIMEOUT: Duration = Duration::from_millis(800);

struct Service {
    port: u16,
    token: String,
}

fn nonce() -> Result<String> {
    let mut bytes = [0u8; 16];
    fs::File::open("/dev/urandom")?.read_exact(&mut bytes)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}
fn proof(key: &str, challenge: &str) -> String {
    extern "C" {
        fn CCHmac(
            algorithm: u32,
            key: *const u8,
            key_len: usize,
            data: *const u8,
            data_len: usize,
            out: *mut u8,
        );
    }
    let mut digest = [0u8; 32];
    // macOS CommonCrypto kCCHmacAlgSHA256 (2) writes exactly 32 bytes.
    unsafe {
        CCHmac(
            2,
            key.as_ptr(),
            key.len(),
            challenge.as_ptr(),
            challenge.len(),
            digest.as_mut_ptr(),
        )
    };
    digest.iter().map(|b| format!("{b:02x}")).collect()
}
impl Service {
    fn read(home: &Path) -> Result<Self> {
        let file = home.join("daemon.json");
        let meta = fs::symlink_metadata(&file)?;
        if !meta.is_file() || meta.mode() & 0o077 != 0 || meta.len() > 4096 {
            return Err("Unsafe daemon descriptor".into());
        }
        let descriptor: serde_json::Value = serde_json::from_slice(&fs::read(file)?)?;
        let token = descriptor["token"].as_str().ok_or("Missing token")?;
        let port = descriptor["url"]
            .as_str()
            .and_then(|url| url.strip_prefix("http://127.0.0.1:"))
            .ok_or("Invalid address")?
            .parse::<u16>()?;
        if port == 0 || token.len() != 64 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("Invalid descriptor".into());
        }
        Ok(Self {
            port,
            token: token.to_owned(),
        })
    }
    fn request(&self, path: &str, body: Option<&str>) -> Result<String> {
        let addr = SocketAddr::from(([127, 0, 0, 1], self.port));
        let mut stream = TcpStream::connect_timeout(&addr, TIMEOUT)?;
        stream.set_write_timeout(Some(TIMEOUT))?;
        let method = if body.is_some() { "POST" } else { "GET" };
        let auth = body
            .map(|_| format!("x-mochi: {}\r\n", self.token))
            .unwrap_or_default();
        let body = body.unwrap_or_default();
        write!(stream,"{method} {path} HTTP/1.0\r\nHost: {addr}\r\nConnection: close\r\n{auth}Content-Length: {}\r\n\r\n{body}",body.len())?;
        let mut response = Vec::new();
        let end = Instant::now() + TIMEOUT;
        let mut buf = [0u8; 1024];
        loop {
            stream.set_read_timeout(Some(
                end.checked_duration_since(Instant::now())
                    .ok_or("Service timeout")?,
            ))?;
            let n = stream.read(&mut buf)?;
            if n == 0 {
                break;
            }
            response.extend_from_slice(&buf[..n]);
            if response.len() > 8192 {
                return Err("Oversized response".into());
            }
        }
        let (header, body) = std::str::from_utf8(&response)?
            .split_once("\r\n\r\n")
            .ok_or("Incomplete response")?;
        if header.split_whitespace().nth(1) != Some("200") {
            return Err("Service rejected request".into());
        }
        Ok(body.to_owned())
    }
    fn discover(home: &Path) -> Result<Self> {
        let client = Self::read(home)?;
        let challenge = nonce()?;
        let response = client.request(&format!("/health/{challenge}"), None)?;
        if response != proof(&client.token, &challenge) {
            return Err("Daemon authentication failed".into());
        }
        Ok(client)
    }
    fn action(&self, action: &str) -> Result<String> {
        let body = match action {
            "web" => {
                return Ok(format!(
                    "http://127.0.0.1:{}/#session={}",
                    self.port, self.token
                ))
            }
            "quiet" => r#"{"action":"lifecycle","notifications":"silent"}"#,
            "restore-alerts" => r#"{"action":"lifecycle","restoreAlerts":true}"#,
            "stop" => r#"{"action":"shutdown"}"#,
            _ => return Err("Unknown action".into()),
        };
        if self.request("/api", Some(body))? != "true" {
            return Err("Operation failed".into());
        }
        Ok(String::new())
    }
}
fn launch(home: &Path) -> Result<()> {
    let root = if cfg!(debug_assertions) {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
    } else {
        env::current_exe()?
            .parent()
            .and_then(|p| p.parent())
            .ok_or("Missing app Contents")?
            .join("Resources/workspace")
    };
    let daemon = if cfg!(debug_assertions) {
        root.join("src-tauri/target/debug/mochi-store")
    } else {
        root.join("bin/mochi-store")
    };
    let default_home = env::var_os("HOME").map(|p| PathBuf::from(p).join(".mochi/database"));
    let mut child = Command::new(daemon)
        .arg("desktop")
        .current_dir(root)
        .env(
            "MOCHI_HOME",
            if default_home.as_deref() == Some(home) && env::var_os("MOCHI_HOME").is_none() {
                Path::new("")
            } else {
                home
            },
        )
        .env(
            "PATH",
            format!(
                "/opt/homebrew/bin:/usr/local/bin:{}",
                env::var("PATH").unwrap_or_default()
            ),
        )
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}
fn connect(home: &Path) -> Result<Service> {
    if let Ok(client) = Service::discover(home) {
        return Ok(client);
    }
    launch(home)?;
    let deadline = Instant::now() + Duration::from_secs(9);
    while Instant::now() < deadline {
        thread::sleep(Duration::from_millis(75));
        if let Ok(client) = Service::discover(home) {
            return Ok(client);
        }
    }
    Err("Could not connect to Mochi".into())
}
pub fn control(action: &str) -> Result<String> {
    let home = match env::var_os("MOCHI_HOME").filter(|v| !v.is_empty()) {
        Some(path) => PathBuf::from(path),
        None => PathBuf::from(env::var_os("HOME").ok_or("Missing HOME")?).join(".mochi/database"),
    };
    if action == "stop" {
        if !home.join("daemon.json").try_exists()? {
            return Ok(String::new());
        }
        return Service::discover(&home)?.action(action);
    }
    connect(&home)?.action(action)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_untrusted_descriptors_and_unverified_listeners() -> Result<()> {
        use std::{net::TcpListener, os::unix::fs::PermissionsExt};
        let home = env::temp_dir().join(format!("mochi-descriptor-{}", nonce()?));
        fs::create_dir(&home)?;
        let file = home.join("daemon.json");
        let listener = TcpListener::bind("127.0.0.1:0")?;
        let token = format!("{}{}", nonce()?, nonce()?);
        let descriptor = |url: String| serde_json::json!({"url":url,"token":token}).to_string();
        fs::write(&file, descriptor("https://example.org:9999".into()))?;
        fs::set_permissions(&file, fs::Permissions::from_mode(0o600))?;
        assert!(Service::read(&home).is_err());
        fs::write(
            &file,
            descriptor(format!("http://{}", listener.local_addr()?)),
        )?;
        fs::set_permissions(&file, fs::Permissions::from_mode(0o644))?;
        assert!(Service::read(&home).is_err());
        fs::set_permissions(&file, fs::Permissions::from_mode(0o600))?;
        let responder = thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            socket.set_read_timeout(Some(TIMEOUT)).unwrap();
            let mut bytes = Vec::new();
            while !bytes.ends_with(b"\r\n\r\n") {
                let mut chunk = [0u8; 256];
                let count = socket.read(&mut chunk).unwrap();
                assert!(count > 0);
                bytes.extend_from_slice(&chunk[..count]);
            }
            let request = String::from_utf8(bytes).unwrap();
            assert!(request.starts_with("GET /health/"));
            assert!(!request.contains(&token));
            socket.write_all(b"HTTP/1.0 200 OK\r\n\r\ninvalid").unwrap();
        });
        assert!(Service::discover(&home).is_err());
        responder.join().unwrap();
        fs::remove_dir_all(home)?;
        Ok(())
    }

    #[test]
    fn real_daemon_control() -> Result<()> {
        let home = env::temp_dir().join(format!("mochi-rust-{}", nonce()?));
        let client = connect(&home)?;
        let result = (|| -> Result<()> {
            assert_eq!(connect(&home)?.port, client.port);
            client.action("quiet")?;
            client.action("restore-alerts")?;
            Ok(())
        })();
        client.action("stop")?;
        for _ in 0..50 {
            if !home.join("daemon.json").exists() {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
        assert!(!home.join("daemon.json").exists());
        fs::remove_dir_all(home)?;
        result
    }
}

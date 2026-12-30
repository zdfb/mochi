use super::{
    auth::{nonce, proof},
    json, Result,
};
use std::{
    fs,
    io::{self, Read, Write},
    net::{TcpListener, TcpStream},
    os::unix::{fs::OpenOptionsExt, io::AsRawFd, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
    time::{Duration, Instant},
};

pub struct Listener {
    socket: TcpListener,
    file: PathBuf,
    pub token: String,
}
impl Drop for Listener {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.file);
    }
}
impl Listener {
    pub fn bind(home: &Path) -> Result<Self> {
        let socket = TcpListener::bind(("127.0.0.1", 0))?;
        let token = format!("{}{}", nonce()?, nonce()?);
        let file = home.join("daemon.json");
        let tmp = home.join(format!("daemon.{}", nonce()?));
        let mut output = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .mode(0o600)
            .open(&tmp)?;
        let pid = std::process::id();
        serde_json::to_writer(
            &mut output,
            &json!({"url":format!("http://{}",socket.local_addr()?),"pid":pid,"storePid":pid,"token":token}),
        )?;
        fs::rename(tmp, &file)?;
        Ok(Self {
            socket,
            file,
            token,
        })
    }
    // Inspect only the opening headers, leaving the entire wake request for Node.
    fn wake(
        &self,
        stream: &mut TcpStream,
        generation: Option<u32>,
        waiting: &mut Vec<TcpStream>,
    ) -> Result<bool> {
        let mut bytes = [0; 16384];
        let deadline = Instant::now() + Duration::from_millis(600);
        stream.set_nonblocking(false)?;
        stream.set_write_timeout(Some(Duration::from_millis(300)))?;
        let mut headers = [httparse::EMPTY_HEADER; 100];
        let mut req = httparse::Request::new(&mut headers);
        let size = loop {
            stream.set_read_timeout(Some(
                deadline
                    .checked_duration_since(Instant::now())
                    .ok_or("timeout")?,
            ))?;
            let n = stream.peek(&mut bytes)?;
            if n == 0 {
                return Ok(false);
            }
            if bytes[..n].windows(4).any(|w| w == b"\r\n\r\n") {
                break n;
            }
            if n == bytes.len() {
                return Err("oversized headers".into());
            }
            std::thread::sleep(Duration::from_millis(3));
        };
        let httparse::Status::Complete(length) = req.parse(&bytes[..size])? else {
            return Ok(false);
        };
        let host = self.socket.local_addr()?.to_string();
        let origin = format!("http://{host}");
        let matches = |key: &str, value: &str, optional: bool| {
            let mut values = req
                .headers
                .iter()
                .filter(|h| h.name.eq_ignore_ascii_case(key));
            values
                .next()
                .map_or(optional, |h| h.value == value.as_bytes())
                && values.next().is_none()
        };
        let path = req.path.unwrap_or("");
        let valid = matches("host", &host, false) && matches("origin", &origin, true);
        if valid && req.method == Some("GET") {
            if waiting.len() < 32
                && path == format!("/events?session={}", self.token)
                && generation
                    .is_some_and(|pid| matches("last-event-id", &format!("home-{pid}"), false))
            {
                stream.read_exact(&mut bytes[..length])?;
                stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n: idle\n\n")?;
                stream.set_nonblocking(true)?;
                waiting.push(stream.try_clone()?);
                return Ok(false);
            }
            if let Some(nonce) = path
                .strip_prefix("/health/")
                .filter(|s| s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit()))
            {
                let response = proof(&self.token, nonce);
                stream.read_exact(&mut bytes[..length])?;
                write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: 64\r\n\r\n{response}"
                )?;
                return Ok(false);
            }
        }
        if valid
            && match req.method {
                Some("POST") => path == "/api" && matches("x-mochi", &self.token, false),
                Some("GET") => {
                    path == "/"
                        || path == "/index.html"
                        || path.starts_with("/assets/")
                        || path == format!("/events?session={}", self.token)
                }
                _ => false,
            }
        {
            stream.set_read_timeout(None)?;
            stream.set_write_timeout(None)?;
            return Ok(true);
        }
        stream.read_exact(&mut bytes[..size])?;
        stream.write_all(
            b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
        )?;
        Ok(false)
    }
    pub fn accept(
        &self,
        timeout: Option<Duration>,
        generation: Option<u32>,
    ) -> Result<Option<TcpStream>> {
        let mut deadline = timeout.map(|d| Instant::now() + d);
        let mut waiting: Vec<TcpStream> = Vec::new();
        self.socket.set_nonblocking(true)?;
        loop {
            let ms = if !waiting.is_empty() {
                -1
            } else if let Some(end) = deadline {
                let Some(left) = end.checked_duration_since(Instant::now()) else {
                    return Ok(None);
                };
                left.as_millis() as i32
            } else {
                -1
            };
            let mut fds = std::iter::once(self.socket.as_raw_fd())
                .chain(waiting.iter().map(AsRawFd::as_raw_fd))
                .map(|fd| libc::pollfd {
                    fd,
                    events: libc::POLLIN,
                    revents: 0,
                })
                .collect::<Vec<_>>();
            let n = unsafe { libc::poll(fds.as_mut_ptr(), fds.len() as _, ms) };
            if n < 0 {
                let e = io::Error::last_os_error();
                if e.kind() == io::ErrorKind::Interrupted {
                    continue;
                }
                return Err(e.into());
            }
            if n == 0 {
                return Ok(None);
            }
            // A subscribed browser only reads. EOF or extra input ends the watch.
            for i in (0..waiting.len()).rev() {
                if fds[i + 1].revents != 0 {
                    waiting.swap_remove(i);
                    if waiting.is_empty() && timeout.is_some() {
                        deadline = Some(Instant::now() + Duration::from_secs(60));
                    }
                }
            }
            if fds[0].revents == 0 {
                continue;
            }
            let (mut stream, _) = match self.socket.accept() {
                Err(e)
                    if matches!(
                        e.kind(),
                        io::ErrorKind::WouldBlock
                            | io::ErrorKind::Interrupted
                            | io::ErrorKind::ConnectionAborted
                    ) =>
                {
                    continue
                }
                result => result?,
            };
            if self
                .wake(&mut stream, generation, &mut waiting)
                .unwrap_or(false)
            {
                // Closing the stream reconnects each window to the new adapter.
                for mut watcher in waiting {
                    let _ = watcher.write_all(b"data: refresh\n\n");
                }
                return Ok(Some(stream));
            }
        }
    }
    pub fn inherit(&self, cmd: &mut Command, stream: &TcpStream) {
        let listener = self.socket.as_raw_fd();
        let first = stream.as_raw_fd();
        cmd.arg(listener.to_string()).arg(first.to_string());
        // Only the child changes descriptor flags, immediately before exec.
        unsafe {
            cmd.pre_exec(move || {
                for fd in [listener, first] {
                    if libc::fcntl(fd, libc::F_SETFD, 0) < 0 {
                        return Err(io::Error::last_os_error());
                    }
                }
                Ok(())
            });
        }
    }
}

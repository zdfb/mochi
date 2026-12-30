use super::{json, Engine, Result, Value, STANDARD};
use std::{
    collections::{HashMap, VecDeque},
    fs::File,
    io::{self, Read, Write},
    os::unix::{
        io::{AsRawFd, FromRawFd},
        net::UnixStream,
        process::CommandExt,
    },
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
    thread,
};
const LIMIT: usize = 128_000;
#[derive(Default)]
struct Buffers {
    input: VecDeque<u8>,
    output: VecDeque<u8>,
    finished: bool,
}
struct Shell {
    child: Child,
    master: File,
    wake: UnixStream,
    data: Arc<Mutex<Buffers>>,
}
fn size(cols: u16, rows: u16) -> libc::winsize {
    libc::winsize {
        ws_col: cols.clamp(2, 400),
        ws_row: rows.clamp(2, 150),
        ws_xpixel: 0,
        ws_ypixel: 0,
    }
}
fn checked(rc: i32) -> io::Result<()> {
    if rc < 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}
impl Shell {
    fn new(cwd: &str) -> Result<Self> {
        let (mut m, mut s) = (-1, -1);
        // openpty returns two owned descriptors. Never leak either into later children.
        let (master, slave) = unsafe {
            checked(libc::openpty(
                &mut m,
                &mut s,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                &mut size(100, 20),
            ))?;
            (File::from_raw_fd(m), File::from_raw_fd(s))
        };
        unsafe {
            for fd in [m, s] {
                checked(libc::fcntl(fd, libc::F_SETFD, libc::FD_CLOEXEC))?;
            }
            checked(libc::fcntl(m, libc::F_SETFL, libc::O_NONBLOCK))?;
        }
        let (wake, reader) = UnixStream::pair()?;
        wake.set_nonblocking(true)?;
        let mut cmd = Command::new("/bin/zsh");
        cmd.arg("-f")
            .current_dir(cwd)
            .env("TERM", "xterm-256color")
            .stdin(Stdio::from(slave.try_clone()?))
            .stdout(Stdio::from(slave.try_clone()?))
            .stderr(Stdio::from(slave));
        // The standard descriptors have already been redirected. Use only
        // async-signal-safe system calls between fork and exec.
        unsafe {
            cmd.pre_exec(|| {
                checked(libc::setsid())?;
                checked(libc::ioctl(0, libc::TIOCSCTTY as _, 0))?;
                Ok(())
            });
        }
        let stream = master.try_clone()?;
        let data = Arc::new(Mutex::new(Buffers::default()));
        let shell = Self {
            child: cmd.spawn()?,
            master,
            wake,
            data: data.clone(),
        };
        thread::Builder::new()
            .name("mochi-pty".into())
            .spawn(move || {
                let _ = pump(stream, reader, data.clone());
                data.lock().unwrap().finished = true;
            })?;
        Ok(shell)
    }
    fn write(&mut self, text: &str) -> Result<()> {
        let mut data = self.data.lock().unwrap();
        if data.input.len() + text.len() > LIMIT {
            return Err("终端输入队列已满".into());
        }
        if data.input.is_empty() {
            self.wake.write_all(&[1])?;
        }
        data.input.extend(text.as_bytes());
        Ok(())
    }
}
impl Drop for Shell {
    fn drop(&mut self) {
        if self.child.try_wait().ok().flatten().is_none() {
            // An interactive job may own a different foreground process group.
            unsafe {
                let fg = libc::tcgetpgrp(self.master.as_raw_fd());
                if fg > 1 && fg != libc::getpgrp() {
                    libc::kill(-fg, libc::SIGHUP);
                }
            }
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}
fn pump(mut master: File, mut wake: UnixStream, data: Arc<Mutex<Buffers>>) -> io::Result<()> {
    let mut fds = [
        libc::pollfd {
            fd: master.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        },
        libc::pollfd {
            fd: wake.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        },
    ];
    let mut buf = [0u8; 8192];
    loop {
        fds[0].events = libc::POLLIN;
        if !data.lock().unwrap().input.is_empty() {
            fds[0].events |= libc::POLLOUT;
        }
        // Sleep until the terminal has data or the control socket signals a write/close.
        let rc = unsafe { libc::poll(fds.as_mut_ptr(), 2, -1) };
        if rc < 0 && io::Error::last_os_error().kind() == io::ErrorKind::Interrupted {
            continue;
        }
        checked(rc)?;
        if fds[1].revents != 0 && wake.read(&mut buf)? == 0 {
            return Ok(());
        }
        if fds[0].revents & libc::POLLIN != 0 {
            match master.read(&mut buf) {
                Ok(0) => return Ok(()),
                Ok(n) => {
                    let mut data = data.lock().unwrap();
                    let drop_count = (data.output.len() + n).saturating_sub(LIMIT);
                    data.output.drain(..drop_count);
                    data.output.extend(&buf[..n]);
                }
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => {}
                Err(e) => return Err(e),
            }
        } else if fds[0].revents & (libc::POLLHUP | libc::POLLERR | libc::POLLNVAL) != 0 {
            return Ok(());
        }
        if fds[0].revents & libc::POLLOUT != 0 {
            let mut data = data.lock().unwrap();
            match master.write(data.input.as_slices().0) {
                Ok(n) => {
                    data.input.drain(..n);
                }
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => {}
                Err(e) => return Err(e),
            }
        }
    }
}
#[derive(Default)]
pub struct Terminals(HashMap<String, Shell>);
impl Terminals {
    pub fn handle(&mut self, d: &Value) -> Result<Value> {
        let token = d["token"].as_str().ok_or("missing token")?;
        let op = d["action"].as_str().ok_or("missing action")?;
        match op {
            "open" => {
                if self.0.len() >= 8 || self.0.contains_key(token) {
                    return Err("终端数量或会话无效".into());
                }
                self.0.insert(
                    token.into(),
                    Shell::new(d["cwd"].as_str().ok_or("missing cwd")?)?,
                );
            }
            "close" => {
                self.0.remove(token);
            }
            _ => {
                let shell = self.0.get_mut(token).ok_or("会话已结束")?;
                let exited = shell.child.try_wait()?.is_some();
                match op {
                    "poll" => {
                        let mut data = shell.data.lock().unwrap();
                        let output = STANDARD.encode(data.output.make_contiguous());
                        data.output.clear();
                        return Ok(json!({"output":output,"exited":exited && data.finished}));
                    }
                    _ if exited => return Err("终端已退出".into()),
                    "input" => shell.write(d["text"].as_str().ok_or("missing text")?)?,
                    "resize" => {
                        let dim = |key: &str| {
                            d[key]
                                .as_u64()
                                .and_then(|v| u16::try_from(v).ok())
                                .ok_or("invalid size")
                        };
                        let window = size(dim("cols")?, dim("rows")?);
                        unsafe {
                            checked(libc::ioctl(
                                shell.master.as_raw_fd(),
                                libc::TIOCSWINSZ,
                                &window,
                            ))?;
                        }
                    }
                    _ => return Err("unknown terminal action".into()),
                }
            }
        }
        Ok(Value::Bool(true))
    }
}

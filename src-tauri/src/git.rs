use super::{json, Result, Value};
use std::{
    collections::HashMap,
    io::{self, Read, Write},
    os::unix::{io::AsRawFd, process::CommandExt},
    process::{Child, Command, Stdio},
};

#[derive(Default)]
pub struct Jobs(HashMap<u32, Job>);
struct Job {
    child: Child,
    input: Vec<u8>,
    offset: usize,
    out: Vec<u8>,
    err: Vec<u8>,
    done: bool,
}

fn nonblocking(pipe: &impl AsRawFd) -> io::Result<()> {
    let fd = pipe.as_raw_fd();
    if unsafe { libc::fcntl(fd, libc::F_SETFL, libc::O_NONBLOCK) } < 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

// Bound each turn so a busy diff cannot starve database or terminal RPCs.
fn drain(pipe: &mut Option<impl Read>, buf: &mut Vec<u8>, tail: bool) -> Result<()> {
    let mut bytes = [0; 16384];
    for _ in 0..16 {
        let Some(reader) = pipe else { break };
        match reader.read(&mut bytes) {
            Ok(0) => *pipe = None,
            Ok(n) => {
                buf.extend_from_slice(&bytes[..n]);
                if tail && buf.len() > 40000 {
                    buf.drain(..buf.len() - 40000);
                }
                if buf.len() > 4_000_000 {
                    return Err("Git 输出过大".into());
                }
            }
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => break,
            Err(e) => return Err(e.into()),
        }
    }
    Ok(())
}
impl Job {
    fn poll(&mut self) -> Result<Value> {
        let c = &mut self.child;
        if let Some(stdin) = &mut c.stdin {
            match stdin.write(&self.input[self.offset..]) {
                Ok(n) => self.offset += n,
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => (),
                Err(e) if e.kind() == io::ErrorKind::BrokenPipe => self.offset = self.input.len(),
                Err(e) => return Err(e.into()),
            }
            if self.offset == self.input.len() {
                c.stdin.take();
            }
        }
        drain(&mut c.stdout, &mut self.out, false)?;
        drain(&mut c.stderr, &mut self.err, true)?;
        if c.stdout.is_none() && c.stderr.is_none() {
            if let Some(status) = c.try_wait()? {
                self.done = true;
                return Ok(
                    json!({"code":status.code(),"out":String::from_utf8_lossy(&self.out),"err":String::from_utf8_lossy(&self.err)}),
                );
            }
        }
        Ok(Value::Null)
    }
}
impl Drop for Job {
    fn drop(&mut self) {
        if !self.done {
            unsafe {
                libc::kill(-(self.child.id() as i32), libc::SIGKILL);
            }
            let _ = self.child.wait();
        }
    }
}
impl Jobs {
    pub fn handle(&mut self, d: &Value) -> Result<Value> {
        if d["action"] == "start" {
            if self.0.len() >= 16 {
                return Err("Git 并发上限".into());
            }
            let args: Vec<String> = serde_json::from_value(d["args"].clone())?;
            let input = d["input"].as_str().unwrap_or("").as_bytes().to_vec();
            if input.len() > 4_000_000 {
                return Err("Git 补丁过大".into());
            }
            let child = Command::new("git")
                .args(args)
                .current_dir(d["cwd"].as_str().ok_or("missing cwd")?)
                .env_remove("NODE_TEST_CONTEXT")
                .env("GIT_TERMINAL_PROMPT", "0")
                .env("OPENSPEC_TELEMETRY", "0")
                .process_group(0)
                .stdin(if input.is_empty() {
                    Stdio::null()
                } else {
                    Stdio::piped()
                })
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()?;
            let job = Job {
                child,
                input,
                offset: 0,
                out: vec![],
                err: vec![],
                done: false,
            };
            let id = job.child.id();
            if let Some(pipe) = &job.child.stdin {
                nonblocking(pipe)?;
            }
            nonblocking(job.child.stdout.as_ref().unwrap())?;
            nonblocking(job.child.stderr.as_ref().unwrap())?;
            self.0.insert(id, job);
            return Ok(json!(id));
        }
        let id = serde_json::from_value::<u32>(d["id"].clone())?;
        let mut job = self.0.remove(&id).ok_or("unknown Git job")?;
        if d["action"] == "cancel" {
            return Ok(Value::Null);
        }
        let result = job.poll()?;
        if !job.done {
            self.0.insert(id, job);
        }
        Ok(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{thread, time::Duration};

    fn finish(jobs: &mut Jobs, id: Value) -> Result<Value> {
        for _ in 0..3000 {
            let v = jobs.handle(&json!({"action":"poll","id":id}))?;
            if !v.is_null() {
                return Ok(v);
            }
            thread::sleep(Duration::from_millis(2));
        }
        Err("git stalled".into())
    }

    #[test]
    fn concurrent_input_and_cancel() -> Result<()> {
        let mut jobs = Jobs::default();
        let request = json!({"action":"start","cwd":"/tmp","args":["hash-object","--stdin"],"input":"团".repeat(300000)});
        let id = jobs.handle(&request)?;
        let other = jobs.handle(&request)?;
        let v = finish(&mut jobs, id)?;
        assert_eq!(v["code"], 0);
        assert_eq!(v["out"].as_str().unwrap().trim().len(), 40);
        jobs.handle(&json!({"action":"cancel","id":other}))?;
        assert_eq!(unsafe { libc::kill(other.as_i64().unwrap() as i32, 0) }, -1);
        assert!(jobs.0.is_empty());
        Ok(())
    }

    #[test]
    fn excessive_diff_releases_slot() -> Result<()> {
        let mut jobs = Jobs::default();
        let path = std::env::temp_dir().join(format!("mochi-git-{}.txt", std::process::id()));
        let file = std::fs::File::create_new(&path)?;
        (&file).write_all("line\n".repeat(850000).as_bytes())?;
        let id=jobs.handle(&json!({"action":"start","cwd":"/tmp","args":["diff","--no-index","--no-ext-diff","--","/dev/null",path]}))?;
        let result = finish(&mut jobs, id);
        std::fs::remove_file(path)?;
        assert_eq!(result.unwrap_err().to_string(), "Git 输出过大");
        assert!(jobs.0.is_empty());
        Ok(())
    }
}

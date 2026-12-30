use super::{json, Result, Value};
use std::{
    collections::{HashMap, VecDeque},
    ffi::CStr,
    mem::size_of,
};

fn sysctl<T: Default>(key: &CStr) -> Option<T> {
    let mut value = T::default();
    let mut len = size_of::<T>();
    // Only used for integer macOS sysctls. Reject a different width.
    let code = unsafe {
        libc::sysctlbyname(
            key.as_ptr(),
            (&mut value as *mut T).cast(),
            &mut len,
            std::ptr::null_mut(),
            0,
        )
    };
    (code == 0 && len == size_of::<T>()).then_some(value)
}

pub struct Scheduler {
    waiting: VecDeque<(u64, String)>,
    running: HashMap<u64, String>,
    hardware: usize,
    measured: bool,
    pressure: Option<u32>,
}
impl Default for Scheduler {
    fn default() -> Self {
        let cores = std::thread::available_parallelism().map_or(1, usize::from);
        let memory = sysctl::<u64>(c"hw.memsize").unwrap_or(0);
        Self {
            waiting: VecDeque::new(),
            running: HashMap::new(),
            hardware: cores.min((memory >> 31) as usize).max(1),
            measured: false,
            pressure: None,
        }
    }
}
impl Scheduler {
    fn capacity(&self, d: &Value) -> usize {
        let max = d["max"].as_u64().unwrap_or(4).clamp(1, 16) as usize;
        let available = match self.pressure {
            Some(n) if n >= 2 => 0,
            None if self.measured => 1,
            _ => self.hardware,
        };
        max.min(available)
    }
    fn take(&mut self, d: &Value) -> Option<u64> {
        if !self.measured || self.running.len() >= self.capacity(d) {
            return None;
        }
        // A saturated project must not hold up the next eligible project.
        let index = self.waiting.iter().position(|(_, project)| {
            let limit = d["limits"][project].as_u64().unwrap_or(0);
            limit == 0 || self.running.values().filter(|p| *p == project).count() < limit as usize
        })?;
        let (id, project) = self.waiting.remove(index)?;
        self.running.insert(id, project);
        Some(id)
    }
    pub fn handle(&mut self, d: &Value) -> Result<Value> {
        let id = || d["id"].as_u64().ok_or("invalid task id");
        match d["action"].as_str() {
            Some("enqueue") => {
                let id = id()?;
                if self.running.contains_key(&id) || self.waiting.iter().any(|(n, _)| *n == id) {
                    return Err("duplicate task".into());
                }
                self.waiting
                    .push_back((id, d["project"].as_str().unwrap_or_default().to_owned()));
            }
            Some("cancel") => {
                let id = id()?;
                let index = self
                    .waiting
                    .iter()
                    .position(|(n, _)| *n == id)
                    .ok_or("task not waiting")?;
                self.waiting.remove(index);
            }
            Some("finish") => {
                self.running.remove(&id()?).ok_or("task not running")?;
            }
            Some("sample") => {
                self.pressure = sysctl::<u32>(c"kern.memorystatus_vm_pressure_level");
                self.measured = true;
                return Ok(json!(self.pressure));
            }
            Some("take") => return Ok(json!(self.take(d))),
            Some("status") => {
                return Ok(
                    json!({"engine":"rust","running":self.running.len(),"queued":self.waiting.len(),"hardwareLimit":self.hardware,"measured":self.measured,"level":self.pressure,"capacity":self.capacity(d)}),
                )
            }
            _ => return Err("invalid scheduler action".into()),
        }
        Ok(Value::Null)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pressure_limits_and_cancellation() -> Result<()> {
        let mut s = Scheduler {
            hardware: 3,
            ..Scheduler::default()
        };
        let config = json!({"max":8,"limits":{"a":1}});
        for (id, project) in [(1, "a"), (2, "a"), (3, "b"), (4, "c")] {
            s.handle(&json!({"action":"enqueue","id":id,"project":project}))?;
        }
        assert_eq!(s.capacity(&config), 3);
        assert_eq!(s.take(&config), None);
        s.measured = true;
        assert_eq!(s.capacity(&config), 1);
        assert_eq!(s.take(&config), Some(1));
        assert_eq!(s.take(&config), None);
        s.pressure = Some(1);
        assert_eq!(s.take(&config), Some(3));
        assert_eq!(s.take(&json!({"max":1})), None);
        s.pressure = Some(2);
        assert_eq!(s.take(&config), None);
        assert_eq!(s.running.len(), 2);
        s.handle(&json!({"action":"cancel","id":4}))?;
        assert!(s.handle(&json!({"action":"cancel","id":1})).is_err());
        s.handle(&json!({"action":"finish","id":1}))?;
        assert_eq!(s.take(&config), None);
        s.pressure = Some(1);
        assert_eq!(s.take(&config), Some(2));
        assert_eq!(s.take(&config), None);
        Ok(())
    }
    #[test]
    fn macos_pressure_sample() -> Result<()> {
        let mut s = Scheduler::default();
        assert!(s.handle(&json!({"action":"sample"}))?.is_number());
        assert!(s.hardware > 0);
        Ok(())
    }
}

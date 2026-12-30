// One SQLite writer per home. Only the child adapter inherits the two pipes.
#[path = "../auth.rs"]
mod auth;
#[path = "../git.rs"]
mod git;
#[path = "../listener.rs"]
mod listener;
#[path = "../scheduler.rs"]
mod scheduler;
#[path = "../terminal.rs"]
mod terminal;
use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{
    params_from_iter,
    types::{Value as Sql, ValueRef},
    Connection, ErrorCode,
};
use serde_json::{json, Value};
use std::{
    env, fs,
    io::{Read, Write},
    os::unix::fs::DirBuilderExt,
    path::PathBuf,
    process::{Command, Stdio},
    time::Duration,
};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn bind(value: &Value) -> Result<Sql> {
    Ok(match value {
        Value::Null => Sql::Null,
        Value::String(s) => Sql::Text(s.clone()),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                Sql::Integer(i)
            } else {
                Sql::Real(n.as_f64().ok_or("invalid number")?)
            }
        }
        Value::Object(o) if o.len() == 1 => Sql::Blob(
            STANDARD.decode(
                o.get("blob")
                    .and_then(Value::as_str)
                    .ok_or("invalid blob")?,
            )?,
        ),
        _ => return Err("unsupported SQLite parameter".into()),
    })
}
fn query(db: &Connection, request: Value) -> Result<Value> {
    let op = request["op"].as_str().ok_or("missing operation")?;
    let sql = request["sql"].as_str().ok_or("missing statement")?;
    if op == "exec" {
        db.execute_batch(sql)?;
        return Ok(Value::Null);
    }
    let args = request["args"]
        .as_array()
        .ok_or("missing arguments")?
        .iter()
        .map(bind)
        .collect::<Result<Vec<_>>>()?;
    let mut statement = db.prepare_cached(sql)?;
    if op == "run" {
        let changes = statement.execute(params_from_iter(args))?;
        return Ok(json!({"changes":changes,"lastInsertRowid":db.last_insert_rowid()}));
    }
    if op != "get" && op != "all" {
        return Err("unknown operation".into());
    }
    let names = statement
        .column_names()
        .into_iter()
        .map(String::from)
        .collect::<Vec<_>>();
    let mut rows = statement.query(params_from_iter(args))?;
    let mut values = Vec::new();
    while let Some(row) = rows.next()? {
        let mut record = serde_json::Map::new();
        for (index, name) in names.iter().enumerate() {
            let v = match row.get_ref(index)? {
                ValueRef::Null => Value::Null,
                ValueRef::Integer(n) => Value::from(n),
                ValueRef::Real(n) => Value::from(n),
                ValueRef::Text(s) => Value::from(std::str::from_utf8(s)?),
                ValueRef::Blob(b) => json!({"blob":STANDARD.encode(b)}),
            };
            record.insert(name.clone(), v);
        }
        if op == "get" {
            return Ok(Value::Object(record));
        }
        values.push(Value::Object(record));
    }
    Ok(if op == "get" {
        Value::Null
    } else {
        Value::Array(values)
    })
}

fn serve(db: &Connection, token: &str, mut input: impl Read, mut output: impl Write) -> Result<()> {
    let mut scheduler = scheduler::Scheduler::default();
    let mut jobs = git::Jobs::default();
    let mut terminals = terminal::Terminals::default();
    loop {
        let mut header = [0u8; 4];
        if input.read(&mut header[..1])? == 0 {
            return Ok(());
        }
        input.read_exact(&mut header[1..])?;
        let len = u32::from_be_bytes(header) as usize;
        if len > 128 * 1024 * 1024 {
            return Err("storage request too large".into());
        }
        let mut buf = vec![0; len];
        input.read_exact(&mut buf)?;
        let request: Value = serde_json::from_slice(&buf)?;
        drop(buf);
        let result = if request["op"] == "session" {
            Ok(json!(token))
        } else if request["op"] == "pty" {
            terminals.handle(&request)
        } else if request["op"] == "git" {
            jobs.handle(&request)
        } else if request["op"] == "scheduler" {
            scheduler.handle(&request)
        } else {
            query(db, request)
        };
        let mut response = match result {
            Ok(value) => json!({"value":value}),
            Err(e) => json!({"error":e.to_string()}),
        };
        response["transaction"] = Value::Bool(!db.is_autocommit());
        let bytes = serde_json::to_vec(&response)?;
        output.write_all(&u32::try_from(bytes.len())?.to_be_bytes())?;
        output.write_all(&bytes)?;
        output.flush()?;
    }
}

fn main() -> Result<()> {
    let mode = env::args().nth(1).ok_or("missing service mode")?;
    if mode != "desktop" && mode != "serve" {
        return Err("unknown service mode".into());
    }
    let home = match env::var_os("MOCHI_HOME").filter(|s| !s.is_empty()) {
        Some(home) => PathBuf::from(home),
        None => PathBuf::from(env::var_os("HOME").ok_or("missing home")?).join(".mochi/database"),
    };
    fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(&home)?;
    let lock = Connection::open(home.join("service.lock"))?;
    lock.busy_timeout(Duration::ZERO)?;
    if let Err(e) = lock.execute_batch("BEGIN EXCLUSIVE") {
        if e.sqlite_error_code() == Some(ErrorCode::DatabaseBusy) {
            return Ok(());
        }
        return Err(e.into());
    }
    let db = Connection::open(home.join("workspace.db"))?;
    db.set_prepared_statement_cache_capacity(64);
    let root = if cfg!(debug_assertions) {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
    } else {
        env::current_exe()?
            .parent()
            .and_then(|p| p.parent())
            .ok_or("missing workspace")?
            .to_owned()
    };
    let node = if cfg!(debug_assertions) {
        PathBuf::from("node")
    } else {
        root.join("bin/node")
    };
    let listener = listener::Listener::bind(&home)?;
    let mut timeout = (mode == "desktop").then_some(Duration::from_secs(60));
    let mut generation = None;
    while let Some(stream) = listener.accept(timeout, generation)? {
        let mut cmd = Command::new(&node);
        cmd.current_dir(&root)
            .args([
                "--optimize-for-size",
                "--max-semi-space-size=1",
                "server/daemon.mjs",
                &mode,
                "rust-store",
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped());
        listener.inherit(&mut cmd, &stream);
        let mut child = cmd.spawn()?;
        generation = Some(child.id());
        drop(stream);
        let result = serve(
            &db,
            &listener.token,
            child.stdout.take().unwrap(),
            child.stdin.take().unwrap(),
        );
        if result.is_err() {
            let _ = child.kill();
        }
        let status = child.wait()?;
        result?;
        if !db.is_autocommit() {
            db.execute_batch("ROLLBACK")?;
        }
        match status.code() {
            Some(0) => break,
            Some(75) => timeout = None,
            Some(76) => timeout = Some(Duration::from_secs(45)),
            _ => return Err("adapter exited unsuccessfully".into()),
        }
    }
    Ok(())
}

#[test]
fn scheduler_adapter() -> Result<()> {
    let mut child = Command::new("node")
        .current_dir(env!("CARGO_MANIFEST_DIR"))
        .arg("../tests/native-scheduler.mjs")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()?;
    serve(
        &Connection::open_in_memory()?,
        "",
        child.stdout.take().unwrap(),
        child.stdin.take().unwrap(),
    )?;
    assert!(child.wait()?.success());
    Ok(())
}

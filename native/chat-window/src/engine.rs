//! The connection to the Ceruden engine on this computer: one JSON object a line, both ways.

use crate::picture::{Painter, Picture};
use crate::setup::Found;
use crate::start;
#[cfg(windows)]
use interprocess::os::windows::named_pipe::{DuplexPipeStream, RecvPipeStream, SendPipeStream, pipe_mode::Bytes};
use serde_json::{Value, json};
#[cfg(unix)]
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

/// Lets the window open, paint, and claim focus before spawning a cold engine behind it.
#[derive(Clone, Default)]
pub struct StartGate(Arc<(Mutex<bool>, Condvar)>);

impl StartGate {
    pub fn open(&self) {
        let (lock, ready) = &*self.0;
        let mut opened = lock.lock().unwrap();
        if !*opened {
            *opened = true;
            ready.notify_all();
        }
    }

    fn wait(&self, max: Duration) {
        let (lock, ready) = &*self.0;
        let opened = lock.lock().unwrap();
        if !*opened {
            let _ = ready.wait_timeout_while(opened, max, |opened| !*opened);
        }
    }
}

pub enum News {
    Online(Line),
    Offline(&'static str),
    Found(Vec<Found>),
    /// The page being watched, as it looks now.
    Picture(Picture),
    Frame {
        id: u64,
        answer: Result<Value, String>,
    },
}

pub const NOT_RUNNING: &str = "Ceruden is not running. Open it and this window will connect.";
pub const FAILED: &str = "Ceruden could not start. Try again, or restart your computer if it keeps happening.";
pub const STARTING: &str = "Starting Ceruden…";
const RUNTIME: &str = "ceruden-runtime.json";
const RETRY: Duration = Duration::from_millis(500);
const SOON: Duration = Duration::from_millis(10);
/// Fast reconnect polling while full Electron takes over `cerudend.lock` from the headless engine.
const HANDOVER_RETRY: Duration = Duration::from_millis(25);
const HANDOVER_POLLS: u8 = 80;
/// Caps how long a cold engine spawn yields to window creation, focus, and initial typing on recalled workspaces.
const START_YIELD: Duration = Duration::from_millis(400);
/// An engine of ours that keeps stopping is left alone after this many starts.
const STARTS: u8 = 4;

/// What the window writes to; it goes quiet once the connection is gone.
#[derive(Clone)]
pub struct Line {
    out: Sender<String>,
    token: String,
}

impl Line {
    #[cfg(test)]
    pub fn fake() -> Self {
        let (out, rx) = std::sync::mpsc::channel();
        std::mem::forget(rx);
        Self { out, token: String::new() }
    }

    pub fn ask(&self, id: u64, method: &str, params: Value, stream: bool) {
        self.out.send(self.request(id, method, params, stream)).ok();
    }

    pub fn ask_after(&self, wait: Duration, id: u64, method: &str, params: Value, stream: bool) {
        let (out, request) = (self.out.clone(), self.request(id, method, params, stream));
        std::thread::spawn(move || {
            std::thread::sleep(wait);
            out.send(request).ok();
        });
    }

    fn request(&self, id: u64, method: &str, params: Value, stream: bool) -> String {
        let mut request = json!({ "id": id.to_string(), "authToken": self.token, "method": method });
        if !params.is_null() {
            request["params"] = params
        }
        if stream {
            request["stream"] = json!(true)
        }
        let mut line = request.to_string();
        line.push('\n');
        line
    }
}

#[cfg(windows)]
type Reader = RecvPipeStream<Bytes>;
#[cfg(windows)]
type Writer = SendPipeStream<Bytes>;
type Inbox = Arc<Mutex<Vec<News>>>;

pub fn connect(inbox: Inbox, gate: StartGate, wake: impl Fn() + Clone + Send + 'static) {
    std::thread::spawn(move || {
        let (mut own, mut starts, mut told, mut yielded, mut handover) =
            (None::<std::process::Child>, 0, "", false, 0u8);
        loop {
            let mut why = follow(&inbox, &wake);
            if why != NOT_RUNNING {
                (told, starts, handover) = ("", 0, 0);
                start::no_need()
            }
            if let Some(Ok(Some(ended))) = own.as_mut().map(std::process::Child::try_wait) {
                own = None;
                if ended.code() == Some(start::ANOTHER_RUNS) {
                    handover = HANDOVER_POLLS;
                } else if starts < STARTS {
                    start::want()
                }
            }
            if own.is_none() {
                if !yielded && start::can() {
                    yielded = true;
                    gate.wait(START_YIELD);
                    why = follow(&inbox, &wake);
                    if why != NOT_RUNNING {
                        (told, starts, handover) = ("", 0, 0);
                        start::no_need();
                        continue;
                    }
                }
                own = start::start();
                starts = starts.saturating_add(u8::from(own.is_some()));
            }
            if own.is_some() {
                why = STARTING
            } else if why == NOT_RUNNING && starts >= STARTS {
                why = FAILED
            }
            if told != why {
                told = why;
                inbox.lock().unwrap().push(News::Offline(why));
                wake();
            }
            let wait = if own.is_some() {
                SOON
            } else if handover > 0 {
                handover -= 1;
                HANDOVER_RETRY
            } else {
                RETRY
            };
            std::thread::sleep(wait);
        }
    });
}

pub fn user_data() -> Option<PathBuf> {
    let set = |name| std::env::var_os(name).filter(|value| !value.is_empty()).map(PathBuf::from);
    if let Some(path) = set("CERUDEN_USER_DATA_PATH") {
        return Some(path);
    }
    if cfg!(target_os = "macos") {
        return Some(set("HOME")?.join("Library/Application Support/ceruden"));
    }
    if cfg!(windows) {
        // Some remote sign-ins leave out the first.
        let roaming = set("APPDATA").or_else(|| Some(set("USERPROFILE")?.join(r"AppData\Roaming")));
        return Some(roaming?.join("ceruden"));
    }
    Some(set("XDG_CONFIG_HOME").or_else(|| Some(set("HOME")?.join(".config")))?.join("ceruden"))
}

fn follow(inbox: &Inbox, wake: &(impl Fn() + Clone + Send + 'static)) -> &'static str {
    use std::io::{BufRead, BufReader, Write};
    let Some(((reader, mut writer), token)) = open() else { return NOT_RUNNING };
    let (out, lines): (Sender<String>, Receiver<String>) = channel();
    std::thread::spawn(move || {
        for line in lines {
            if writer.write_all(line.as_bytes()).is_err() {
                break;
            }
        }
    });
    inbox.lock().unwrap().push(News::Online(Line { out, token }));
    wake();
    let mut painter = None;
    for line in BufReader::new(reader).lines() {
        let Ok(line) = line else { break };
        if let Some(bytes) = line.strip_prefix(r#"{"ok":true,"binary":""#) {
            let painter = painter.get_or_insert_with(|| {
                let (inbox, wake) = (inbox.clone(), wake.clone());
                Painter::new(move |picture| {
                    inbox.lock().unwrap().push(News::Picture(picture));
                    wake()
                })
            });
            painter.paint(bytes.trim_end_matches(['"', '}']));
            continue;
        }
        if line == r#"{"_keepalive":true}"# {
            continue;
        }
        let Ok(mut frame) = serde_json::from_str::<Value>(&line) else { break };
        let Some(id) = frame["id"].as_str().and_then(|id| id.parse().ok()) else { continue };
        let answer = if frame["ok"] == true {
            Ok(frame["result"].take())
        } else {
            Err(frame["error"]["message"].as_str().unwrap_or("Ceruden could not do that.").to_string())
        };
        inbox.lock().unwrap().push(News::Frame { id, answer });
        wake();
    }
    "Reconnecting to Ceruden…"
}

/// What a running engine wrote down about itself.
fn runtime(file: &Path) -> Option<Value> {
    serde_json::from_slice(&std::fs::read(file).ok()?).ok()
}

fn endpoint<'a>(runtime: &'a Value, kind: &str) -> Option<&'a str> {
    runtime["transports"].as_array()?.iter().find(|entry| entry["kind"] == kind)?["endpoint"].as_str()
}

/// The two ends of the socket and its token, only when nobody else could have put that socket there.
#[cfg(unix)]
fn open() -> Option<((UnixStream, UnixStream), String)> {
    use std::os::unix::fs::MetadataExt;
    let file = user_data()?.join(RUNTIME);
    let me = std::fs::metadata(&file).ok()?.uid();
    let runtime = runtime(&file)?;
    let endpoint = Path::new(endpoint(&runtime, "unix")?);
    let folder = endpoint.parent()?;
    if Some(folder) != file.parent() {
        let owner = std::fs::symlink_metadata(folder).ok()?;
        if !owner.is_dir() || owner.uid() != me || owner.mode() & 0o077 != 0 {
            return None;
        }
    }
    let socket = UnixStream::connect(endpoint).ok()?;
    Some(((socket.try_clone().ok()?, socket), runtime["authToken"].as_str()?.to_string()))
}

/// The two ends of the pipe and its token.
#[cfg(windows)]
fn open() -> Option<((Reader, Writer), String)> {
    let runtime = runtime(&user_data()?.join(RUNTIME))?;
    let ends = pipe(endpoint(&runtime, "named-pipe")?, runtime["pid"].as_u64()?)?;
    Some((ends, runtime["authToken"].as_str()?.to_string()))
}

/// Anyone can take the name of a pipe whose engine is gone, but not that engine's process id.
#[cfg(windows)]
fn pipe(name: &str, owner: u64) -> Option<(Reader, Writer)> {
    // A pipe on another computer would be sent this person's sign-in.
    if !name.starts_with(r"\\.\pipe\") {
        return None;
    }
    let wait = interprocess::ConnectWaitMode::Timeout(Duration::from_secs(1));
    let pipe = DuplexPipeStream::<Bytes>::connect_by_path_with_wait_mode(name, wait).ok()?;
    (u64::from(pipe.server_process_id().ok()?) == owner).then(|| pipe.split())
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use interprocess::os::windows::named_pipe::PipeListenerOptions;
    use std::io::{BufRead, BufReader, Write};

    /// The window is always reading, so a write that waited for the read to end would never go out.
    #[test]
    fn a_pipe_is_written_to_while_it_is_being_read() {
        let name = format!(r"\\.\pipe\ceruden-test-{}", std::process::id());
        let engine = PipeListenerOptions::new().path(name.as_str()).create_duplex::<Bytes>().unwrap();
        std::thread::spawn(move || {
            for _ in 0..2 {
                let (reader, mut writer) = engine.accept().unwrap().split();
                for line in BufReader::new(reader).lines().map_while(Result::ok) {
                    writer.write_all(format!("heard {line}\n").as_bytes()).unwrap()
                }
            }
        });
        let me = u64::from(std::process::id());
        assert!(pipe(&name, me + 1).is_none());
        let (reader, mut writer) = pipe(&name, me).unwrap();
        let (tell, told) = channel();
        std::thread::spawn(move || {
            for line in BufReader::new(reader).lines().map_while(Result::ok) {
                tell.send(line).unwrap()
            }
        });
        let long = "é".repeat(400_000);
        for words in ["one", &long, "three"] {
            // Long enough for the read to be waiting again.
            std::thread::sleep(Duration::from_millis(100));
            writer.write_all(format!("{words}\n").as_bytes()).unwrap();
            assert_eq!(told.recv_timeout(Duration::from_secs(10)).unwrap(), format!("heard {words}"));
        }
    }
}

#[cfg(test)]
mod gate_tests {
    use super::*;

    #[test]
    fn start_gate_wakes_waiter_when_opened() {
        let gate = StartGate::default();
        let waiter = gate.clone();
        let (done_tx, done_rx) = channel();
        std::thread::spawn(move || {
            waiter.wait(Duration::from_secs(5));
            done_tx.send(()).unwrap();
        });
        gate.open();
        done_rx.recv_timeout(Duration::from_secs(1)).expect("gate should wake immediately");
    }
}

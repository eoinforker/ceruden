//! Starts Ceruden's engine when none is running. It stops by itself once this window is gone.

use crate::engine::user_data;
use crate::setup::home;
use sha2::Digest;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

/// Set when an engine should be started if none answers: at launch, or when asked.
static WANTED: AtomicBool = AtomicBool::new(true);
static APP: OnceLock<Option<PathBuf>> = OnceLock::new();
/// What an engine exits with when the profile is already in use.
pub const ANOTHER_RUNS: i32 = 3;
/// Gives the engine, and all it starts, a console that is never shown.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MARK: &str = "__CERUDEN_PATH__";
/// What an AppImage is started with where the system allows no sandbox.
const NO_SANDBOX: &str = "--no-sandbox";
const SHELL_WAIT: Duration = Duration::from_secs(5);

pub fn want() {
    WANTED.store(true, Ordering::Relaxed)
}

/// The desktop app may be about to reopen on this profile, so its engine is not replaced unasked.
pub fn no_need() {
    WANTED.store(false, Ordering::Relaxed)
}

/// Where the engine this window came with is: `node` beside `cerudend/cerudend.js`.
fn folder() -> Option<PathBuf> {
    let set = std::env::var_os("CERUDEN_ENGINE").filter(|value| !value.is_empty()).map(PathBuf::from);
    // On Windows the whole path would start with `\\?\`, which Node cannot run a script from.
    let own =
        std::env::current_exe().ok().and_then(|own| if cfg!(windows) { Some(own) } else { own.canonicalize().ok() });
    let beside = own.and_then(|own| Some(own.parent()?.to_path_buf()));
    let places = beside.iter().flat_map(|own| [own.join("engine"), own.join("../Resources/engine")]);
    set.into_iter().chain(places).find(|folder| folder.join("cerudend/cerudend.js").is_file())
}

/// The Ceruden this window came inside. It is then the engine too, with its full window a click away.
fn app() -> Option<PathBuf> {
    APP.get_or_init(|| {
        if let Some(set) = std::env::var_os("CERUDEN_APP").filter(|value| !value.is_empty()) {
            return Some(set.into());
        }
        let own = std::env::current_exe().ok()?;
        let own = if cfg!(windows) { own } else { own.canonicalize().ok()? };
        let name = if cfg!(target_os = "macos") {
            "Ceruden"
        } else if cfg!(windows) {
            "Ceruden.exe"
        } else {
            "ceruden-ide"
        };
        Some(own.parent()?.join(name)).filter(|app| app.is_file())
    })
    .clone()
}

pub fn has_full() -> bool {
    app().is_some()
}

/// The full app keeps the same choice (src/main/ipc/fast-window.ts), so either window can change it.
fn choice() -> Option<PathBuf> {
    Some(user_data()?.join("opens-in-full-window"))
}

pub fn prefers_full() -> bool {
    has_full() && choice().is_some_and(|file| file.exists())
}

pub fn prefer_full(full: bool) -> bool {
    let Some(file) = choice() else { return false };
    if full {
        if let Some(parent) = file.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        std::fs::write(file, "").is_ok()
    } else {
        match std::fs::remove_file(file) {
            Ok(()) => true,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => true,
            Err(_) => false,
        }
    }
}

/// Where Linux cannot sandbox it, the AppImage's launcher says so to this window only.
fn full(app: &Path) -> Command {
    let mut command = Command::new(app);
    command.env_remove("ELECTRON_RUN_AS_NODE");
    command.args(std::env::args_os().filter(|one| one == NO_SANDBOX));
    command
}

/// Links, files and switches are for the full app, as a person opens this window with nothing. Some open the full one with nothing too.
pub fn hand_over() -> bool {
    let mut given = std::env::args_os().skip(1).filter(|one| one != NO_SANDBOX).peekable();
    if given.peek().is_none() && !prefers_full() {
        return false;
    }
    let Some(mut command) = app().map(|app| full(&app)) else { return false };
    command.args(given);
    #[cfg(unix)]
    let _ = std::os::unix::process::CommandExt::exec(&mut command);
    command.spawn().is_ok()
}

/// Ceruden shows its full window, and what it is given, when it is opened again while it runs.
pub fn open_full(with: &[OsString]) -> bool {
    let Some(app) = app() else { return false };
    let mut command = full(&app);
    command.args(with);
    command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    let Ok(mut opened) = command.spawn() else { return false };
    std::thread::spawn(move || opened.wait());
    true
}

/// Windows zips keep no links, so there its Node is found where the engine keeps it.
fn node(folder: &Path) -> Option<PathBuf> {
    if !cfg!(windows) {
        return Some(folder.join("node"));
    }
    let kept = std::fs::read_dir(folder.join("runtimes")).into_iter().flatten().flatten().map(|one| one.path());
    [folder.to_path_buf()].into_iter().chain(kept).map(|place| place.join("node.exe")).find(|node| node.is_file())
}

pub fn can() -> bool {
    has_full() || folder().is_some()
}

const FAST_ENGINE_FILE: &str = "fast-window-engine.js";
const MAX_ASAR_HEADER: usize = 16 * 1024 * 1024;

/// Checks the ASAR pickle header for the packed pure-Node engine entry without reading archive payloads.
fn asar_has_fast_engine(asar: &Path) -> bool {
    use std::io::Read;
    let Ok(mut file) = std::fs::File::open(asar) else { return false };
    let mut prefix = [0u8; 16];
    if file.read_exact(&mut prefix).is_err() {
        return false;
    }
    let json_len = u32::from_le_bytes([prefix[12], prefix[13], prefix[14], prefix[15]]) as usize;
    if json_len == 0 || json_len > MAX_ASAR_HEADER {
        return false;
    }
    let mut header = vec![0u8; json_len];
    if file.read_exact(&mut header).is_err() {
        return false;
    }
    let needle = format!(r#""{FAST_ENGINE_FILE}""#);
    header.windows(needle.len()).any(|window| window == needle.as_bytes())
}

fn fast_engine_script(app: &Path) -> Option<PathBuf> {
    if std::env::var_os("CERUDEN_USE_ELECTRON_ENGINE").is_some_and(|value| value == "1") {
        return None;
    }
    if let Some(set) = std::env::var_os("CERUDEN_FAST_WINDOW_ENGINE").filter(|value| !value.is_empty()) {
        return Some(PathBuf::from(set));
    }
    let parent = app.parent()?;
    let asar = if cfg!(target_os = "macos") {
        parent.join("../Resources/app.asar")
    } else {
        parent.join("resources/app.asar")
    };
    asar.is_file()
        .then(|| asar_has_fast_engine(&asar).then(|| asar.join("out").join("main").join(FAST_ENGINE_FILE)))
        .flatten()
}

/// None when nobody asked for one, or this window came without one.
pub fn start() -> Option<Child> {
    let (app, folder) = (app(), folder());
    if app.is_none() && folder.is_none() || !WANTED.swap(false, Ordering::Relaxed) {
        return None;
    }
    let data = user_data()?;
    let mut used_pure_node = false;
    let mut command = match (&app, &folder) {
        (Some(app), _) => {
            if let Some(script) = fast_engine_script(app) {
                used_pure_node = true;
                let mut command = Command::new(app);
                command
                    .env("ELECTRON_RUN_AS_NODE", "1")
                    .env("CERUDEN_USER_DATA", &data)
                    .env("CERUDEN_USER_DATA_PATH", &data)
                    .arg(script)
                    .arg("--behind-fast-window");
                // AppImage passes `--no-sandbox` after script args so Node ignores it while full-window detection still sees it.
                command.args(std::env::args_os().filter(|one| one == NO_SANDBOX));
                command
            } else {
                let mut command = full(app);
                command.args(["--serve", "--serve-no-pairing", "--behind-fast-window"]);
                command
            }
        }
        (None, folder) => {
            let folder = folder.as_ref()?;
            let mut command = Command::new(node(folder)?);
            command.arg(folder.join("cerudend/cerudend.js")).args(["--no-pairing", "--stop-with-owner"]);
            command.env("CERUDEN_USER_DATA", &data);
            command
        }
    };
    command
        // Held open until this window ends, however it ends.
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(log(&data).map_or_else(Stdio::null, Stdio::from));
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, CREATE_NO_WINDOW);
    if let Some(home) = home() {
        command.current_dir(home);
    }
    // The full app asks the shell itself; pure-Node gets cached PATH without blocking spawn.
    let path = if used_pure_node {
        cached_shell_path(&data)
    } else if app.is_none() {
        shell_path(&data)
    } else {
        None
    };
    if let Some(path) = path {
        command.env("PATH", path);
    }
    command.spawn().ok()
}

/// One window to a profile: opening Ceruden again brings it forward.
pub fn is_first() -> bool {
    let Some(data) = user_data().filter(|_| has_full()) else { return true };
    let name = sha2::Sha256::digest(data.as_os_str().as_encoded_bytes());
    rune::single_instance(&format!("com.ceruden.fast-{:x}", u32::from_be_bytes([name[0], name[1], name[2], name[3]])))
}

fn log(data: &Path) -> Option<std::fs::File> {
    std::fs::create_dir_all(data.join("logs")).ok()?;
    std::fs::File::create(data.join("logs/chat-window-engine.log")).ok()
}

/// Uses cached login-shell PATH when already on disk and refreshes asynchronously after launch settles.
fn cached_shell_path(data: &Path) -> Option<String> {
    if !cfg!(target_os = "macos") || std::env::var_os("TERM").is_some() {
        return None;
    }
    let kept = data.join("chat-window-path");
    let known = std::fs::read_to_string(&kept).ok().filter(|path| !path.is_empty());
    let has_cached = known.is_some();
    std::thread::spawn(move || {
        if has_cached {
            std::thread::sleep(SHELL_WAIT);
        }
        if let Some(path) = ask_shell() {
            std::fs::write(&kept, &path).ok();
        }
    });
    known
}

/// An app opened from the Mac's Dock gets a bare PATH that finds no agents, so the shell is asked for its own.
fn shell_path(data: &Path) -> Option<String> {
    if !cfg!(target_os = "macos") || std::env::var_os("TERM").is_some() {
        return None;
    }
    let kept = data.join("chat-window-path");
    let known = std::fs::read_to_string(&kept).ok().filter(|path| !path.is_empty());
    let learn = move || {
        let path = ask_shell()?;
        std::fs::write(&kept, &path).ok();
        Some(path)
    };
    if known.is_some() {
        std::thread::spawn(learn);
        return known;
    }
    learn()
}

fn ask_shell() -> Option<String> {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let mut child = Command::new(shell)
        .args(["-ilc", &format!("printf '%s' '{MARK}'; printf '%s' \"$PATH\"; printf '%s' '{MARK}'")])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let began = Instant::now();
    while child.try_wait().ok()?.is_none() {
        if began.elapsed() > SHELL_WAIT {
            child.kill().ok();
            child.wait().ok();
            return None;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    let said = child.wait_with_output().ok()?.stdout;
    let path = String::from_utf8(said).ok()?.split(MARK).nth(1)?.trim().to_string();
    (!path.is_empty()).then_some(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn fake_asar(json: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("ceruden-asar-test-{}.asar", crate::request::uuid()));
        let len = json.len() as u32;
        let mut bytes = Vec::with_capacity(16 + json.len());
        bytes.extend_from_slice(&4u32.to_le_bytes());
        bytes.extend_from_slice(&(len + 8).to_le_bytes());
        bytes.extend_from_slice(&(len + 4).to_le_bytes());
        bytes.extend_from_slice(&len.to_le_bytes());
        bytes.extend_from_slice(json.as_bytes());
        std::fs::File::create(&path).unwrap().write_all(&bytes).unwrap();
        path
    }

    #[test]
    fn asar_header_detects_fast_window_engine_entry() {
        let with = fake_asar(r#"{"files":{"out":{"files":{"main":{"files":{"fast-window-engine.js":{"size":12}}}}}}}"#);
        let without = fake_asar(r#"{"files":{"out":{"files":{"main":{"files":{"index.js":{"size":12}}}}}}}"#);
        assert!(asar_has_fast_engine(&with));
        assert!(!asar_has_fast_engine(&without));
        std::fs::remove_file(with).ok();
        std::fs::remove_file(without).ok();
    }
}

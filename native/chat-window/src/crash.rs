//! Zero-overhead panic capture, privacy scrubbing, and one-click diagnostics for the fast window.

use serde_json::{Value, json};
use std::panic::PanicHookInfo;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

pub const MAX_CRASH_FILES: usize = 20;
pub const CRASH_DIR_NAME: &str = "crash-reports";
const ISSUES_URL: &str = "https://github.com/eoinforker/ceruden/issues/new";
const MAX_MESSAGE_CHARS: usize = 240;
const MAX_FRAME_CHARS: usize = 200;
const MAX_ISSUE_URL_LEN: usize = 2_000;

static STARTED_AT: OnceLock<Instant> = OnceLock::new();

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RecentCrash {
    pub role: String,
    pub error_name: String,
    pub error_message: String,
    pub timestamp: String,
    pub uptime_sec: u64,
    pub stack_frames: Vec<String>,
}

/// Installs a zero-runtime-cost panic hook that preserves the previous hook behavior.
pub fn install_panic_hook() {
    let _ = STARTED_AT.get_or_init(Instant::now);
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let _ = record_panic_in_default_dir(info);
        previous(info);
    }));
}

fn app_version() -> String {
    std::env::var("CERUDEN_APP_VERSION")
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string())
}

fn now_millis() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |duration| duration.as_millis())
}

fn uptime_seconds() -> u64 {
    STARTED_AT.get().map_or(0, |started| started.elapsed().as_secs())
}

fn panic_message(info: &PanicHookInfo<'_>) -> String {
    if let Some(text) = info.payload().downcast_ref::<&str>() {
        (*text).to_string()
    } else if let Some(text) = info.payload().downcast_ref::<String>() {
        text.clone()
    } else {
        "panic".to_string()
    }
}

fn record_panic_in_default_dir(info: &PanicHookInfo<'_>) -> std::io::Result<PathBuf> {
    let Some(data) = crate::engine::user_data() else {
        return Err(std::io::Error::new(std::io::ErrorKind::NotFound, "user_data unavailable"));
    };
    let message = panic_message(info);
    let location = info.location().map(|loc| format!("{}:{}:{}", loc.file(), loc.line(), loc.column()));
    write_panic_envelope(&data.join(CRASH_DIR_NAME), &message, location.as_deref(), uptime_seconds(), now_millis())
}

fn format_iso8601_utc(millis: u128) -> String {
    let total_secs = (millis / 1_000) as i64;
    let ms = (millis % 1_000) as u32;
    let days = total_secs.div_euclid(86_400);
    let secs_of_day = total_secs.rem_euclid(86_400);
    let hour = secs_of_day / 3_600;
    let minute = (secs_of_day % 3_600) / 60;
    let second = secs_of_day % 60;
    // Howard Hinnant's civil-from-days algorithm (UTC, zero external crates).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = mp + if mp < 10 { 3 } else { -9 };
    let year = y + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{ms:03}Z")
}

fn truncate_chars(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    let truncated: String = text.chars().take(max_chars).collect();
    format!("{truncated}...")
}

fn is_token_char(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.' | b'+' | b'/' | b'=' | b'~')
}

fn is_path_delim(ch: char) -> bool {
    ch.is_whitespace() || matches!(ch, '"' | '\'' | '`' | '<' | '>' | ')' | ',' | ';')
}

fn scrub_token_prefixes(input: &str) -> String {
    const PREFIXES: &[(&str, usize)] = &[
        ("github_pat_", 12),
        ("sk-ant-", 10),
        ("sk-proj-", 10),
        ("sk-", 12),
        ("ghp_", 16),
        ("gho_", 16),
        ("ghu_", 16),
        ("ghs_", 16),
        ("ghr_", 16),
        ("glpat-", 16),
        ("xoxb-", 10),
        ("xoxp-", 10),
        ("xoxa-", 10),
        ("xoxr-", 10),
        ("xoxs-", 10),
        ("AKIA", 16),
        ("AIza", 24),
        ("eyJ", 20),
    ];
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut index = 0;
    while index < bytes.len() {
        let rest = &input[index..];
        if let Some((prefix, min_tail)) = PREFIXES.iter().find(|(prefix, _)| rest.starts_with(prefix)) {
            let mut end = index + prefix.len();
            while end < bytes.len() && is_token_char(bytes[end]) {
                end += 1;
            }
            if end - (index + prefix.len()) >= *min_tail {
                out.push_str("[redacted-secret]");
                index = end;
                continue;
            }
        }
        let lower_prefix = rest.get(..7).map(str::to_ascii_lowercase);
        if lower_prefix.as_deref() == Some("bearer ")
            || rest.get(..6).map(str::to_ascii_lowercase).as_deref() == Some("basic ")
        {
            let prefix_len = if lower_prefix.as_deref() == Some("bearer ") { 7 } else { 6 };
            let mut end = index + prefix_len;
            while end < bytes.len() && bytes[end] == b' ' {
                end += 1;
            }
            let token_start = end;
            while end < bytes.len() && is_token_char(bytes[end]) {
                end += 1;
            }
            if end - token_start >= 12 {
                out.push_str("[redacted-secret]");
                index = end;
                continue;
            }
        }
        let Some(ch) = rest.chars().next() else { break };
        out.push(ch);
        index += ch.len_utf8();
    }
    out
}

fn scrub_key_values(input: &str) -> String {
    const SECRET_KEYS: &[&str] = &["api_key", "apikey", "token", "secret", "password", "auth", "cookie"];
    const PROMPT_KEYS: &[&str] = &["prompt", "user_prompt", "userprompt", "system_prompt", "messages"];
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut index = 0;
    while index < bytes.len() {
        let rest = &input[index..];
        let mut key_end = index;
        if bytes[key_end] == b'"' {
            key_end += 1;
        }
        let key_start = key_end;
        while key_end < bytes.len() && (bytes[key_end].is_ascii_alphanumeric() || matches!(bytes[key_end], b'_' | b'-'))
        {
            key_end += 1;
        }
        let key_slice = &input[key_start..key_end];
        let mut after_key = key_end;
        if after_key < bytes.len() && bytes[after_key] == b'"' {
            after_key += 1;
        }
        while after_key < bytes.len() && bytes[after_key] == b' ' {
            after_key += 1;
        }
        let lower_key = key_slice.to_ascii_lowercase();
        let is_prompt =
            !lower_key.is_empty() && PROMPT_KEYS.iter().any(|key| lower_key == *key || lower_key.ends_with(key));
        let is_secret =
            !lower_key.is_empty() && SECRET_KEYS.iter().any(|key| lower_key == *key || lower_key.ends_with(key));
        if (is_prompt || is_secret) && after_key < bytes.len() && matches!(bytes[after_key], b'=' | b':') {
            let mut val_start = after_key + 1;
            while val_start < bytes.len() && bytes[val_start] == b' ' {
                val_start += 1;
            }
            let mut val_end = val_start;
            if val_start < bytes.len() && matches!(bytes[val_start], b'"' | b'\'') {
                let quote = bytes[val_start];
                val_end = val_start + 1;
                while val_end < bytes.len() {
                    if bytes[val_end] == b'\\' && val_end + 1 < bytes.len() {
                        val_end += 2;
                        continue;
                    }
                    if bytes[val_end] == quote {
                        val_end += 1;
                        break;
                    }
                    val_end += 1;
                }
            } else {
                while val_end < bytes.len()
                    && !matches!(bytes[val_end], b' ' | b'\t' | b'\r' | b'\n' | b',' | b';' | b'}')
                {
                    val_end += 1;
                }
            }
            out.push_str(&lower_key);
            out.push_str(if is_prompt { "=[redacted-prompt]" } else { "=[redacted]" });
            index = val_end;
            continue;
        }
        let Some(ch) = rest.chars().next() else { break };
        out.push(ch);
        index += ch.len_utf8();
    }
    out
}

fn scrub_paths(input: &str, preserve_crate_relative: bool) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while !rest.is_empty() {
        if let Some(after) = rest.strip_prefix("<app>/") {
            let tail_end = after.find(is_path_delim).unwrap_or(after.len());
            let end = "<app>/".len() + tail_end;
            out.push_str(&rest[..end]);
            rest = &rest[end..];
            continue;
        }
        let is_unix_path = (rest.starts_with('/') && rest.len() > 2 && rest.as_bytes()[1].is_ascii_alphabetic())
            || rest.starts_with("file://");
        let is_win_path = rest.len() > 3
            && rest.as_bytes()[0].is_ascii_alphabetic()
            && rest.as_bytes()[1] == b':'
            && matches!(rest.as_bytes()[2], b'\\' | b'/');
        if is_unix_path || is_win_path {
            let end = rest.find(is_path_delim).unwrap_or(rest.len());
            let segment = &rest[..end];
            if preserve_crate_relative
                && let Some(pos) = segment.find("native/chat-window/").or_else(|| segment.find(r"native\chat-window\"))
            {
                out.push_str("<app>/");
                out.push_str(&segment[pos..].replace('\\', "/"));
            } else if segment.contains('/') || segment.contains('\\') {
                out.push_str("[redacted-path]");
            } else {
                out.push_str(segment);
            }
            rest = &rest[end..];
            continue;
        }
        let Some(ch) = rest.chars().next() else { break };
        out.push(ch);
        rest = &rest[ch.len_utf8()..];
    }
    out
}

pub fn scrub_text(
    raw: &str,
    home_dir: Option<&str>,
    username: Option<&str>,
    env_secrets: &[String],
    preserve_crate_relative: bool,
    max_chars: usize,
) -> String {
    let mut text = raw.to_string();
    for secret in env_secrets {
        if secret.len() >= 8 {
            text = text.replace(secret, "[redacted-secret]");
        }
    }
    if let Some(home) = home_dir.filter(|value| value.len() > 1) {
        text = text.replace(home, "<home>");
        let forward = home.replace('\\', "/");
        if forward != home {
            text = text.replace(&forward, "<home>");
        }
    }
    text = scrub_token_prefixes(&text);
    text = scrub_key_values(&text);
    text = scrub_paths(&text, preserve_crate_relative);
    if let Some(user) = username.filter(|value| value.len() >= 3) {
        text = text.replace(user, "<user>");
    }
    truncate_chars(text.trim(), max_chars)
}

fn current_env_secrets() -> Vec<String> {
    let mut secrets: Vec<String> = std::env::vars()
        .filter(|(key, value)| {
            let upper = key.to_ascii_uppercase();
            value.trim().len() >= 8
                && ["KEY", "TOKEN", "SECRET", "PASS", "AUTH", "COOKIE", "PRIVATE"]
                    .iter()
                    .any(|needle| upper.contains(needle))
        })
        .map(|(_, value)| value.trim().to_string())
        .collect();
    secrets.sort_by_key(|value| std::cmp::Reverse(value.len()));
    secrets
}

fn current_home_and_user() -> (Option<String>, Option<String>) {
    let home = std::env::var("HOME").ok().or_else(|| std::env::var("USERPROFILE").ok());
    let user = std::env::var("USER").ok().or_else(|| std::env::var("USERNAME").ok());
    (home, user)
}

pub fn write_panic_envelope(
    dir: &Path,
    message: &str,
    location: Option<&str>,
    uptime_sec: u64,
    now_ms: u128,
) -> std::io::Result<PathBuf> {
    let (home, user) = current_home_and_user();
    let secrets = current_env_secrets();
    let scrubbed_message = scrub_text(message, home.as_deref(), user.as_deref(), &secrets, false, MAX_MESSAGE_CHARS);
    let stack_frames: Vec<String> = location
        .map(|loc| scrub_text(loc, home.as_deref(), user.as_deref(), &secrets, true, MAX_FRAME_CHARS))
        .filter(|frame| !frame.is_empty())
        .into_iter()
        .collect();
    let pid = std::process::id();
    let id = format!("cw-{now_ms:015}-{pid}");
    let envelope = json!({
        "schemaVersion": 1,
        "id": id,
        "timestamp": format_iso8601_utc(now_ms),
        "appVersion": app_version(),
        "os": std::env::consts::OS,
        "osRelease": "",
        "arch": std::env::consts::ARCH,
        "role": "chat-window",
        "kind": "panic",
        "errorName": "Panic",
        "errorCode": Value::Null,
        "errorMessage": scrubbed_message,
        "stackFrames": stack_frames,
        "uptimeSec": uptime_sec,
    });

    std::fs::create_dir_all(dir)?;
    let filename = format!("crash-{now_ms:015}-chat-window-{pid}.json");
    let target = dir.join(filename);
    let payload = format!("{}\n", serde_json::to_string_pretty(&envelope).unwrap_or_else(|_| "{}".into()));
    std::fs::write(&target, payload)?;
    prune_ring_buffer(dir, MAX_CRASH_FILES);
    Ok(target)
}

fn sorted_crash_files(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut files: Vec<PathBuf> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with("crash-") && name.ends_with(".json"))
        })
        .collect();
    files.sort();
    files
}

fn prune_ring_buffer(dir: &Path, max_files: usize) {
    let files = sorted_crash_files(dir);
    if files.len() <= max_files {
        return;
    }
    for old in &files[..files.len() - max_files] {
        let _ = std::fs::remove_file(old);
    }
}

/// Reads the newest crash envelope from `crash-reports/` on demand (never during startup).
pub fn read_latest_crash(dir: &Path) -> Option<RecentCrash> {
    let (home, user) = current_home_and_user();
    let secrets = current_env_secrets();
    for path in sorted_crash_files(dir).into_iter().rev() {
        let Ok(raw) = std::fs::read_to_string(path) else { continue };
        let Ok(parsed) = serde_json::from_str::<Value>(&raw) else { continue };
        if parsed["schemaVersion"] != 1 {
            continue;
        }
        let role = parsed["role"].as_str()?.to_string();
        let error_name = parsed["errorName"].as_str().unwrap_or("Error");
        let error_message = parsed["errorMessage"].as_str().unwrap_or_default();
        let timestamp = parsed["timestamp"].as_str().unwrap_or_default().to_string();
        let uptime_sec = parsed["uptimeSec"].as_u64().unwrap_or(0);
        let stack_frames = parsed["stackFrames"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .take(6)
            .map(|frame| scrub_text(frame, home.as_deref(), user.as_deref(), &secrets, true, MAX_FRAME_CHARS))
            .collect();
        return Some(RecentCrash {
            role,
            error_name: scrub_text(error_name, home.as_deref(), user.as_deref(), &secrets, false, 80),
            error_message: scrub_text(
                error_message,
                home.as_deref(),
                user.as_deref(),
                &secrets,
                false,
                MAX_MESSAGE_CHARS,
            ),
            timestamp,
            uptime_sec,
            stack_frames,
        });
    }
    None
}

pub fn diagnostics_text(recent: Option<&RecentCrash>) -> String {
    let mut lines = vec![
        "Ceruden Diagnostics".to_string(),
        format!("Version: {}", app_version()),
        format!("OS: {} ({})", std::env::consts::OS, std::env::consts::ARCH),
        "Mode: fast-window".to_string(),
    ];
    if let Some(crash) = recent {
        lines.push(format!(
            "Last crash: [{}] {}: {} (uptime {}s)",
            crash.role, crash.error_name, crash.error_message, crash.uptime_sec
        ));
        if !crash.stack_frames.is_empty() {
            lines.push("Stack:".to_string());
            for frame in &crash.stack_frames {
                lines.push(format!("  {frame}"));
            }
        }
    }
    lines.join("\n")
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 32);
    for byte in input.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

pub fn issue_url(recent: Option<&RecentCrash>) -> String {
    let version = app_version();
    let title = match recent {
        Some(crash) => {
            truncate_chars(&format!("Crash ({}): {}: {}", crash.role, crash.error_name, crash.error_message), 120)
        }
        None => format!("Bug report: Ceruden {version}"),
    };
    let mut body = format!(
        "### Environment\n- Version: {version}\n- OS: {} ({})\n- Mode: fast-window\n",
        std::env::consts::OS,
        std::env::consts::ARCH
    );
    if let Some(crash) = recent {
        body.push_str(&format!(
            "\n### Error summary\n```text\n[{}] {}: {}\n",
            crash.role, crash.error_name, crash.error_message
        ));
        for frame in crash.stack_frames.iter().take(4) {
            body.push_str(frame);
            body.push('\n');
        }
        body.push_str("```\n");
    }
    body.push_str("\n### Steps to reproduce\n1. ");
    let build =
        |content: &str| format!("{ISSUES_URL}?title={}&body={}", percent_encode(&title), percent_encode(content));
    let mut url = build(&body);
    while url.len() > MAX_ISSUE_URL_LEN && body.len() > 80 {
        let next_len = (body.chars().count() * 4) / 5;
        body = truncate_chars(&body, next_len);
        url = build(&body);
    }
    url
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scrubber_redacts_secrets_paths_prompts_and_usernames() {
        let raw = "failed for /Users/alice/secret-repo with sk-ant-secretvalue1234567890 ghp_1234567890abcdefghij Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.sig prompt=\"my private prompt\" custom=super_secret_env_val";
        let scrubbed =
            scrub_text(raw, Some("/Users/alice"), Some("alice"), &["super_secret_env_val".to_string()], false, 240);
        assert!(!scrubbed.contains("alice"));
        assert!(!scrubbed.contains("secret-repo"));
        assert!(!scrubbed.contains("sk-ant-"));
        assert!(!scrubbed.contains("ghp_"));
        assert!(!scrubbed.contains("eyJhbGci"));
        assert!(!scrubbed.contains("private"));
        assert!(!scrubbed.contains("super_secret_env_val"));
    }

    #[test]
    fn panic_ring_buffer_caps_at_twenty_files_and_reads_latest() {
        let dir = std::env::temp_dir().join(format!("ceruden-crash-ops-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        for index in 0..25u128 {
            write_panic_envelope(
                &dir,
                &format!("boom #{index} at /Users/alice/repo"),
                Some("/Users/alice/ceruden/native/chat-window/src/state.rs:42:9"),
                index as u64,
                1_700_000_000_000 + index * 1_000,
            )
            .expect("write crash envelope");
        }
        let files = sorted_crash_files(&dir);
        assert_eq!(files.len(), MAX_CRASH_FILES);
        let latest = read_latest_crash(&dir).expect("latest crash");
        assert_eq!(latest.role, "chat-window");
        assert!(latest.error_message.contains("boom #24"));
        assert!(!latest.error_message.contains("alice"));
        assert_eq!(latest.stack_frames, vec!["<app>/native/chat-window/src/state.rs:42:9"]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn diagnostics_and_issue_url_include_mode_and_omit_secrets() {
        let crash = RecentCrash {
            role: "chat-window".into(),
            error_name: "Panic".into(),
            error_message: "index out of bounds".into(),
            timestamp: "2026-12-30T00:00:00.000Z".into(),
            uptime_sec: 12,
            stack_frames: vec!["<app>/native/chat-window/src/chat.rs:10:5".into()],
        };
        let text = diagnostics_text(Some(&crash));
        assert!(text.contains("Mode: fast-window"));
        assert!(text.contains("index out of bounds"));
        let url = issue_url(Some(&crash));
        assert!(url.starts_with(ISSUES_URL));
        assert!(url.len() <= MAX_ISSUE_URL_LEN);
        assert!(url.contains("fast-window"));
    }
}

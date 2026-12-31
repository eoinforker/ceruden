//! A newer Ceruden: offered quietly along the bottom, fetched and put in when asked.

use crate::look::Look;
use crate::state::{Asked, Doing, State};
use crate::view::SMALL;
use rune::{El, Tx, row, text};
use serde_json::{Value, json};
use std::time::Duration;

const LOOK_AGAIN: Duration = Duration::from_secs(1800);
const FETCHING: Duration = Duration::from_secs(1);

#[derive(Debug, PartialEq)]
pub enum Update {
    New(String),
    /// How much has arrived, of a hundred.
    Fetching(String, u8),
    Ready(String),
    /// The restart would stop chats that are working; asked once more first.
    Sure(String),
    Restarting,
}

/// What can be done about the update the engine tells of, if this Ceruden may do it by itself.
fn read(told: &Value) -> Option<Update> {
    if told["support"]["automatic"] != true {
        return None;
    }
    let status = &told["status"];
    let version = status["version"].as_str()?.to_string();
    match status["state"].as_str()? {
        "available" if status["externallyManaged"] != true => Some(Update::New(version)),
        "downloading" => {
            Some(Update::Fetching(version, status["percent"].as_f64().unwrap_or(0.0).clamp(0.0, 100.0) as u8))
        }
        "downloaded" if status["installing"] == true => Some(Update::Restarting),
        "downloaded" => Some(Update::Ready(version)),
        "error" if status["failurePhase"] == "install" => Some(Update::Ready(version)),
        "error" => Some(Update::New(version)),
        _ => None,
    }
}

impl State {
    pub fn look_for_update(&mut self, wait: Duration) {
        let Some(line) = &self.line else { return };
        self.last += 1;
        line.ask_after(wait, self.last, "updater.getStatus", Value::Null, false);
        self.asked.insert(self.last, Asked::Update);
    }

    pub fn take_update(&mut self, answer: Result<Value, String>) {
        self.update = answer.ok().and_then(|told| read(&told));
        self.look_for_update(if matches!(self.update, Some(Update::Fetching(..))) { FETCHING } else { LOOK_AGAIN })
    }

    fn press_update(&mut self) {
        let busy = self.threads.iter().any(|thread| matches!(thread.doing, Doing::Working | Doing::Needs));
        if matches!(self.update, Some(Update::Ready(_) | Update::Sure(_))) && self.files.any_unsaved() {
            self.error = Some("Some files have changes you have not saved. Save them, then restart.".into());
            return;
        }
        match self.update.take() {
            Some(Update::New(version)) => {
                self.ask("updater.download", Value::Null, Asked::Fetched);
                self.update = Some(Update::Fetching(version, 0))
            }
            Some(Update::Ready(version)) if busy => self.update = Some(Update::Sure(version)),
            Some(Update::Ready(version) | Update::Sure(version)) => {
                self.ask("updater.install", json!({ "expectedVersion": version }), Asked::Installed);
                self.update = Some(Update::Restarting)
            }
            as_it_was => self.update = as_it_was,
        }
    }

    pub fn take_fetched(&mut self, answer: Result<Value, String>) {
        if answer.is_err() {
            self.error = Some("The update could not be downloaded. Try again.".into())
        }
        self.look_for_update(Duration::ZERO)
    }

    /// The new Ceruden opens its own window, and this one would start the old engine again.
    pub fn take_installed(&mut self, answer: Result<Value, String>, tx: &mut Tx) {
        if answer.is_ok() {
            return tx.close_window();
        }
        self.error = Some("The update could not be put in. Try again.".into());
        self.look_for_update(Duration::ZERO)
    }
}

pub fn button(s: &State, l: &Look) -> Option<El> {
    let (words, help) = match s.update.as_ref()? {
        Update::New(version) => ("Update".to_string(), format!("Download Ceruden {version}")),
        Update::Fetching(version, part) => (format!("Updating {part}%"), format!("Downloading Ceruden {version}")),
        Update::Ready(version) => ("Restart to update".into(), format!("Ceruden {version} is ready")),
        Update::Sure(_) => ("Chats are working. Restart anyway?".into(), "They stop, and can carry on after".into()),
        Update::Restarting => ("Restarting…".into(), "Ceruden opens again by itself".into()),
    };
    Some(
        row()
            .key("update")
            .role("button")
            .label(&words)
            .help(&help)
            .focusable(true)
            .h(20.0)
            .px(8.0)
            .center()
            .radius(6.0)
            .hover_fill(l.hover)
            .focus_ring(2.0, 0.0, l.ring)
            .on_press(|s: &mut State| s.press_update())
            .child(text(words).font(SMALL).color(l.link)),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn told(automatic: bool, status: Value) -> Option<Update> {
        read(&json!({ "support": { "automatic": automatic }, "status": status }))
    }

    #[test]
    fn offers_only_what_it_can_do() {
        let new = json!({ "state": "available", "version": "2.0.0" });
        assert_eq!(told(true, new.clone()), Some(Update::New("2.0.0".into())));
        assert_eq!(told(false, new), None);
        let theirs = json!({ "state": "available", "version": "2.0.0", "externallyManaged": true });
        assert_eq!(told(true, theirs), None);
        assert_eq!(told(true, json!({ "state": "not-available" })), None);
        assert_eq!(told(true, json!({ "state": "error", "message": "offline" })), None);
        let failed = json!({ "state": "error", "message": "x", "failurePhase": "install", "version": "2.0.0" });
        assert_eq!(told(true, failed), Some(Update::Ready("2.0.0".into())));
    }
}

//! What the window showed last, kept on this computer, so it is all there before the engine has started.

use crate::attached::Message;
use crate::chat::Chat;
use crate::drafts::unstarted;
use crate::engine::{STARTING, user_data};
use crate::people::{Bot, Place, Project};
use crate::state::{Asked, Doing, Fresh, Sending, State};
use serde_json::{Value, json};
use std::io::Write;
use std::path::{Path, PathBuf};

const KEPT: &str = "chat-window-last.json";
/// Changes when an older file can no longer be read.
const SHAPE: u64 = 1;
/// Past this the start would wait on reading it.
const MOST: usize = 4_000_000;

#[derive(Default)]
pub struct Recall {
    pub projects: Value,
    pub places: Value,
    pub bots: Value,
    /// The open chat is from last time; the engine has not listed it yet.
    pub unsure: bool,
    /// Said before the engine was there to hear it.
    pub held: Vec<Sending>,
}

impl State {
    pub fn recall(&mut self) {
        self.recall_drafts();
        let Some(kept) = user_data().and_then(|folder| read(&folder.join(KEPT))) else { return };
        self.projects = Project::read(&kept["projects"]);
        self.places = Place::read(&kept["places"]);
        self.bots = Bot::read(&kept["bots"]);
        self.recall_ready(&kept["ready"]);
        self.usual = serde_json::from_value(kept["usual"].clone()).unwrap_or_default();
        self.tabs(&kept["threads"]);
        for thread in &mut self.threads {
            thread.doing = Doing::Idle
        }
        // Only the engine's own list counts as one.
        self.listed = false;
        if let Some(chat) = Chat::recalled(&kept["chat"])
            && self.threads.iter().any(|thread| thread.session == chat.session)
        {
            self.recall.unsure = true;
            self.was_here(&chat.session.clone());
            self.draft = self.drafts.remove(&chat.session).unwrap_or_default();
            self.chat = Some(chat);
            return;
        }
        if self.setup.is_none()
            && self.threads.is_empty()
            && !self.nothing_chosen()
            && let Some(place) = self.here().map(String::from)
        {
            let agent = if self.helper.is_empty() { "claude".into() } else { self.helper.clone() };
            self.recall.unsure = true;
            self.draft = self.drafts.remove(&unstarted(&place)).unwrap_or_default();
            self.fresh = Some(Fresh { place, agent, model: None, effort: None });
            self.defer_ready();
        }
    }

    /// The engine has listed its chats: one that is gone since last time makes room for the newest.
    pub fn sure(&mut self) {
        if !std::mem::take(&mut self.recall.unsure) {
            return;
        }
        if self.chat.is_some() {
            let gone = self.chat.as_ref().is_some_and(|chat| self.thread(&chat.session).is_none());
            if !gone {
                if let Some(chat) = &self.chat {
                    let session = chat.session.clone();
                    self.ask("agentSession.options", json!({ "sessionId": session }), Asked::Models(session.clone()));
                }
            } else {
                self.asked.remove(&self.following);
                self.chat = None;
                self.error = None;
                self.let_go()
            }
            return;
        }
        if let Some(fresh) = &self.fresh {
            let place_gone = self.placed && !self.places.iter().any(|place| place.id == fresh.place);
            if place_gone || (!self.threads.is_empty() && self.draft.text.is_empty()) {
                self.fresh = None;
            }
        }
    }

    pub fn starting(&self) -> bool {
        self.trouble.is_none_or(|why| why == STARTING)
    }

    /// Words said too early go back in the message box when nobody will hear them.
    pub fn let_go(&mut self) {
        let held: Vec<Sending> = self.recall.held.drain(..).filter(|one| !one.said.is_empty()).collect();
        if !held.is_empty() {
            let typed = Message::written(&std::mem::take(&mut self.draft));
            for said in held.iter().map(|one| &one.said).chain((!typed.is_empty()).then_some(&typed)) {
                said.put_back(&mut self.draft)
            }
        }
    }

    /// Keeps what is shown now, away from the window's own thread.
    pub fn keep(&mut self) {
        let Some(folder) = user_data().filter(|_| self.listed && !self.recall.unsure) else { return };
        let threads: Vec<Value> = self
            .threads
            .iter()
            .map(|one| {
                json!({ "worktree": one.place, "tabs": [{ "type": "agent-session", "sessionId": one.session,
                    "title": one.name, "agent": one.agent, "last": one.last, "chatStatus": { "updatedAt": one.at } }] })
            })
            .collect();
        let kept = json!({
            "shape": SHAPE, "projects": self.recall.projects, "places": self.recall.places,
            "bots": self.recall.bots, "threads": { "snapshots": threads }, "ready": self.kept_ready(), "usual": self.usual,
            "chat": self.chat.as_ref().map(Chat::kept)
        });
        std::thread::spawn(move || write(&folder.join(KEPT), &kept));
        self.keep_drafts()
    }
}

fn read(file: &Path) -> Option<Value> {
    let kept = std::fs::read(file).ok().filter(|bytes| bytes.len() <= MOST)?;
    serde_json::from_slice::<Value>(&kept).ok().filter(|kept| kept["shape"] == SHAPE)
}

/// Whole or not at all, and for this person only: it holds their words.
pub fn write(file: &Path, kept: &Value) -> Option<()> {
    let bytes = serde_json::to_vec(kept).ok().filter(|bytes| bytes.len() <= MOST)?;
    let beside = PathBuf::from(format!("{}.{}", file.display(), crate::request::uuid()));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let done =
        options.open(&beside).and_then(|mut open| open.write_all(&bytes)).and_then(|()| std::fs::rename(&beside, file));
    if done.is_err() {
        std::fs::remove_file(&beside).ok();
    }
    done.ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::Thread;
    use rune::TextEdit;

    fn sample_fresh() -> Fresh {
        Fresh { place: "wt-1".into(), agent: "claude".into(), model: None, effort: None }
    }

    fn sample_thread() -> Thread {
        Thread {
            session: "s-1".into(),
            place: "wt-1".into(),
            name: "Chat".into(),
            agent: "claude".into(),
            doing: Doing::Idle,
            at: 1.0,
            last: String::new(),
        }
    }

    #[test]
    fn sure_keeps_recalled_fresh_while_user_has_typed_and_clears_when_empty_and_threads_exist() {
        let mut typing = State::default();
        typing.fresh = Some(sample_fresh());
        typing.recall.unsure = true;
        typing.draft = TextEdit::new("hello");
        typing.threads.push(sample_thread());
        typing.sure();
        assert!(typing.fresh.is_some());
        assert_eq!(typing.draft.text, "hello");

        let mut empty = State::default();
        empty.fresh = Some(sample_fresh());
        empty.recall.unsure = true;
        empty.threads.push(sample_thread());
        empty.sure();
        assert!(empty.fresh.is_none());
    }
}

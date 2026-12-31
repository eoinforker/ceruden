//! Messages that are not sent yet: where each belongs, and keeping them when the window closes.

use crate::attached::Message;
use crate::engine::user_data;
use crate::state::{Asked, Sending, State, plainly};
use rune::{CloseResponse, TextEdit, Tx};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::Path;

const KEPT: &str = "chat-window-drafts.json";
/// What the engine takes in one message.
const MOST: usize = 256 * 1024;
/// A longer line makes the engine hang up, before it can say why.
pub const LINE: usize = 1024 * 1024 - 1024;
pub const TOO_MUCH: &str = "That is too much for Ceruden to take at once.";
const TOO_LONG: &str = "That message is too long. Save it as a file and drop the file here instead.";

pub fn unstarted(place: &str) -> String {
    format!("new:{place}")
}

/// Before anything typed since.
fn put_before(said: &Message, draft: &mut TextEdit) {
    let typed = Message::written(&std::mem::take(draft));
    said.put_back(draft);
    if !typed.is_empty() {
        typed.put_back(draft)
    }
}

fn write(file: &Path, kept: &HashMap<String, Value>) {
    if kept.is_empty() {
        std::fs::remove_file(file).ok();
    } else {
        crate::recall::write(file, &json!(kept));
    }
}

impl State {
    fn draft_key(&self) -> Option<String> {
        let chat = self.chat.as_ref().map(|chat| chat.session.clone());
        chat.or_else(|| self.fresh.as_ref().map(|fresh| unstarted(&fresh.place)))
    }

    pub fn fits(&mut self, said: &Message) -> bool {
        let fits = said.body()["blocks"].to_string().len() <= MOST;
        if !fits {
            self.error = Some(TOO_LONG.into())
        }
        fits
    }

    /// Puts what is being written with the chat it is for.
    pub fn set_aside(&mut self) {
        let Some(key) = self.draft_key() else { return };
        if self.draft.text.is_empty() && self.draft.pills().next().is_none() {
            self.drafts.remove(&key);
            return;
        }
        let focused = self.draft.focused;
        let mut draft = std::mem::take(&mut self.draft);
        draft.focused = false;
        self.draft.focused = focused;
        self.drafts.insert(key, draft);
    }

    /// Loads the saved draft for `key` while keeping focus intact for instant typing after Cmd+N or chat switch.
    pub fn take_draft(&mut self, key: &str) {
        let focused = self.draft.focused;
        if let Some(mut next) = self.drafts.remove(key) {
            next.focused = focused;
            self.draft = next;
        } else if !self.draft.text.is_empty() || self.draft.pills().next().is_some() {
            self.draft = TextEdit::default();
            self.draft.focused = focused;
        }
    }

    /// Something said did not go through: its words return to the chat they were for.
    pub fn refused(&mut self, sending: Sending, words: String) {
        let open = self.chat.as_ref().is_some_and(|chat| chat.session == sending.session);
        if open {
            self.error = Some(plainly(words))
        }
        let Some(fresh) = sending.fresh else {
            let draft = if open { &mut self.draft } else { self.drafts.entry(sending.session).or_default() };
            if !sending.said.is_empty() {
                put_before(&sending.said, draft)
            }
            return;
        };
        // The engine never made that chat, so it is a new one again.
        self.threads.retain(|thread| thread.session != sending.session);
        if open {
            self.chat = None;
            put_before(&sending.said, &mut self.draft);
            self.fresh = Some(fresh);
            return;
        }
        let since = self.drafts.remove(&sending.session).unwrap_or_default();
        let waiting = self.fresh.as_ref().is_some_and(|now| now.place == fresh.place);
        let draft = if waiting { &mut self.draft } else { self.drafts.entry(unstarted(&fresh.place)).or_default() };
        put_before(&Message::written(&since), draft);
        put_before(&sending.said, draft)
    }

    /// Closing asks once when a file would lose its changes.
    pub fn may_close(&mut self) -> CloseResponse {
        if self.files.any_unsaved() && !std::mem::replace(&mut self.warned, true) {
            self.error = Some("Some files have changes you have not saved. Close again to lose them.".into());
            return CloseResponse::Defer;
        }
        CloseResponse::Close
    }

    fn drain_pending_for_close(&mut self) {
        if let Some(pending) = self.warmth.pending.take()
            && !pending.said.is_empty()
        {
            self.refused(pending, String::new());
            self.set_aside()
        }
    }

    pub fn closing(&mut self, _: &mut Tx) {
        self.let_go();
        self.set_aside();
        self.drain_pending_for_close();
        if self.line.is_none() {
            // Nobody has said these arrived, and nobody will be here to ask again.
            for asked in std::mem::take(&mut self.asked).into_values() {
                if let Asked::Said(sending) = asked
                    && !sending.said.is_empty()
                {
                    self.refused(sending, String::new());
                    self.set_aside()
                }
            }
        }
        if let Some(folder) = user_data() {
            write(&folder.join(KEPT), &self.kept_drafts())
        }
    }

    /// Kept while the window is open too, so what was sent does not come back after a crash.
    pub fn keep_drafts(&self) {
        if let Some(file) = user_data().map(|folder| folder.join(KEPT)) {
            let kept = self.kept_drafts();
            std::thread::spawn(move || write(&file, &kept));
        }
    }

    fn kept_drafts(&self) -> HashMap<String, Value> {
        let known = |key: &str| !self.listed || key.starts_with("new:") || self.thread(key).is_some();
        let here = self.draft_key().map(|key| (key, &self.draft));
        let all = self.drafts.iter().map(|(key, draft)| (key.clone(), draft)).chain(here);
        all.filter(|(key, _)| known(key))
            .map(|(key, draft)| (key, Message::written(draft)))
            .filter(|(_, said)| !said.is_empty())
            .map(|(key, said)| (key, json!({ "text": said.text, "pictures": said.pictures })))
            .collect()
    }

    pub fn recall_drafts(&mut self) {
        let Some(bytes) = user_data().and_then(|folder| std::fs::read(folder.join(KEPT)).ok()) else { return };
        let Ok(Value::Object(kept)) = serde_json::from_slice(&bytes) else { return };
        for (key, said) in kept {
            let pictures = said["pictures"].as_array().into_iter().flatten().filter_map(Value::as_str);
            let text = said["text"].as_str().unwrap_or_default().into();
            let mut draft = TextEdit::default();
            Message { text, pictures: pictures.map(String::from).collect() }.put_back(&mut draft);
            self.drafts.insert(key, draft);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::Chat;
    use crate::state::Fresh;

    fn open(state: &mut State, session: &str, typed: &str) {
        state.chat = Some(Chat::new(session.into()));
        state.draft = TextEdit::new(typed)
    }

    fn said(session: &str, words: &str, fresh: Option<Fresh>) -> Sending {
        Sending::of(session, Message::from(words.to_string()), fresh)
    }

    #[test]
    fn refused_words_never_reach_another_chat_and_never_replace_what_was_typed() {
        let mut state = State::default();
        open(&mut state, "b", "");
        state.refused(said("a", "for a", None), "No.".into());
        assert_eq!((state.draft.text.as_str(), state.error.as_deref()), ("", None));
        assert_eq!(state.drafts["a"].text, "for a");

        state.draft = TextEdit::new("next");
        state.refused(said("b", "for b", None), "No.".into());
        assert_eq!(state.draft.text, "for b\n\nnext");
        assert_eq!(state.error.as_deref(), Some("Ceruden could not do that (No.)."));
    }

    #[test]
    fn a_chat_that_never_started_is_a_new_one_again() {
        let fresh = Fresh { place: "shop".into(), agent: "claude".into(), model: None, effort: None };
        let mut state = State::default();
        open(&mut state, "made-up", "and more");
        state.refused(said("made-up", "start", Some(fresh.clone())), "No.".into());
        assert!(state.chat.is_none());
        assert_eq!(state.fresh.as_ref().map(|fresh| fresh.place.as_str()), Some("shop"));
        assert_eq!(state.draft.text, "start\n\nand more");

        let mut left = State::default();
        open(&mut left, "other", "mine");
        left.drafts.insert("made-up".into(), TextEdit::new("and more"));
        left.refused(said("made-up", "start", Some(fresh)), "No.".into());
        assert_eq!(left.draft.text, "mine");
        assert_eq!(left.drafts["new:shop"].text, "start\n\nand more");
    }

    #[test]
    fn pending_first_message_is_kept_when_closing() {
        let fresh = Fresh { place: "shop".into(), agent: "claude".into(), model: None, effort: None };
        let mut state = State::default();
        state.warmth.pending = Some(said("sess-1", "still starting", Some(fresh)));
        state.drain_pending_for_close();
        assert_eq!(state.kept_drafts()["new:shop"]["text"], "still starting");
    }

    #[test]
    fn take_draft_preserves_focus_across_empty_and_saved_switches() {
        let mut state = State::default();
        open(&mut state, "a", "");
        state.draft.focused = true;
        state.set_aside();
        assert!(state.draft.focused);
        assert!(!state.drafts.contains_key("a"));

        state.take_draft("new:shop");
        assert!(state.draft.focused);
        assert!(state.draft.text.is_empty());

        state.drafts.insert("b".into(), TextEdit::new("saved"));
        state.take_draft("b");
        assert!(state.draft.focused);
        assert_eq!(state.draft.text, "saved");
    }
}

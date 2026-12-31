//! The agent starts as soon as a new chat opens or typing begins, so sending waits for nothing.

use crate::request::{change, uuid};
use crate::state::{Asked, CREATE, Fresh, SETTLED, Sending, State};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// Harmonized with the engine's 15 s viewed-idle agent retirement so typing always re-warms a stopped agent.
const ASK_AGAIN: Duration = Duration::from_secs(12);
/// Yields the first ~250 ms after opening a new chat so typing renders with zero backend/agent contention.
pub(crate) const READY_DELAY: Duration = Duration::from_millis(250);

/// A chat the engine has made (or is making) that nobody has said anything in yet.
pub struct Ready {
    pub session: String,
    fresh: Fresh,
    fence: Option<u64>,
    made: bool,
}

pub enum Claimed {
    Made(String, Option<u64>),
    InFlight(String),
    None,
}

#[derive(Default)]
pub struct Warmth {
    pub ready: Option<Ready>,
    /// A first message pressed while its pre-created chat's reply is still in flight.
    pub pending: Option<Sending>,
    /// Earliest instant a newly opened chat starts background pre-create.
    pub ready_at: Option<Instant>,
    /// A new-chat shape whose pre-create already failed; skipped by `mind_ready` so failures never loop.
    failed: Option<Fresh>,
    /// Left from a window that ended with one ready.
    pub left: Option<(String, String)>,
    asked: Option<(String, Instant)>,
    /// The chat last looked at, and what its message box already held.
    found: (Option<String>, String),
}

impl State {
    /// Whether this chat is only being held for a first message.
    pub fn held_ready(&self, session: &str) -> bool {
        self.warmth.ready.as_ref().is_some_and(|ready| ready.session == session)
            || self.warmth.left.as_ref().is_some_and(|(left, _)| left == session)
    }

    pub fn defer_ready(&mut self) {
        self.warmth.ready_at = Some(Instant::now() + READY_DELAY);
    }

    pub fn mind_ready(&mut self) {
        if self.line.is_none() {
            return;
        }
        if let Some((session, place)) = self.warmth.left.take() {
            self.close_unsaid(&session, &place)
        }
        if self.fresh.is_none() {
            self.warmth.ready_at = None;
            self.warmth.failed = None;
            self.drop_ready();
            if self.typing() {
                self.warm_open()
            }
            return;
        }
        if !self.listed || self.setup.is_some() || self.warmth.pending.is_some() {
            return;
        }
        if self.warmth.ready_at.is_some_and(|at| Instant::now() < at) {
            return;
        }
        self.warmth.ready_at = None;
        let Some(fresh) = self.fresh.clone().filter(|fresh| !fresh.place.is_empty()) else { return };
        if self.warmth.failed.as_ref() == Some(&fresh) {
            return;
        }
        self.warmth.failed = None;
        if let Some(ready) = self.warmth.ready.as_ref().filter(|ready| ready.fresh == fresh) {
            if ready.made {
                let session = ready.session.clone();
                if self.typing() {
                    self.warm_session(session)
                }
            }
            return;
        }
        self.drop_ready();
        let session = uuid();
        let mut fields = json!({ "worktree": format!("id:{}", fresh.place), "agent": fresh.agent });
        if let Some(options) = crate::models::options(fresh.model.as_ref(), fresh.effort.as_ref()) {
            fields["options"] = options
        }
        let params = change(CREATE, &session, None, fields);
        if self.ask(CREATE, params, Asked::Ready(session.clone(), fresh.place.clone())) {
            self.warmth.ready = Some(Ready { session, fresh, fence: None, made: false })
        }
    }

    /// A message kept from before starts nothing until it is changed.
    fn typing(&mut self) -> bool {
        let here = self.chat.as_ref().filter(|_| self.fresh.is_none()).map(|chat| chat.session.clone());
        if self.warmth.found.0 != here {
            self.warmth.found = (here, self.draft.text.clone())
        }
        !self.draft.text.trim().is_empty() && self.draft.text != self.warmth.found.1
    }

    fn warm_open(&mut self) {
        let Some(chat) = self.chat.as_ref().filter(|chat| chat.loaded && !chat.working) else { return };
        self.warm_session(chat.session.clone())
    }

    fn warm_session(&mut self, session: String) {
        let lately = |(asked, at): &(String, Instant)| *asked == session && at.elapsed() < ASK_AGAIN;
        if self.warmth.asked.as_ref().is_some_and(lately) {
            return;
        }
        self.warmth.asked = Some((session.clone(), Instant::now()));
        self.ask("agentSession.warm", json!({ "sessionId": session }), Asked::Plain);
    }

    pub fn take_ready(&mut self, session: String, place: &str, answer: Result<Value, String>) -> bool {
        let pending = self.warmth.pending.as_ref().is_some_and(|queued| queued.session == session);
        let ok = answer.map_err(drop).and_then(|result| (result["ok"] != false).then_some(result).ok_or(()));
        if pending {
            let Some(queued) = self.warmth.pending.take() else { return false };
            match ok {
                Ok(result) => {
                    self.hear_now();
                    self.send_to_ready(queued.session, result["fence"].as_u64(), queued.said);
                }
                Err(()) => self.say_again(queued),
            }
            return true;
        }
        let Ok(result) = ok else {
            if self.warmth.ready.as_ref().is_some_and(|ready| ready.session == session)
                && let Some(ready) = self.warmth.ready.take()
            {
                self.warmth.failed = Some(ready.fresh);
            }
            return false;
        };
        self.hear_now();
        match self.warmth.ready.as_mut().filter(|ready| ready.session == session) {
            Some(ready) => {
                ready.made = true;
                ready.fence = result["fence"].as_u64();
                self.warmth.asked = Some((session.clone(), Instant::now()));
                self.ask("agentSession.warm", json!({ "sessionId": session }), Asked::Plain);
                self.keep_at = Some(Instant::now() + SETTLED);
            }
            None => self.close_unsaid(&session, place),
        }
        false
    }

    pub fn ready_for(&self, fresh: &Fresh) -> Option<&str> {
        let ready = self.warmth.ready.as_ref().filter(|ready| ready.fresh == *fresh);
        ready.map(|ready| ready.session.as_str())
    }

    /// The chat held for this first message: ready now, still being created in flight, or none.
    pub fn claim_ready(&mut self, fresh: &Fresh) -> Claimed {
        self.warmth.failed = None;
        if self.warmth.ready.as_ref().is_some_and(|ready| ready.fresh == *fresh) {
            let ready = self.warmth.ready.take().unwrap();
            return if ready.made {
                Claimed::Made(ready.session, ready.fence)
            } else {
                Claimed::InFlight(ready.session)
            };
        }
        self.drop_ready();
        Claimed::None
    }

    fn drop_ready(&mut self) {
        // One still being made is closed once its answer comes.
        if let Some(ready) = self.warmth.ready.take().filter(|ready| ready.made) {
            self.close_unsaid(&ready.session, &ready.fresh.place);
            self.keep()
        }
    }

    /// The engine went away while making it, and may have finished.
    pub fn forget_ready(&mut self, session: &str, place: &str) {
        self.warmth.ready = self.warmth.ready.take().filter(|ready| ready.session != session);
        if self.warmth.pending.as_ref().is_some_and(|queued| queued.session == session) {
            if let Some(queued) = self.warmth.pending.take() {
                self.say_again(queued)
            }
            return;
        }
        self.close_unsaid(session, place)
    }

    fn close_unsaid(&mut self, session: &str, place: &str) {
        let tab = format!("agent-session:{session}");
        let tab = json!({ "worktree": format!("id:{place}"), "tabId": tab, "reason": "user" });
        self.ask("session.tabs.close", tab, Asked::Plain);
    }

    pub fn kept_ready(&self) -> Value {
        let ready = self.warmth.ready.as_ref().filter(|ready| ready.made);
        ready.map_or(Value::Null, |ready| json!([ready.session, ready.fresh.place]))
    }

    pub fn recall_ready(&mut self, kept: &Value) {
        self.warmth.left = kept[0].as_str().zip(kept[1].as_str()).map(|(session, place)| (session.into(), place.into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_fresh() -> Fresh {
        Fresh { place: "wt-1".into(), agent: "claude".into(), model: None, effort: None }
    }

    #[test]
    fn claim_ready_returns_in_flight_before_create_reply_and_made_after() {
        let fresh = sample_fresh();
        let mut state = State::default();
        state.warmth.ready = Some(Ready { session: "sess-1".into(), fresh: fresh.clone(), fence: None, made: false });
        assert!(matches!(state.claim_ready(&fresh), Claimed::InFlight(ref id) if id == "sess-1"));
        assert!(state.warmth.ready.is_none());

        state.warmth.ready = Some(Ready { session: "sess-2".into(), fresh: fresh.clone(), fence: Some(7), made: true });
        assert!(matches!(state.claim_ready(&fresh), Claimed::Made(ref id, Some(7)) if id == "sess-2"));
    }

    #[test]
    fn forget_ready_requeues_pending_first_message_instead_of_dropping_it() {
        let fresh = sample_fresh();
        let mut state = State::default();
        let mut draft = rune::TextEdit::default();
        draft.text = "hello".into();
        let said = crate::attached::Message::written(&draft);
        state.warmth.pending = Some(Sending::of("sess-1", said, Some(fresh)));
        state.forget_ready("sess-1", "wt-1");
        assert!(state.warmth.pending.is_none());
        assert!(state.asked.values().any(|asked| matches!(asked, Asked::Said(s) if s.session == "sess-1")));
    }

    #[test]
    fn take_ready_error_records_failed_fresh_and_prevents_retry_loop() {
        let fresh = sample_fresh();
        let mut state = State::default();
        state.line = Some(crate::engine::Line::fake());
        state.listed = true;
        state.fresh = Some(fresh.clone());
        state.warmth.ready = Some(Ready { session: "sess-bad".into(), fresh: fresh.clone(), fence: None, made: false });

        state.take_ready("sess-bad".into(), "wt-1", Err("agent_missing".into()));
        assert!(state.warmth.ready.is_none());
        assert!(state.warmth.failed.as_ref() == Some(&fresh));

        // Calling mind_ready() repeatedly must not fire another CREATE for the same failing Fresh.
        state.mind_ready();
        assert!(state.warmth.ready.is_none());
        assert!(state.asked.is_empty());

        // Pressing Enter still returns Claimed::None so send_new surfaces the real error.
        assert!(matches!(state.claim_ready(&fresh), Claimed::None));
        assert!(state.warmth.failed.is_none());
    }

    #[test]
    fn stale_made_ready_rewarms_when_typing_after_cooldown() {
        let fresh = sample_fresh();
        let mut state = State::default();
        state.line = Some(crate::engine::Line::fake());
        state.listed = true;
        state.fresh = Some(fresh.clone());
        state.warmth.ready = Some(Ready { session: "sess-warm".into(), fresh, fence: Some(1), made: true });
        state.warmth.asked = Some(("sess-warm".into(), Instant::now() - ASK_AGAIN - Duration::from_secs(1)));
        state.draft = rune::TextEdit::new("hi");

        state.mind_ready();
        assert!(state.warmth.asked.as_ref().is_some_and(|(s, at)| s == "sess-warm" && at.elapsed() < ASK_AGAIN));
        assert!(state.asked.values().any(|asked| matches!(asked, Asked::Plain)));
    }

    #[test]
    fn take_ready_is_silent_on_background_create_and_redraws_on_pending_flush() {
        let fresh = sample_fresh();
        let mut state = State::default();
        state.line = Some(crate::engine::Line::fake());
        state.warmth.ready = Some(Ready { session: "sess-bg".into(), fresh: fresh.clone(), fence: None, made: false });

        assert!(!state.take_ready("sess-bg".into(), "wt-1", Ok(json!({ "ok": true, "fence": 3 }))));
        assert!(state.keep_at.is_some());

        let said = crate::attached::Message::from("go".to_string());
        state.warmth.pending = Some(Sending::of("sess-go", said, Some(fresh)));
        assert!(state.take_ready("sess-go".into(), "wt-1", Ok(json!({ "ok": true, "fence": 4 }))));
    }

    #[test]
    fn deferred_ready_skips_create_until_deadline_then_precreates() {
        assert!(READY_DELAY <= Duration::from_millis(250));
        let fresh = sample_fresh();
        let mut state = State::default();
        state.line = Some(crate::engine::Line::fake());
        state.listed = true;
        state.fresh = Some(fresh);
        state.defer_ready();

        state.mind_ready();
        assert!(state.warmth.ready.is_none());
        assert!(state.asked.is_empty());

        state.warmth.ready_at = Some(Instant::now() - Duration::from_millis(1));
        state.mind_ready();
        assert!(state.warmth.ready.is_some());
        assert!(state.warmth.ready_at.is_none());
    }
}

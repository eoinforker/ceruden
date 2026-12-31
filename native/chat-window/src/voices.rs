//! Which agent and model answers next. A chat can change agents and keeps everything said so far.

use crate::agents;
use crate::art;
use crate::look::Look;
use crate::menu::{Menu, item};
use crate::models::{self, Model};
use crate::state::{Asked, State};
use crate::view::NAME;
use rune::edit::TextEdit;
use rune::{El, Tx, col, icon, row, text, text_input};
use serde_json::{Value, json};

/// The models one agent offers; empty while it is asked, or when it has none to name.
#[derive(Default)]
pub struct Voices {
    pub looking: bool,
    pub all: Vec<Model>,
    /// Why it cannot answer here.
    pub shut: Option<&'static str>,
}

/// Another agent picked for the open chat's next message; no model leaves the agent its own.
#[derive(Clone, PartialEq)]
pub struct Pick {
    pub agent: String,
    pub model: Option<String>,
    pub effort: Option<String>,
}

/// A list longer than this can be searched, and shows this much of itself.
const MANY: usize = 12;
const SHOWN: usize = 60;

/// "OpenCode/Big Pickle" under OpenCode is only "Big Pickle".
pub fn short<'a>(agent: &str, name: &'a str) -> &'a str {
    let own = name.split_once('/').filter(|(from, _)| from.eq_ignore_ascii_case(agent));
    own.map_or(name, |(_, rest)| rest)
}

impl Pick {
    pub fn target(&self) -> Value {
        let mut target = json!({ "agent": self.agent });
        if let Some(options) = models::options(self.model.as_ref(), self.effort.as_ref()) {
            target["options"] = options
        }
        target
    }
}

impl State {
    /// The agent the open chat runs, or the one a new chat starts with.
    fn answering(&self) -> Option<&str> {
        let open =
            || self.chat.as_ref().and_then(|chat| self.thread(&chat.session)).map(|thread| thread.agent.as_str());
        self.fresh.as_ref().map(|fresh| fresh.agent.as_str()).or_else(open)
    }

    /// The answering agent first. A bot's chats stay with the bot's own agent.
    fn could_answer(&self) -> Vec<String> {
        let Some(now) = self.answering() else { return Vec::new() };
        let mut all = vec![now.to_string()];
        if self.bot_here().is_none() {
            let here = self.agents.iter().flatten().filter(|agent| agents::known(agent) && *agent != now);
            all.extend(here.cloned());
            // Before this computer has said what it has, a new chat offers the two most have.
            if self.fresh.is_some() && self.agents.as_ref().is_none_or(Vec::is_empty) {
                all.extend(["claude", "codex"].into_iter().filter(|agent| *agent != now).map(String::from))
            }
        }
        all
    }

    pub fn has_voices(&self) -> bool {
        self.fresh.is_some() || self.models.all.len() > 1 || self.could_answer().len() > 1
    }

    pub fn open_voices(&mut self) {
        self.menu = Some(Menu::Models);
        let now = self.next_voice().map(|pick| pick.agent).unwrap_or_default();
        self.unfold(&now)
    }

    fn looking_up(&self, agent: &str) -> bool {
        self.voices.get(agent).is_some_and(|known| known.looking)
            && self.asked.values().any(|asked| matches!(asked, Asked::Voices(who) if who == agent))
    }

    /// Only the agent looked at is asked for its models: asking starts it.
    fn unfold(&mut self, agent: &str) {
        self.sought = TextEdit::default();
        self.unfolded = agent.into();
        let known = self.looking_up(agent) || self.voices.get(agent).is_some_and(|known| !known.all.is_empty());
        if known || agent.is_empty() || self.line.is_none() {
            return;
        }
        self.voices.insert(agent.into(), Voices { looking: true, ..Voices::default() });
        let mut about = json!({ "agent": agent, "waitForListing": true });
        if let Some(place) = self.here() {
            about["worktree"] = json!(format!("id:{place}"))
        }
        self.ask("agentSession.modelCatalog", about, Asked::Voices(agent.into()));
    }

    pub fn take_voices(&mut self, agent: String, answer: Result<Value, String>) {
        let (all, shut) = match answer {
            Ok(found) => {
                let shut = match found["unavailable"]["reason"].as_str() {
                    Some("notSignedIn") => Some("Not signed in"),
                    Some(_) => Some("Not ready on this computer"),
                    None => None,
                };
                (models::read(&found["models"]), shut)
            }
            Err(_) => (Vec::new(), Some("Could not load models")),
        };
        self.voices.insert(agent, Voices { looking: false, all, shut });
    }

    fn pick_voice(&mut self, pick: Pick) {
        if let Some(fresh) = &mut self.fresh {
            fresh.agent = pick.agent;
            fresh.model = pick.model;
            fresh.effort = None;
            return;
        }
        if self.answering() != Some(pick.agent.as_str()) {
            self.next = Some(pick);
            return;
        }
        self.next = None;
        if let Some(model) = pick.model.filter(|model| *model != self.models.current) {
            self.pick_model(&model)
        }
    }

    /// The agent and model shown as answering next.
    pub fn next_voice(&self) -> Option<Pick> {
        if let Some(fresh) = &self.fresh {
            return Some(Pick { agent: fresh.agent.clone(), model: fresh.model.clone(), effort: fresh.effort.clone() });
        }
        if self.next.is_some() {
            return self.next.clone();
        }
        let chat = self.chat.as_ref()?;
        let known = chat.session == self.models.session && !self.models.current.is_empty();
        Some(Pick { agent: self.answering()?.into(), model: known.then(|| self.models.current.clone()), effort: None })
    }

    /// The chat's next messages go to the agent this one named.
    pub fn moved_on(&mut self, session: &str, target: &Value) {
        let Some(agent) = target["agent"].as_str() else { return };
        if let Some(thread) = self.threads.iter_mut().find(|thread| thread.session == session) {
            thread.agent = agent.into()
        }
        if self.chat.as_ref().is_some_and(|chat| chat.session == session) {
            self.next = None;
            self.models.session = session.into();
            self.models.current = target["options"]["model"].as_str().unwrap_or_default().into();
            self.models.effort = target["options"]["effort"].as_str().map(String::from);
            self.models.all = self.voices.get(agent).map(|known| known.all.clone()).unwrap_or_default();
            self.ask("agentSession.options", json!({ "sessionId": session }), Asked::Models(session.into()));
        }
    }
}

pub fn list(s: &State, mut list: El, l: &Look) -> El {
    let (now, answering) = (s.next_voice(), s.voice_words());
    let agents = s.could_answer();
    let several = agents.len() > 1;
    let mut at = 0;
    if several {
        list = list.child(heads(&agents, &s.unfolded, l))
    }
    for agent in &agents {
        let open = !several || s.unfolded == *agent;
        if !open {
            continue;
        }
        if several {
            list = list.child(note(agent, &agents::name(agent), l))
        }
        let own = s.fresh.is_none() && s.answering() == Some(agent.as_str());
        let known = s.voices.get(agent);
        // The agent's own list has the full names; the open chat's is there sooner.
        let models = known.map(|known| &known.all).filter(|all| !all.is_empty());
        let models = models.or(own.then_some(&s.models.all));
        if let Some(why) = known.and_then(|known| known.shut) {
            list = list.child(note(agent, why, l));
            continue;
        }
        if models.is_none_or(Vec::is_empty) && s.looking_up(agent) {
            list = list.child(note(agent, "Finding its models…", l));
            continue;
        }
        let usual = s.fresh.as_ref().and_then(|fresh| s.usually(agent, &fresh.place));
        let usual = usual.map_or_else(|| "Its usual model".into(), |(name, _)| name.clone());
        let mut offered: Vec<(Option<&str>, &str)> =
            models.into_iter().flatten().map(|one| (Some(one.id.as_str()), one.name.as_str())).collect();
        if s.fresh.is_some() || offered.is_empty() {
            offered.retain(|(_, name)| short(agent, name) != usual);
            offered.insert(0, (None, &usual))
        }
        if offered.len() > MANY {
            list = list.child(search(s, l));
            let sought = s.sought.text.trim().to_lowercase();
            offered.retain(|(id, name)| {
                name.to_lowercase().contains(&sought) || id.is_some_and(|id| id.to_lowercase().contains(&sought))
            });
            if offered.is_empty() {
                list = list.child(note(agent, "No model by that name.", l))
            }
            offered.truncate(SHOWN)
        }
        for (model, name) in offered {
            let pick = Pick { agent: agent.clone(), model: model.map(String::from), effort: None };
            let on = answering.as_ref().is_some_and(|(by, now, _)| by == agent && now == short(agent, name))
                || now.as_ref().is_some_and(|now| now.agent == pick.agent && now.model == pick.model);
            list = list.child(item(at, short(agent, name), on, l).on_press(move |s: &mut State, tx: &mut Tx| {
                s.menu = None;
                s.pick_voice(pick.clone());
                tx.focus("draft", false)
            }));
            at += 1;
        }
        if now.as_ref().is_some_and(|now| now.agent == *agent) {
            list = models::efforts(s, list, l)
        }
    }
    list
}

/// Every agent that could answer, as its logo; the one whose models are listed below is marked.
fn heads(all: &[String], shown: &str, l: &Look) -> El {
    let mut line = row().role("radiogroup").label("Agent").focus_group().w_full().flex_wrap().gap(3.0).padding(3.0);
    for agent in all {
        let (on, pick) = (agent == shown, agent.clone());
        let one = row()
            .key(format!("agent-{agent}"))
            .role("radio")
            .checked(on)
            .label(agents::name(agent))
            .help(agents::name(agent))
            .focusable(true)
            .size(32.0, 30.0)
            .center()
            .radius(8.0)
            .focus_ring(2.0, -1.0, l.ring)
            .on_press(move |s: &mut State, tx: &mut Tx| {
                s.unfold(&pick);
                tx.focus("find-model", false)
            })
            .child(agents::logo(agent, 15.0, l));
        line = line.child(if on { one.fill(l.soft).border(1.0, l.edge) } else { one.hover_fill(l.hover) })
    }
    line
}

fn search(s: &State, l: &Look) -> El {
    row()
        .key("find-model-row")
        .w_full()
        .h(30.0)
        .px(9.0)
        .gap(8.0)
        .center_y()
        .radius(8.0)
        .fill(l.soft)
        .child(icon(&art::SEARCH, 13.0).color(l.quiet))
        .child(
            text_input(&s.sought, NAME)
                .key("find-model")
                .label("Find a model")
                .placeholder("Find a model", l.quiet)
                .color(l.text)
                .caret(l.text, l.ring)
                .grow(1.0)
                .on_edit(|s: &mut State| &mut s.sought),
        )
}

fn note(agent: &str, words: &str, l: &Look) -> El {
    col()
        .key(format!("note-{words}-{agent}"))
        .h(30.0)
        .px(9.0)
        .justify_center()
        .child(text(words.to_string()).font(NAME).color(l.quiet))
}

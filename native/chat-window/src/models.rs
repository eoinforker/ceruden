//! The model that answers, by its full name, and how much effort it puts in.

use crate::agents;
use crate::composer::capital;
use crate::look::Look;
use crate::state::State;
use crate::view::NAME;
use rune::{El, Tx, col, row, text};
use serde_json::{Map, Value, json};
use std::collections::HashMap;

#[derive(Clone, Default)]
pub struct Model {
    pub id: String,
    pub aliases: Vec<String>,
    pub name: String,
    /// The efforts it takes, by id and name.
    pub levels: Vec<(String, String)>,
    /// The effort it uses until one is picked.
    pub level: Option<String>,
}

/// What the open chat, or the one made ahead of a first message, runs.
#[derive(Default)]
pub struct Models {
    pub session: String,
    pub current: String,
    pub effort: Option<String>,
    pub all: Vec<Model>,
}

/// What an agent last chose by itself here, by agent and by agent and folder: its name and effort.
pub type Usual = HashMap<String, (String, Option<String>)>;

fn words(from: &Value) -> Option<String> {
    from.as_str().filter(|words| !words.is_empty()).map(String::from)
}

fn read_levels(from: &Value) -> Vec<(String, String)> {
    ["efforts", "chatEfforts"]
        .iter()
        .find_map(|kind| from[*kind].as_array().filter(|all| !all.is_empty()))
        .into_iter()
        .flatten()
        .filter_map(|level| Some((words(&level["value"])?, words(&level["label"])?)))
        .collect()
}

fn default_level(from: &Value) -> Option<String> {
    words(&from["declaredDefaultEffort"]).or_else(|| words(&from["defaultEffort"]))
}

pub fn read(found: &Value) -> Vec<Model> {
    let listed: Vec<&Value> = found.as_array().into_iter().flatten().collect();
    let name = |one: &Value| words(&one["label"]).unwrap_or_default();
    let read = |one: &&Value| {
        // "Opus" is whichever Opus is newest, so it goes by that one's name.
        let resolved = words(&one["resolvedModel"]);
        let real = resolved.as_deref().and_then(|id| listed.iter().find(|other| other["id"] == id).copied());
        let id = words(&one["id"]).unwrap_or_default();
        let mut aliases = Vec::new();
        if let Some(target) = resolved.filter(|target| *target != id) {
            aliases.push(target);
        }
        let mut levels = read_levels(one);
        if levels.is_empty()
            && let Some(real) = real
        {
            levels = read_levels(real);
        }
        let level = default_level(one).or_else(|| real.and_then(default_level));
        Model { id, aliases, name: name(real.unwrap_or(one)), levels, level }
    };
    let mut all: Vec<Model> = Vec::new();
    for model in listed.iter().map(read) {
        if let Some(existing) = all.iter_mut().find(|one| one.name == model.name) {
            if !model.id.is_empty() && model.id != existing.id && !existing.aliases.contains(&model.id) {
                existing.aliases.push(model.id);
            }
            for alias in model.aliases {
                if alias != existing.id && !existing.aliases.contains(&alias) {
                    existing.aliases.push(alias);
                }
            }
            if existing.levels.is_empty() && !model.levels.is_empty() {
                existing.levels = model.levels;
            }
            if existing.level.is_none() {
                existing.level = model.level;
            }
        } else {
            all.push(model)
        }
    }
    all
}

impl Models {
    pub fn read(session: String, found: &Value) -> Models {
        let now = &found["current"];
        let current = words(&now["model"]).unwrap_or_default();
        Models { session, current, effort: words(&now["effort"]), all: read(&found["models"]) }
    }
}

/// What a chat is asked to run; nothing leaves the agent its own.
pub fn options(model: Option<&String>, effort: Option<&String>) -> Option<Value> {
    let picked = [("model", model), ("effort", effort)];
    let picked: Map<String, Value> =
        picked.into_iter().filter_map(|(key, value)| Some((key.to_string(), json!(value?)))).collect();
    (!picked.is_empty()).then_some(Value::Object(picked))
}

impl State {
    fn model(&self, agent: &str, id: &str) -> Option<&Model> {
        self.listed(agent).find(|model| model.id == id || model.aliases.iter().any(|alias| alias == id))
    }

    fn usual_model(&self, agent: &str) -> Option<&Model> {
        let (name, _) = self.fresh.as_ref().and_then(|fresh| self.usually(agent, &fresh.place))?;
        self.listed(agent).find(|model| model.name == *name || crate::voices::short(agent, &model.name) == name)
    }

    fn listed(&self, agent: &str) -> impl Iterator<Item = &Model> {
        self.models.all.iter().chain(self.voices.get(agent).into_iter().flat_map(|known| &known.all))
    }

    /// A dated name is listed without its efforts, which are those of the one it is also known as.
    fn levels_of<'a>(&'a self, agent: &str, model: &'a Model) -> &'a [(String, String)] {
        let same = |one: &&Model| one.name == model.name || model.name.starts_with(&format!("{} ", one.name));
        let known = std::iter::once(model).chain(self.listed(agent).filter(same));
        known.map(|one| one.levels.as_slice()).find(|levels| !levels.is_empty()).unwrap_or_default()
    }

    /// Whether this is the open chat, or the one made ahead of the first message being written.
    pub fn showing(&self, session: &str) -> bool {
        let here = match &self.fresh {
            Some(fresh) => self.ready_for(fresh),
            None => self.chat.as_ref().map(|chat| chat.session.as_str()),
        };
        here == Some(session)
    }

    fn models_here(&self) -> bool {
        self.showing(&self.models.session) && !self.models.current.is_empty() && self.next.is_none()
    }

    /// What this agent last ran in this folder, or else anywhere, with nothing picked.
    pub fn usually(&self, agent: &str, place: &str) -> Option<&(String, Option<String>)> {
        self.usual.get(&format!("{agent} {place}")).or_else(|| self.usual.get(agent))
    }

    /// The agent answering next, its model's full name, and the effort by name.
    pub fn voice_words(&self) -> Option<(String, String, Option<String>)> {
        let pick = self.next_voice()?;
        let running = self.models_here();
        let Some(id) = pick.model.as_ref().or(running.then_some(&self.models.current)) else {
            let usual = self.fresh.as_ref().and_then(|fresh| self.usually(&fresh.agent, &fresh.place));
            let (name, effort) = usual.cloned().unwrap_or_else(|| (agents::name(&pick.agent), None));
            let model = self.usual_model(&pick.agent);
            let picked = pick.effort.as_deref().map(|id| {
                let listed =
                    model.and_then(|one| self.levels_of(&pick.agent, one).iter().find(|(level, _)| level == id));
                listed.map_or_else(|| level_name(id), |(_, name)| name.clone())
            });
            return Some((pick.agent, name, picked.or(effort)));
        };
        let model = self.model(&pick.agent, id);
        let name = crate::voices::short(&pick.agent, model.map_or(id, |model| &model.name)).to_string();
        let effort = pick.effort.clone().or_else(|| running.then(|| self.models.effort.clone()).flatten());
        let effort = effort.or_else(|| model?.level.clone());
        let named = effort.map(|id| {
            let listed = model.and_then(|one| self.levels_of(&pick.agent, one).iter().find(|(level, _)| *level == id));
            listed.map_or_else(|| level_name(&id), |(_, name)| name.clone())
        });
        Some((pick.agent, name, named))
    }

    /// The efforts offered for the model answering next, and the one in use.
    pub fn levels(&self) -> (&[(String, String)], Option<String>) {
        let Some(pick) = self.next_voice() else { return (&[], None) };
        let running = self.models_here();
        let id = pick.model.as_ref().or(running.then_some(&self.models.current));
        let model = id.and_then(|id| self.model(&pick.agent, id)).or_else(|| self.usual_model(&pick.agent));
        let Some(model) = model else { return (&[], None) };
        let own = || running.then(|| self.models.effort.clone()).flatten().or_else(|| model.level.clone());
        (self.levels_of(&pick.agent, model), pick.effort.clone().or_else(own))
    }

    pub fn pick_level(&mut self, level: &str) {
        if let Some(fresh) = &mut self.fresh {
            fresh.effort = Some(level.into())
        } else if let Some(next) = &mut self.next {
            next.effort = Some(level.into())
        } else {
            self.models.effort = Some(level.into());
            self.act("agentSession.setOption", "agentSession.setOption", json!({ "key": "effort", "value": level }))
        }
    }

    /// The engine said what a chat runs. One nothing was picked for shows what its agent chooses by itself.
    pub fn take_models(&mut self, session: String, found: &Value) {
        if !self.showing(&session) {
            return;
        }
        self.models = Models::read(session, found);
        let Some(fresh) = self.fresh.clone().filter(|fresh| fresh.model.is_none() && fresh.effort.is_none()) else {
            return;
        };
        if let Some((agent, name, effort)) = self.voice_words().filter(|_| !self.models.current.is_empty()) {
            self.usual.insert(format!("{agent} {}", fresh.place), (name.clone(), effort.clone()));
            self.usual.insert(agent, (name, effort));
            self.keep()
        }
    }
}

fn level_name(id: &str) -> String {
    if id == "xhigh" { "Extra high".into() } else { capital(id) }
}

/// The efforts, under the models.
pub fn efforts(s: &State, list: El, l: &Look) -> El {
    let (levels, now) = s.levels();
    if levels.len() < 2 {
        return list;
    }
    let mut line = row().role("radiogroup").label("Effort").focus_group().w_full().flex_wrap().gap(3.0).padding(3.0);
    for (id, name) in levels {
        let (on, pick) = (now.as_ref() == Some(id), id.clone());
        let one = row()
            .key(format!("effort-{id}"))
            .role("radio")
            .checked(on)
            .label(name.clone())
            .focusable(true)
            .h(28.0)
            .px(9.0)
            .center()
            .radius(8.0)
            .focus_ring(2.0, -1.0, l.ring)
            .on_press(move |s: &mut State, tx: &mut Tx| {
                s.menu = None;
                s.pick_level(&pick);
                tx.focus("draft", false)
            })
            .child(text(name.clone()).font(NAME).color(if on { l.text } else { l.quiet }));
        line = line.child(if on { one.fill(l.soft).border(1.0, l.edge) } else { one.hover_fill(l.hover) })
    }
    let head = col().h(28.0).px(9.0).justify_center().child(text("Effort").font(NAME).color(l.quiet));
    list.child(col().key("efforts").w_full().child(head).child(line))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::Fresh;

    #[test]
    fn deduplicated_alias_keeps_resolved_id_and_single_effort_list() {
        let catalog = json!([
            {
                "id": "opus",
                "label": "Opus",
                "resolvedModel": "claude-opus-4-6",
                "efforts": [{ "value": "medium", "label": "Medium" }, { "value": "high", "label": "High" }],
                "chatEfforts": [{ "value": "medium", "label": "Medium" }, { "value": "high", "label": "High" }],
                "defaultEffort": "high"
            },
            {
                "id": "claude-opus-4-6",
                "label": "Claude Opus 4.6"
            }
        ]);
        let parsed = read(&catalog);
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].name, "Claude Opus 4.6");
        assert_eq!(parsed[0].levels.len(), 2);
        assert!(parsed[0].aliases.contains(&"claude-opus-4-6".to_string()));

        let mut state = State::default();
        state.chat = Some(crate::chat::Chat::new("s1".into()));
        state.threads.push(crate::state::Thread {
            session: "s1".into(),
            place: "p1".into(),
            name: "Chat".into(),
            agent: "claude".into(),
            doing: crate::state::Doing::Idle,
            at: 0.0,
            last: String::new(),
        });
        state.models = Models { session: "s1".into(), current: "claude-opus-4-6".into(), effort: None, all: parsed };
        let (_, name, effort) = state.voice_words().unwrap();
        assert_eq!((name.as_str(), effort.as_deref()), ("Claude Opus 4.6", Some("High")));
        assert_eq!(state.levels().0.len(), 2);

        state.chat = None;
        state.fresh = Some(Fresh { place: "p1".into(), agent: "claude".into(), model: None, effort: None });
        state.usual.insert("claude p1".into(), ("Claude Opus 4.6".into(), Some("High".into())));
        assert_eq!(state.levels().0.len(), 2);
    }
}

//! One open chat: the engine's rows as they stand now, and the pieces the list draws.

use crate::attached::Message;
use crate::prose::{Piece, pieces};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};

/// Rows of the open chat kept for the next start.
const KEPT: usize = 80;

#[derive(Clone, Copy, PartialEq)]
pub enum Tool {
    Running,
    Done,
    Failed,
}

pub enum Block {
    Said(Message),
    /// What an agent shows.
    Pictures(Vec<String>),
    /// Said to the agent, but not by you: by whom or what, in a few words, and all of it.
    Told {
        who: String,
        about: String,
        text: String,
    },
    Prose(Piece),
    Thought(String),
    Tool {
        state: Tool,
        name: String,
        about: String,
        output: String,
    },
    Note {
        text: String,
        error: bool,
    },
    Ask(Ask),
    /// A finished turn's line; its steps fold away behind it.
    Worked {
        seconds: u64,
        steps: bool,
    },
    Changed(Vec<Change>),
    /// Under a finished reply, at this time.
    Done(f64),
}

#[derive(Clone, PartialEq)]
pub struct Change {
    pub path: String,
    pub added: usize,
    pub removed: usize,
}

pub struct Ask {
    pub item: String,
    pub revision: u64,
    pub title: String,
    pub detail: String,
    /// Id and label; an approval's first option is the one that grants it.
    pub options: Vec<(String, String)>,
    /// Set on a question that takes structured answers.
    pub question: Option<String>,
    pub approval: bool,
    pub open: bool,
}

struct Item {
    at: (u64, u64),
    seen: f64,
    turn: Option<String>,
    body: Value,
    text: String,
    utf16_len: u64,
    blocks: Vec<Block>,
}

#[derive(Default)]
pub struct Chat {
    pub session: String,
    pub loaded: bool,
    pub fence: Option<u64>,
    pub working: bool,
    pub older: Option<Value>,
    /// Earlier messages are on their way.
    pub reading: bool,
    pub queued: Vec<Message>,
    pub rows: Vec<Row>,
    /// Changes whenever a row is added, moved or taken away.
    pub version: u64,
    epoch: String,
    /// How far this has been read, so coming back asks only for what is new.
    pub cursor: Option<Value>,
    items: HashMap<String, Item>,
    /// Completed turns whose summary blocks are up to date, mapped to their last reply item id.
    done_turns: HashMap<String, Option<String>>,
    open: HashSet<String>,
    waiting_cached: bool,
}

pub struct Row {
    pub key: String,
    pub item: String,
    block: usize,
}

#[derive(Debug, PartialEq)]
pub enum Took {
    Fine,
    Behind,
}

impl Chat {
    pub fn new(session: String) -> Self {
        Chat { session, ..Chat::default() }
    }

    /// The last of it, without questions: those are only answered once the engine is there.
    pub fn kept(&self) -> Value {
        let mut items: Vec<(&String, &Item)> = self.items.iter().collect();
        items.sort_by_key(|(_, item)| item.at);
        let from = items.len().saturating_sub(KEPT);
        let items: Vec<Value> = items[from..]
            .iter()
            .filter(|(_, item)| !matches!(item.blocks.first(), Some(Block::Ask(_))))
            .map(|(id, item)| {
                json!({ "id": id, "at": [item.at.0, item.at.1], "seen": item.seen, "turn": item.turn,
                    "body": item.body, "text": item.text, "drawn": !item.blocks.is_empty() })
            })
            .collect();
        json!({ "session": self.session, "items": items })
    }

    pub fn recalled(kept: &Value) -> Option<Chat> {
        let mut chat = Chat::new(kept["session"].as_str()?.into());
        for item in kept["items"].as_array()? {
            let (id, body) = (item["id"].as_str()?, item["body"].clone());
            let text = item["text"].as_str().unwrap_or_default().to_string();
            let utf16_len = text.encode_utf16().count() as u64;
            let blocks = if item["drawn"] == true { blocks(id, 0, &body, &text) } else { Vec::new() };
            let at = (item["at"][0].as_u64().unwrap_or(0), item["at"][1].as_u64().unwrap_or(0));
            let (seen, turn) = (item["seen"].as_f64().unwrap_or(0.0), item["turn"].as_str().map(String::from));
            chat.items.insert(id.into(), Item { at, seen, turn, body, text, utf16_len, blocks });
        }
        chat.loaded = true;
        chat.lay_out();
        Some(chat)
    }

    pub fn block(&self, row: &Row) -> Option<&Block> {
        self.items.get(&row.item)?.blocks.get(row.block)
    }

    /// One frame of the live stream. `Behind` means this copy has a gap and must be read again.
    #[cfg_attr(not(test), allow(dead_code))]
    pub fn take(&mut self, event: &Value) -> Took {
        self.take_changed(event).0
    }

    /// One frame of the live stream plus whether any visible chat state changed.
    pub fn take_changed(&mut self, event: &Value) -> (Took, bool) {
        let whole = matches!(event["type"].as_str(), Some("snapshot" | "reset"));
        let part = if whole { &event["page"] } else { &event["batch"] };
        if part.is_null() {
            return (if event["type"] == "end" { Took::Behind } else { Took::Fine }, false);
        }
        let epoch = if whole { &part["epoch"] } else { &part["cursor"]["epoch"] };
        let mut changed = whole;
        let mut visual = whole;
        if whole || epoch.as_str() != Some(&self.epoch) {
            self.items.clear();
            self.done_turns.clear();
            self.epoch = epoch.as_str().unwrap_or_default().into();
            changed = true;
            visual = true;
        }
        if whole {
            self.loaded = true;
            self.older = older(part);
        }
        if let Some(fence) = event["fence"].as_u64() {
            self.fence = Some(fence)
        }
        let cursor = if whole { [&part["liveCursor"], &part["window"]["nextCursor"]] } else { [&part["cursor"]; 2] };
        self.cursor = cursor.into_iter().find(|cursor| cursor.is_object()).cloned();
        for source in [part, event] {
            if let Some(working) = source["working"].as_bool()
                && working != self.working
            {
                self.working = working;
                visual = true;
            }
            if let Some(cards) = source.get("queuedMessages") {
                let next: Vec<Message> =
                    cards.as_array().into_iter().flatten().map(|card| Message::heard(&card["body"])).collect();
                if next != self.queued {
                    self.queued = next;
                    visual = true;
                }
            }
        }
        for gone in part["removedItemIds"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            changed = true;
            visual = true;
            self.done_turns.remove(gone);
            if let Some(old) = self.items.remove(gone)
                && let Some(turn) = old.turn
            {
                self.done_turns.remove(&turn);
            }
        }
        if part["items"].as_array().is_some_and(|items| !items.is_empty()) {
            changed = true;
            visual = true;
        }
        let took = self.put(part);
        if took == Took::Behind {
            self.cursor = None
        }
        if changed {
            self.lay_out();
        }
        (took, visual)
    }

    pub fn take_older(&mut self, page: &Value) {
        if page["epoch"].as_str() != Some(&self.epoch) {
            return;
        }
        for item in page["items"].as_array().into_iter().flatten() {
            if item["itemId"].as_str().is_some_and(|id| !self.items.contains_key(id)) {
                self.put_one(item);
            }
        }
        self.older = older(page);
        self.lay_out();
    }

    fn put(&mut self, part: &Value) -> Took {
        for item in part["items"].as_array().into_iter().flatten() {
            if self.put_one(item) == Took::Behind {
                return Took::Behind;
            }
        }
        Took::Fine
    }

    fn put_one(&mut self, item: &Value) -> Took {
        let Some(id) = item["itemId"].as_str() else { return Took::Fine };
        let body = item["body"].clone();
        let (text, utf16_len) = if let Some(more) = item.get("textAppend") {
            let from = more["from"].as_u64();
            let Some(held) = self.items.get_mut(id).filter(|held| Some(held.utf16_len) == from) else {
                return Took::Behind;
            };
            let added = more["text"].as_str().unwrap_or_default();
            let mut text = std::mem::take(&mut held.text);
            text.push_str(added);
            let utf16_len = held.utf16_len + added.encode_utf16().count() as u64;
            (text, utf16_len)
        } else {
            let text = growing(&body).unwrap_or_default().to_string();
            let utf16_len = text.encode_utf16().count() as u64;
            (text, utf16_len)
        };
        let at = (item["sequence"].as_u64().unwrap_or(0), item["sequenceIndex"].as_u64().unwrap_or(0));
        let helper = item.get("agentId").is_some_and(|agent| !agent.is_null());
        let blocks = if helper { Vec::new() } else { blocks(id, item["revision"].as_u64().unwrap_or(0), &body, &text) };
        let turn = item["turnScope"]["turnItemId"].as_str().map(String::from);
        let seen = item["observedAt"].as_f64().unwrap_or(0.0);
        if body["kind"] == "turn" {
            self.done_turns.remove(id);
        }
        if let Some(turn) = &turn {
            self.done_turns.remove(turn);
        }
        if let Some(prev) = self.items.insert(id.into(), Item { at, seen, turn, body, text, utf16_len, blocks })
            && let Some(prev_turn) = prev.turn
        {
            self.done_turns.remove(&prev_turn);
        }
        Took::Fine
    }

    pub fn is_open(&self, turn: &str) -> bool {
        self.open.contains(turn)
    }

    pub fn toggle(&mut self, turn: &str) {
        if !self.open.remove(turn) {
            self.open.insert(turn.into());
        }
        self.lay_out()
    }

    /// The words of a finished turn's reply.
    pub fn reply(&self, turn: &str) -> String {
        self.last_of(turn).and_then(|id| self.items.get(id)).map(|item| item.text.clone()).unwrap_or_default()
    }

    pub fn last_reply(&self) -> Option<&str> {
        let replies = self.items.iter().filter(|(_, item)| item.is_reply());
        replies.max_by_key(|(_, item)| item.at).map(|(id, _)| id.as_str())
    }

    fn last_of(&self, turn: &str) -> Option<&str> {
        let mine = self.items.iter().filter(|(_, item)| item.turn.as_deref() == Some(turn) && item.is_reply());
        mine.max_by_key(|(_, item)| item.at).map(|(id, _)| id.as_str())
    }

    fn lay_out(&mut self) {
        let stale: Vec<String> = self
            .items
            .iter()
            .filter(|(id, item)| {
                item.body["kind"] == "turn" && item.body["state"] == "completed" && !self.done_turns.contains_key(*id)
            })
            .map(|(id, _)| id.clone())
            .collect();
        if !stale.is_empty() {
            let mut grouped: HashMap<&str, Vec<(&String, &Item)>> = HashMap::new();
            for (id, item) in &self.items {
                if let Some(turn) = item.turn.as_deref() {
                    grouped.entry(turn).or_default().push((id, item));
                }
            }
            let mut updates: Vec<(String, Vec<Block>, Option<String>)> = Vec::with_capacity(stale.len());
            for turn in stale {
                let mine = grouped.get(turn.as_str()).map_or(&[][..], Vec::as_slice);
                let last = mine.iter().filter(|(_, item)| item.is_reply()).max_by_key(|(_, item)| item.at);
                let last = last.map(|(id, item)| ((*id).clone(), item.seen));
                let steps =
                    mine.iter().any(|(id, item)| item.is_step() && last.as_ref().is_none_or(|(last, _)| last != *id));
                let seconds = (self.items[&turn].body["durationMs"].as_f64().unwrap_or(0.0) / 1000.0).round() as u64;
                let mut blocks = vec![Block::Worked { seconds, steps }, Block::Changed(changes(mine))];
                blocks.extend(last.as_ref().map(|(_, seen)| Block::Done(*seen)));
                updates.push((turn, blocks, last.map(|(id, _)| id)));
            }
            for (turn, blocks, last) in updates {
                if let Some(item) = self.items.get_mut(&turn) {
                    item.blocks = blocks;
                }
                self.done_turns.insert(turn, last);
            }
        }
        let mut order: Vec<(&String, &Item)> = self.items.iter().filter(|(_, item)| !item.blocks.is_empty()).collect();
        order.sort_by(|a, b| (a.1.at, a.0).cmp(&(b.1.at, b.0)));
        let mut begun = HashSet::new();
        let mut places: Vec<(&String, usize)> = Vec::new();
        for (id, item) in order {
            let turn = if self.done_turns.contains_key(id) { Some(id) } else { item.turn.as_ref() };
            let Some((turn, last)) = turn.and_then(|turn| self.done_turns.get_key_value(turn)) else {
                places.extend((0..item.blocks.len()).map(|block| (id, block)));
                continue;
            };
            if begun.insert(turn) {
                let shown = &self.items[turn].blocks[0];
                if matches!(shown, Block::Worked { seconds, steps } if *steps || *seconds > 0) {
                    places.push((turn, 0))
                }
            }
            if id == turn || (item.is_step() && last.as_ref() != Some(id) && !self.open.contains(turn)) {
                continue;
            }
            places.extend((0..item.blocks.len()).map(|block| (id, block)));
            if last.as_ref() == Some(id) {
                if matches!(&self.items[turn].blocks[1], Block::Changed(files) if !files.is_empty()) {
                    places.push((turn, 1))
                }
                places.push((turn, 2))
            }
        }
        if !places.iter().copied().eq(self.rows.iter().map(|row| (&row.item, row.block))) {
            self.rows = places
                .into_iter()
                .map(|(id, block)| Row { key: format!("{id}/{block}"), item: id.clone(), block })
                .collect();
            self.version += 1;
        }
        self.waiting_cached = self
            .items
            .values()
            .any(|item| item.body["kind"] == "message" && item.body["role"] == "user" && item.at.0 > 0)
            && !self.rows.iter().any(|row| matches!(self.block(row), Some(Block::Ask(ask)) if ask.open));
    }

    /// What the running turn is doing, for the line under the last reply.
    pub fn waiting(&self) -> bool {
        self.waiting_cached
    }
}

impl Item {
    fn is_reply(&self) -> bool {
        self.body["kind"] == "message" && matches!(self.blocks.first(), Some(Block::Prose(_)))
    }

    /// What a finished turn folds away.
    fn is_step(&self) -> bool {
        matches!(self.blocks.first(), Some(Block::Prose(_) | Block::Thought(_) | Block::Tool { .. }))
    }
}

/// What a turn did to each file, in the order it first touched them.
fn changes(items: &[(&String, &Item)]) -> Vec<Change> {
    let mut items: Vec<&Item> = items.iter().map(|(_, item)| *item).collect();
    items.sort_by_key(|item| item.at);
    let mut files: Vec<Change> = Vec::new();
    for item in items {
        let (path, added, removed) = match item.body["kind"].as_str() {
            Some("diff") => {
                let patch = item.body["patch"]["head"].as_str().unwrap_or_default();
                let count = |sign: char, head: &str| {
                    patch.lines().filter(|line| line.starts_with(sign) && !line.starts_with(head)).count()
                };
                (item.body["path"].as_str(), count('+', "+++"), count('-', "---"))
            }
            Some("tool-call") if item.body["state"] == "completed" => {
                let input = &item.body["input"];
                let words = |name: &str| input[name].as_str().unwrap_or_default();
                let (added, removed) = match item.body["name"].as_str() {
                    Some("Edit") => edited(words("old_string"), words("new_string")),
                    Some("MultiEdit") => input["edits"].as_array().into_iter().flatten().fold((0, 0), |sum, one| {
                        let part = |name: &str| one[name].as_str().unwrap_or_default();
                        let (added, removed) = edited(part("old_string"), part("new_string"));
                        (sum.0 + added, sum.1 + removed)
                    }),
                    Some("Write") => (words("content").lines().count(), 0),
                    _ => continue,
                };
                (input["file_path"].as_str(), added, removed)
            }
            _ => continue,
        };
        let Some(path) = path else { continue };
        match files.iter_mut().find(|file| file.path == path) {
            Some(file) => {
                file.added += added;
                file.removed += removed
            }
            None => files.push(Change { path: path.into(), added, removed }),
        }
    }
    files
}

/// Lines added and removed, leaving out those both begin and end with.
fn edited(old: &str, new: &str) -> (usize, usize) {
    let (old, new): (Vec<&str>, Vec<&str>) = (old.lines().collect(), new.lines().collect());
    let head = old.iter().zip(&new).take_while(|(a, b)| a == b).count();
    let tail = old[head..].iter().rev().zip(new[head..].iter().rev()).take_while(|(a, b)| a == b).count();
    (new.len() - head - tail, old.len() - head - tail)
}

fn older(page: &Value) -> Option<Value> {
    (page["hasOlder"] == true).then(|| page["window"]["oldest"].clone()).filter(|cursor| !cursor.is_null())
}

/// The one text of a row the engine may send in parts.
fn growing(body: &Value) -> Option<&str> {
    match body["kind"].as_str()? {
        "message" => body["blocks"].as_array().filter(|blocks| blocks.len() == 1)?[0]["text"].as_str(),
        "tool-call" => body["output"]["head"].as_str(),
        _ => None,
    }
}

fn said(body: &Value) -> String {
    let words = body["blocks"].as_array().into_iter().flatten().filter_map(|block| match block["type"].as_str()? {
        "text" => block["text"].as_str(),
        "image" => Some("[picture]"),
        "image-ref" if block["path"].is_null() => Some("[picture]"),
        _ => None,
    });
    words.collect::<Vec<_>>().join("\n")
}

fn blocks(id: &str, revision: u64, body: &Value, text: &str) -> Vec<Block> {
    let words = |name: &str| body[name].as_str().unwrap_or_default().to_string();
    match body["kind"].as_str().unwrap_or_default() {
        "message" => {
            let text = if text.is_empty() { said(body) } else { text.to_string() };
            let pictures = Message::heard(body).pictures;
            if text.trim().is_empty() && pictures.is_empty() {
                return Vec::new();
            }
            match body["role"].as_str() {
                Some("user") => asked(body, text),
                Some("reasoning") => vec![Block::Thought(text)],
                Some("system") => vec![Block::Note { text, error: false }],
                _ => {
                    let shown = (!pictures.is_empty()).then_some(Block::Pictures(pictures));
                    pieces(&text).into_iter().map(Block::Prose).chain(shown).collect()
                }
            }
        }
        "tool-call" => {
            let state = match body["state"].as_str() {
                Some("running") => Tool::Running,
                Some("failed") => Tool::Failed,
                _ => Tool::Done,
            };
            vec![Block::Tool { state, name: words("name"), about: about(&body["input"]), output: text.to_string() }]
        }
        "diff" => vec![Block::Tool {
            state: Tool::Done,
            name: "Edited".into(),
            about: words("path"),
            output: body["patch"]["head"].as_str().unwrap_or_default().into(),
        }],
        "status" => {
            let error = body["tone"] == "error" || !body["failure"].is_null();
            let moved = &body["harnessSwitch"];
            let text = match (moved["fromAgent"].as_str(), moved["toAgent"].as_str()) {
                (Some(from), Some(to)) => {
                    format!("Switched from {} to {}", crate::agents::name(from), crate::agents::name(to))
                }
                _ => words("text"),
            };
            if text.is_empty() || !body["providerFrame"].is_null() && !error {
                return Vec::new();
            }
            vec![Block::Note { text, error }]
        }
        // The tool's own row says how an answered approval went.
        "approval" if body["resolution"]["state"] != "pending" => Vec::new(),
        "approval" => vec![Block::Ask(ask(id, revision, body, true))],
        "question" => vec![Block::Ask(ask(id, revision, body, false))],
        _ => Vec::new(),
    }
}

/// A message to the agent, told apart by who sent it.
fn asked(body: &Value, text: String) -> Vec<Block> {
    let heard = Message { text: text.clone(), ..Message::heard(body) };
    let note = |text: String| Block::Note { text, error: false };
    let first = text.lines().next().unwrap_or_default().to_string();
    match body["origin"].as_str() {
        // Ceruden's own nudges; what the bot then says stands by itself.
        Some("bot-created" | "card-answer") => Vec::new(),
        Some("restart-continuation") => vec![note("Carried on after a restart".into())],
        Some("took-over") if body["tookOver"]["workspace"].is_string() => {
            let over = &body["tookOver"];
            let goal = over["goal"].as_str().map(|goal| Block::Said(goal.to_string().into()));
            let words = format!("Took over {}", over["workspace"].as_str().unwrap_or_default());
            std::iter::once(note(words)).chain(goal).collect()
        }
        Some("automation-run") if body["automationRun"]["automation"]["name"].is_string() => {
            let who = body["automationRun"]["automation"]["name"].as_str().unwrap_or_default().into();
            vec![Block::Told { who, about: "ran by itself".into(), text }]
        }
        Some("connector") if body["asker"]["name"].is_string() => {
            let (who, place) = (&body["asker"]["name"], body["asker"]["source"].as_str().unwrap_or_default());
            let place = if place == "github" { "GitHub".into() } else { crate::composer::capital(place) };
            let words = format!("{} in {place}", who.as_str().unwrap_or_default());
            vec![note(words), Block::Said(heard)]
        }
        _ if body["from"]["kind"] == "agent" => {
            let who = body["from"]["senders"][0]["name"].as_str().unwrap_or("Another agent").into();
            vec![Block::Told { who, about: first, text }]
        }
        _ => vec![Block::Said(heard)],
    }
}

/// The part of a tool's input that says what it is doing.
fn about(input: &Value) -> String {
    let named = ["description", "command", "file_path", "path", "pattern", "query", "url", "prompt"];
    let first = named.iter().find_map(|name| input[*name].as_str()).or(input.as_str()).unwrap_or_default();
    first.lines().next().unwrap_or_default().to_string()
}

fn ask(id: &str, revision: u64, body: &Value, approval: bool) -> Ask {
    let many = body["questions"].as_array();
    let single = many.filter(|all| all.len() == 1).map(|all| &all[0]).filter(|one| one["multiSelect"] != true);
    let source = single.unwrap_or(body);
    let options = |from: &Value| {
        from["options"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|option| Some((option["id"].as_str()?.into(), option["label"].as_str()?.into())))
            .collect()
    };
    let input: Option<Value> = body["detail"].as_str().and_then(|detail| serde_json::from_str(detail).ok());
    let extracted = input.as_ref().map(about).filter(|words| !words.is_empty());
    let detail = input
        .as_ref()
        .and_then(|input| input["command"].as_str().or(input["file_path"].as_str()))
        .or(extracted.as_deref())
        .or(body["detail"].as_str())
        .unwrap_or_default();
    Ask {
        item: id.into(),
        revision,
        title: body[if approval { "title" } else { "question" }]
            .as_str()
            .or(source["question"].as_str())
            .unwrap_or_default()
            .into(),
        detail: detail.into(),
        // Several questions, or one with several answers, are answered in Ceruden.
        options: if many.is_some() && single.is_none() { Vec::new() } else { options(source) },
        question: single.and_then(|one| one["id"].as_str()).map(String::from),
        approval,
        open: body["resolution"]["state"] == "pending",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn reply(text: &str) -> Value {
        json!({ "itemId": "a", "revision": 1, "sequence": 2, "body": { "kind": "message", "role": "assistant", "blocks": [{ "type": "text", "text": text }] } })
    }
    fn more(from: u64, text: &str) -> Value {
        let mut item = reply("");
        item["textAppend"] = json!({ "from": from, "text": text });
        json!({ "type": "batch", "batch": { "cursor": { "epoch": "e" }, "items": [item], "removedItemIds": [] } })
    }
    fn open() -> Chat {
        let mut chat = Chat::new("s".into());
        chat.take(&json!({ "type": "snapshot", "fence": 1, "page": { "epoch": "e", "items": [reply("Hi 😀")] } }));
        chat
    }

    // Words from Ceruden or another agent must never read as yours.
    #[test]
    fn tells_your_messages_from_the_rest() {
        let from = |more: Value| {
            let mut body =
                json!({ "kind": "message", "role": "user", "blocks": [{ "type": "text", "text": "Tidy up\nnow" }] });
            body.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
            let all = blocks("a", 1, &body, "");
            all.iter()
                .map(|block| match block {
                    Block::Said(said) => format!("you: {}", said.text),
                    Block::Told { who, .. } => format!("told: {who}"),
                    Block::Note { text, .. } => format!("note: {text}"),
                    _ => "?".into(),
                })
                .collect::<Vec<_>>()
                .join(" + ")
        };
        assert_eq!(from(json!({})), "you: Tidy up\nnow");
        assert_eq!(from(json!({ "origin": "bot-created" })), "");
        assert_eq!(
            from(json!({ "origin": "automation-run", "automationRun": { "automation": { "name": "Round-up" } } })),
            "told: Round-up"
        );
        assert_eq!(from(json!({ "from": { "kind": "agent", "senders": [{ "name": null }] } })), "told: Another agent");
        assert_eq!(
            from(json!({ "origin": "took-over", "tookOver": { "workspace": "shop", "goal": "Fix it" } })),
            "note: Took over shop + you: Fix it"
        );
        assert_eq!(
            from(json!({ "origin": "connector", "asker": { "name": "Ada", "source": "slack" } })),
            "note: Ada in Slack + you: Tidy up\nnow"
        );
    }

    // The copy shown before the engine starts holds the words that streamed in, and nothing that asks to be answered.
    #[test]
    fn recalls_a_chat_until_the_engine_has_it() {
        let mut chat = open();
        assert_eq!(chat.take(&more(5, " there")), Took::Fine);
        let ask = json!({ "itemId": "q", "revision": 3, "sequence": 9,
            "body": { "kind": "approval", "title": "Run it?", "resolution": { "state": "pending" } } });
        chat.take(&json!({ "type": "batch", "batch": { "cursor": { "epoch": "e" }, "items": [ask] } }));
        assert_eq!(chat.rows.len(), 2);
        let kept: Value = serde_json::from_str(&chat.kept().to_string()).unwrap();
        let mut chat = Chat::recalled(&kept).unwrap();
        assert_eq!((chat.session.as_str(), chat.loaded, chat.rows.len()), ("s", true, 1));
        assert_eq!(chat.items["a"].text, "Hi 😀 there");
        let page = json!({ "epoch": "f", "items": [reply("New")] });
        chat.take(&json!({ "type": "snapshot", "fence": 1, "page": page }));
        assert_eq!((chat.items.len(), chat.items["a"].text.as_str()), (1, "New"));
        assert!(Chat::recalled(&Value::Null).is_none());
    }

    // A finished turn hides its steps, never its answer or a question still open.
    #[test]
    fn folds_a_finished_turn_down_to_its_answer() {
        let scope = json!({ "kind": "turn", "turnItemId": "t" });
        let row = |id: &str, at: u64, body: Value| json!({ "itemId": id, "revision": 1, "sequence": at, "observedAt": 5, "turnScope": scope, "body": body });
        let say = |text: &str| json!({ "kind": "message", "role": "assistant", "blocks": [{ "type": "text", "text": text }] });
        let edit = json!({ "kind": "tool-call", "name": "Edit", "state": "completed",
            "input": { "file_path": "a.ts", "old_string": "one\ntwo\nthree", "new_string": "one\n2\nand\nthree" } });
        let ask = json!({ "kind": "approval", "title": "Run it?", "resolution": { "state": "pending" } });
        let mut turn = row("t", 1, json!({ "kind": "turn", "state": "running" }));
        turn["turnScope"] = json!({ "kind": "thread" });
        let mut chat = Chat::new("s".into());
        let items = [
            turn.clone(),
            row("a", 2, say("Looking.")),
            row("b", 3, edit),
            row("c", 4, ask),
            row("d", 5, say("Fixed.")),
        ];
        chat.take(&json!({ "type": "snapshot", "page": { "epoch": "e", "items": items } }));
        let keys = |chat: &Chat| chat.rows.iter().map(|row| row.key.clone()).collect::<Vec<_>>();
        assert_eq!(keys(&chat), ["a/0", "b/0", "c/0", "d/0"]);
        turn["body"] = json!({ "kind": "turn", "state": "completed", "durationMs": 4200 });
        chat.take(&json!({ "type": "batch", "batch": { "cursor": { "epoch": "e" }, "items": [turn] } }));
        assert_eq!(keys(&chat), ["t/0", "c/0", "d/0", "t/1", "t/2"]);
        let Some(Block::Changed(files)) = chat.block(&chat.rows[3]) else { panic!("no files") };
        assert_eq!((files[0].path.as_str(), files[0].added, files[0].removed), ("a.ts", 2, 1));
        chat.toggle("t");
        assert_eq!(keys(&chat), ["t/0", "a/0", "b/0", "c/0", "d/0", "t/1", "t/2"]);
    }

    // The engine counts UTF-16 units, so an emoji is two.
    #[test]
    fn joins_streamed_text_only_where_it_continues() {
        let mut chat = open();
        assert_eq!(chat.take(&more(5, " there")), Took::Fine);
        assert_eq!(chat.items["a"].text, "Hi 😀 there");
        assert_eq!(chat.take(&more(5, " lost")), Took::Behind);
        assert_eq!(chat.items["a"].text, "Hi 😀 there");
        // Going on from here would only miss it again.
        assert_eq!(chat.cursor, None);
    }

    // Long chats with many completed turns cache turn summaries while staying exact across streaming and toggles.
    #[test]
    fn long_chat_caches_completed_turns_and_invalidates_on_change() {
        let mut items = Vec::with_capacity(2005);
        let mut seq = 1u64;
        for t in 0..100u64 {
            let tid = format!("t-{t}");
            items.push(json!({
                "itemId": tid, "revision": 1, "sequence": seq, "observedAt": seq,
                "turnScope": { "kind": "thread" },
                "body": { "kind": "turn", "state": "completed", "durationMs": 2000 }
            }));
            seq += 1;
            for step in 0..18u64 {
                items.push(json!({
                    "itemId": format!("s-{t}-{step}"), "revision": 1, "sequence": seq, "observedAt": seq,
                    "turnScope": { "kind": "turn", "turnItemId": format!("t-{t}") },
                    "body": { "kind": "tool-call", "name": "Read", "state": "completed", "input": { "path": "a.rs" } }
                }));
                seq += 1;
            }
            items.push(json!({
                "itemId": format!("r-{t}"), "revision": 1, "sequence": seq, "observedAt": seq,
                "turnScope": { "kind": "turn", "turnItemId": format!("t-{t}") },
                "body": { "kind": "message", "role": "assistant", "blocks": [{ "type": "text", "text": "Done." }] }
            }));
            seq += 1;
        }
        let mut chat = Chat::new("long".into());
        assert_eq!(chat.take(&json!({ "type": "snapshot", "page": { "epoch": "e", "items": items } })), Took::Fine);
        assert_eq!(chat.done_turns.len(), 100);
        // Each completed turn folds to 3 rows: Worked, reply, Done.
        assert_eq!(chat.rows.len(), 300);
        chat.toggle("t-50");
        assert_eq!(chat.rows.len(), 318);
        chat.toggle("t-50");
        assert_eq!(chat.rows.len(), 300);
        let version_before = chat.version;
        assert_eq!(
            chat.take_changed(
                &json!({ "type": "batch", "batch": { "cursor": { "epoch": "e" }, "items": [], "removedItemIds": [] } })
            ),
            (Took::Fine, false)
        );
        assert_eq!(chat.version, version_before);
        assert_eq!(
            chat.take_changed(&json!({
                "type": "batch",
                "working": true,
                "batch": { "cursor": { "epoch": "e" }, "items": [], "removedItemIds": [] }
            })),
            (Took::Fine, true)
        );
        // Approval detail with structured JSON falls back to URL/query rather than dumping raw JSON.
        let body = json!({
            "kind": "approval",
            "title": "Fetch web page?",
            "detail": r#"{"url":"https://ceruden.com/docs"}"#,
            "resolution": { "state": "pending" }
        });
        assert_eq!(ask("q1", 1, &body, true).detail, "https://ceruden.com/docs");
    }
}

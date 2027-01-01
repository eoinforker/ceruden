//! One bot, beside its chat: what waits on you, what it is on, what it does by itself, and every chat it has had.

use crate::agents;
use crate::art;
use crate::look::Look;
use crate::people::Bot;
use crate::request::now;
use crate::sidebar::until;
use crate::state::{Asked, Doing, Panel, State, Thread, plainly};
use crate::view::{NAME, SMALL, STRONG, age, panel, plain, small_button, spinner};
use crate::welcome::list;
use rune::{Color, El, ScrollSpec, Tx, col, el, icon, row, text};
use serde_json::{Value, json};

/// How many older chats are listed before "Show all".
const FEW: usize = 6;

/// What was asked about a bot, or asked of it.
pub enum About {
    Doing,
    Work,
    Chats,
    /// One of its chats, with words to put in the message box.
    Chat(Option<String>),
    /// An idea was taken up; its words come back.
    Taken,
    Dropped,
    Updated,
}

struct Piece {
    key: String,
    title: String,
    under: String,
    session: String,
    needs: bool,
}

struct Idea {
    id: String,
    title: String,
    why: String,
}

struct Regular {
    name: String,
    failing: bool,
    /// None while it is switched off or waits on something else.
    next: Option<f64>,
    on: bool,
}

struct Past {
    session: String,
    name: String,
    at: f64,
    home: bool,
}

/// The bot in the panel, as the engine last described it.
#[derive(Default)]
pub struct Room {
    id: String,
    pieces: Option<Vec<Piece>>,
    ideas: Vec<Idea>,
    regulars: Vec<Regular>,
    chats: Vec<Past>,
    more: bool,
    error: Option<String>,
    /// One of its chats is on its way.
    opening: bool,
}

fn each<'a>(from: &'a Value, name: &str) -> impl Iterator<Item = &'a Value> {
    from[name].as_array().into_iter().flatten()
}

fn words(from: &Value, name: &str) -> String {
    from[name].as_str().unwrap_or_default().to_string()
}

fn piece(one: &Value) -> Piece {
    let status = one["status"].as_str().unwrap_or_default();
    let question = &one["question"];
    let asked = [&question["decisions"][0]["question"], &question["gist"], &question["text"]];
    let under = match status {
        "needs_you" => asked.into_iter().find_map(|words| words.as_str().filter(|words| !words.is_empty())),
        "waiting" => one["wait"]["text"].as_str(),
        "working" => Some("Working on it"),
        _ => Some("Planned"),
    };
    Piece {
        key: words(one, "uid"),
        title: words(one, "title"),
        under: under.unwrap_or("Waiting").lines().next().unwrap_or_default().into(),
        session: words(&one["chat"], "id"),
        needs: status == "needs_you",
    }
}

impl State {
    pub fn bot_at(&self, place: &str) -> Option<&Bot> {
        self.bots.iter().find(|bot| bot.home == place)
    }

    /// The bot whose chat is open.
    pub fn bot_here(&self) -> Option<&Bot> {
        self.bot_at(self.here()?)
    }

    /// Follows the open chat to another bot.
    pub fn mind_bot(&mut self) -> bool {
        if self.panel != Some(Panel::Bot) {
            return false;
        }
        let Some(id) = self.bot_here().map(|bot| bot.id.clone()).filter(|id| *id != self.room.id) else {
            return false;
        };
        self.room = Room { id, opening: self.room.opening, ..Room::default() };
        self.look_at_bot();
        true
    }

    pub fn look_at_bot(&mut self) {
        if self.panel != Some(Panel::Bot) || self.room.id.is_empty() {
            return;
        }
        let id = self.room.id.clone();
        self.ask("bots.items.list", json!({ "botId": id }), Asked::Bot(id.clone(), About::Work));
        self.ask("bots.activity", json!({ "botId": id }), Asked::Bot(id.clone(), About::Doing));
        self.ask("bots.chats", json!({ "botId": id, "all": true }), Asked::Bot(id, About::Chats));
    }

    pub fn bot_stopped_working(&mut self, place: &str, before: Doing, now: Doing) {
        if before == now || self.bot_at(place).is_none() {
            return;
        }
        // Whether it needs you is told with the list.
        self.ask("bots.list", Value::Null, Asked::Bots);
        if self.bot_at(place).is_some_and(|bot| bot.id == self.room.id) {
            self.look_at_bot()
        }
    }

    /// Opens the bot's own chat, making it first if need be.
    pub fn open_bot(&mut self, id: &str, say: Option<String>, tx: &mut Tx) {
        let home = self.bots.iter().find(|bot| bot.id == id).map(|bot| bot.session.clone()).unwrap_or_default();
        if self.thread(&home).is_some() {
            self.arrive(home, say, tx)
        } else {
            self.bring("bots.chat.open", json!({ "botId": id }), id, say)
        }
    }

    pub fn new_bot_chat(&mut self, id: &str) {
        self.bring("bots.session.start", json!({ "botId": id }), id, None)
    }

    fn open_past(&mut self, session: &str, tx: &mut Tx) {
        if self.thread(session).is_some() {
            return self.arrive(session.into(), None, tx);
        }
        let id = self.room.id.clone();
        self.bring("bots.chats.open", json!({ "botId": id, "chatId": session }), &id, None)
    }

    fn bring(&mut self, method: &str, params: Value, id: &str, say: Option<String>) {
        if self.room.opening {
            return;
        }
        (self.error, self.room.error) = (None, None);
        self.room.opening = self.ask(method, params, Asked::Bot(id.into(), About::Chat(say)));
    }

    fn arrive(&mut self, session: String, say: Option<String>, tx: &mut Tx) {
        self.open(session);
        if let Some(say) = say {
            crate::attached::Message::from(say).put_back(&mut self.draft)
        }
        tx.focus("draft", false)
    }

    pub fn bot_offline(&mut self) {
        self.room.opening = false
    }

    pub fn bot_opening(&self) -> bool {
        self.room.opening
    }

    pub fn flip_bot(&mut self, id: &str, key: &'static str, value: bool) {
        if self.line.is_none() {
            return;
        }
        self.room.error = None;
        if let Some(bot) = self.bots.iter_mut().find(|bot| bot.id == id) {
            match key {
                "useHelpers" => bot.use_helpers = value,
                "trackItems" => bot.track_items = value,
                "paused" => bot.paused = value,
                _ => {}
            }
        }
        let params = json!({ "botId": id, "updates": { key: value } });
        self.ask("bots.update", params, Asked::Bot(id.into(), About::Updated));
    }

    pub fn take_bot(&mut self, id: String, about: About, answer: Result<Value, String>, tx: &mut Tx) {
        if matches!(about, About::Chat(_)) {
            self.room.opening = false
        }
        let here = id == self.room.id;
        let found = match answer {
            Ok(found) => found,
            Err(words) => {
                let words = Some(plainly(words));
                if matches!(about, About::Updated) {
                    self.ask("bots.list", Value::Null, Asked::Bots);
                }
                match about {
                    // Said where it was asked: under the chat, or in the panel.
                    About::Chat(_) => self.error = words,
                    _ if here => {
                        self.room.pieces.get_or_insert_default();
                        self.room.error = words
                    }
                    _ => {}
                }
                return;
            }
        };
        match about {
            About::Chat(say) => {
                let session = words(&found, "sessionId");
                let bot = self.bots.iter().find(|bot| bot.id == id);
                if let Some((place, agent)) = bot.map(|bot| (bot.home.clone(), bot.agent.clone()))
                    && self.thread(&session).is_none()
                {
                    let (name, last) = (String::new(), String::new());
                    let thread =
                        Thread { session: session.clone(), place, name, agent, doing: Doing::Idle, at: now(), last };
                    self.threads.insert(0, thread)
                }
                self.list();
                self.arrive(session, say, tx)
            }
            About::Taken => {
                let say = words(&found, "ask");
                self.look_at_bot();
                self.open_bot(&id, Some(say), tx)
            }
            About::Updated => {
                if here {
                    self.room.error = None;
                }
                self.ask("bots.list", Value::Null, Asked::Bots);
                if here {
                    self.look_at_bot()
                }
            }
            _ if !here => {}
            About::Dropped => self.look_at_bot(),
            About::Work => {
                self.room.error = None;
                self.room.pieces = Some(each(&found, "items").map(piece).collect())
            }
            About::Doing => {
                let found = &found["activity"];
                let idea =
                    |one: &Value| Idea { id: words(one, "id"), title: words(one, "title"), why: words(one, "why") };
                self.room.ideas = each(&found["upNext"], "items").map(idea).collect();
                self.room.regulars = each(found, "automations")
                    .map(|one| {
                        let about = &one["automation"];
                        let on = about["enabled"] == true;
                        let next = about["nextRunAt"].as_f64().filter(|at| on && *at > now());
                        Regular { name: words(about, "name"), failing: one["failing"] == true, next, on }
                    })
                    .collect()
            }
            About::Chats => {
                self.room.chats = each(&found, "chats")
                    .map(|one| Past {
                        session: words(one, "id"),
                        name: words(one, "title"),
                        at: one["lastActivityAt"].as_f64().unwrap_or(0.0),
                        home: one["home"] == true,
                    })
                    .collect()
            }
        }
    }
}

pub fn bot_panel(s: &State, bot: &Bot, l: &Look) -> El {
    let whole = panel("bot", "Bot").child(head(s, bot, l));
    let Some(pieces) = s.room.pieces.as_ref().filter(|_| s.room.id == bot.id) else {
        return whole.child(col().w_full().grow(1.0).center().child(spinner(18.0, l.quiet)));
    };
    let mut all = col().w_full().px(8.0).pt(4.0).pb(24.0).gap(20.0);
    if let Some(words) = &s.room.error {
        let words =
            text(words.clone()).key("bot-error").role("alert").font(NAME).color(l.bad).wrap().grow(1.0).min_w(0.0);
        all = all.child(row().w_full().px(8.0).child(words))
    }
    let (needs, going): (Vec<_>, Vec<_>) = pieces.iter().partition(|one| one.needs);
    if needs.is_empty() && going.is_empty() && s.room.ideas.is_empty() {
        let words = if bot.track_items {
            format!("Nothing is waiting on you. Tell {} what you need done.", bot.name)
        } else {
            format!("{} answers directly in chat.", bot.name)
        };
        all = all.child(row().w_full().px(8.0).child(text(words).font(NAME).color(l.quiet).wrap().grow(1.0).min_w(0.0)))
    }
    if !needs.is_empty() {
        all = all.child(part("Needs you", needs.into_iter().map(|one| work(one, l)), l))
    }
    if !s.room.ideas.is_empty() {
        all = all.child(part("Up next", s.room.ideas.iter().map(|one| idea(one, l)), l))
    }
    if !going.is_empty() {
        all = all.child(part("On its list", going.into_iter().map(|one| work(one, l)), l))
    }
    if !s.room.regulars.is_empty() {
        all = all.child(part("Scheduled", s.room.regulars.iter().map(|one| regular(one, l)), l))
    }
    all = all.child(work_switches(s, bot, l));
    if !s.room.chats.is_empty() {
        let shown = if s.room.more { usize::MAX } else { FEW };
        let mut chats = part("Chats", s.room.chats.iter().take(shown).map(|one| past(s, one, l)), l);
        if s.room.chats.len() > FEW {
            let words = if s.room.more { "Show fewer" } else { "Show all" };
            chats = chats
                .child(row().child(plain("more-chats", words, l).on_press(|s: &mut State| s.room.more = !s.room.more)))
        }
        all = all.child(chats)
    }
    whole.child(
        col().key(format!("room-{}", bot.id)).w_full().grow(1.0).min_h(0.0).scroll(ScrollSpec::default()).child(all),
    )
}

fn work_switches(s: &State, bot: &Bot, l: &Look) -> El {
    let offline = s.trouble.is_some();
    let row_for = |key: &'static str, field: &'static str, title: &'static str, detail: &'static str, on: bool| {
        let id = bot.id.clone();
        let knob = el().size(16.0, 16.0).radius(8.0).fill(if on { l.on_strong } else { l.sheet });
        let track = row().w(34.0).h(20.0).px(2.0).center_y().radius(10.0);
        let track = if on { track.justify_end().fill(l.strong) } else { track.fill(l.quiet.alpha(0.45)) };
        row()
            .key(format!("bot-{key}-{}", bot.id))
            .role("switch")
            .checked(on)
            .label(title)
            .focusable(true)
            .disabled(offline)
            .w_full()
            .px(12.0)
            .py(10.0)
            .gap(12.0)
            .center_y()
            .hover_fill(l.soft.alpha(0.6))
            .focus_ring(2.0, -2.0, l.ring)
            .on_press(move |s: &mut State| s.flip_bot(&id, field, !on))
            .child(
                col()
                    .grow(1.0)
                    .min_w(0.0)
                    .gap(2.0)
                    .child(text(title).font(STRONG).color(l.text))
                    .child(text(detail).font(SMALL).color(l.quiet).wrap()),
            )
            .child(track.child(knob))
    };
    let switches = list(
        vec![
            row_for(
                "helpers",
                "useHelpers",
                "Use helpers",
                "Other agents do the code work while it stays free to chat. Off, it does the work itself.",
                bot.use_helpers,
            ),
            row_for(
                "items",
                "trackItems",
                "Track tasks and questions",
                "Keeps a list of its work and what it needs from you. Off, it just answers in the chat.",
                bot.track_items,
            ),
            row_for(
                "paused",
                "paused",
                "Paused",
                "Stop automatic runs and reminders until you turn this back off.",
                bot.paused,
            ),
        ],
        l,
    );
    col()
        .key("Work")
        .w_full()
        .gap(6.0)
        .child(row().h(26.0).px(8.0).center_y().child(text("Work").font(STRONG).color(l.quiet)))
        .child(row().w_full().px(4.0).child(switches))
        .child(
            row()
                .w_full()
                .px(8.0)
                .child(text("A change here starts with its next message.").font(SMALL).color(l.quiet)),
        )
}

fn head(s: &State, bot: &Bot, l: &Look) -> El {
    let id = bot.id.clone();
    let under = if bot.paused { format!("{} · Paused", agents::name(&bot.agent)) } else { agents::name(&bot.agent) };
    let add = if s.room.opening {
        row().size(24.0, 24.0).center().child(spinner(14.0, l.busy))
    } else {
        small_button("new-bot-chat", "New chat with this bot", &art::PLUS, l)
            .on_press(move |s: &mut State| s.new_bot_chat(&id))
    };
    row()
        .w_full()
        .h(60.0)
        .pl(16.0)
        .pr(8.0)
        .gap(10.0)
        .center_y()
        .window_drag()
        .child(art::bot(&bot.avatar, bot.color.as_deref(), &bot.name, l))
        .child(
            col()
                .grow(1.0)
                .min_w(0.0)
                .child(text(bot.name.clone()).font(STRONG).color(l.text).truncate())
                .child(text(under).font(SMALL).color(l.quiet).truncate()),
        )
        .child(add)
        .child(small_button("close-bot", "Close", &art::CROSS, l).on_press(|s: &mut State| s.toggle(Panel::Bot)))
}

fn part(title: &'static str, rows: impl Iterator<Item = El>, l: &Look) -> El {
    col()
        .key(title)
        .w_full()
        .child(row().h(26.0).px(8.0).center_y().child(text(title).font(STRONG).color(l.quiet)))
        .children(rows)
}

fn line(key: String, title: &str, under: &str, l: &Look) -> (El, El) {
    let whole = row().key(key).w_full().px(8.0).py(7.0).gap(10.0).center_y().radius(9.0);
    let words = col()
        .grow(1.0)
        .min_w(0.0)
        .gap(1.0)
        .child(text(title.to_string()).font(NAME).color(l.text).truncate())
        .children((!under.is_empty()).then(|| text(under.to_string()).font(SMALL).color(l.quiet).truncate()));
    (whole, words)
}

fn dot(ink: Color) -> El {
    row().size(16.0, 16.0).center().child(el().size(8.0, 8.0).radius(4.0).fill(ink))
}

/// Pressing it goes to the chat it is worked on in, which is where it is answered.
fn work(one: &Piece, l: &Look) -> El {
    let session = one.session.clone();
    let (whole, words) = line(format!("piece-{}", one.key), &one.title, &one.under, l);
    whole
        .role("button")
        .label(one.title.clone())
        .focusable(true)
        .hover_fill(l.soft)
        .focus_ring(2.0, -1.0, l.ring)
        .on_press(move |s: &mut State, tx: &mut Tx| s.open_past(&session, tx))
        .child(dot(if one.needs { l.ask } else { l.edge }))
        .child(words)
}

fn idea(one: &Idea, l: &Look) -> El {
    let (take, drop) = (one.id.clone(), one.id.clone());
    let (whole, words) = line(format!("idea-{}", one.id), &one.title, &one.why, l);
    whole
        .pl(34.0)
        .child(words)
        .child(plain(&format!("take-{take}"), "Start", l).fill(l.soft).hover_fill(l.hover).on_press(
            move |s: &mut State| {
                let id = s.room.id.clone();
                let params = json!({ "botId": id, "suggestionId": take });
                s.ask("bots.suggestions.start", params, Asked::Bot(id, About::Taken));
            },
        ))
        .child(small_button(&format!("drop-{drop}"), "Not this one", &art::CROSS, l).on_press(move |s: &mut State| {
            let id = s.room.id.clone();
            let params = json!({ "botId": id, "suggestionId": drop });
            s.room.ideas.retain(|one| one.id != drop);
            s.ask("bots.suggestions.dismiss", params, Asked::Bot(id, About::Dropped));
        }))
}

fn regular(one: &Regular, l: &Look) -> El {
    let under = match one.next {
        _ if one.failing => "The last run failed".into(),
        Some(at) => format!("Next in {}", until(at)),
        None if one.on => "Runs when something happens".into(),
        None => "Off".into(),
    };
    let (whole, words) = line(format!("regular-{}", one.name), &one.name, &under, l);
    whole.child(dot(if one.failing { l.bad } else { l.edge })).child(words)
}

fn past(s: &State, one: &Past, l: &Look) -> El {
    let session = one.session.clone();
    let name = if one.home { HOME } else { one.name.as_str() };
    let name = if agents::untitled(name) { "New chat" } else { name };
    let open = s.chat.as_ref().is_some_and(|chat| chat.session == one.session);
    let (whole, words) = line(format!("past-{session}"), name, "", l);
    whole
        .role("button")
        .label(name.to_string())
        .focusable(true)
        .fill(if open { l.soft } else { Color::TRANSPARENT })
        .hover_fill(l.soft)
        .focus_ring(2.0, -1.0, l.ring)
        .on_press(move |s: &mut State, tx: &mut Tx| s.open_past(&session, tx))
        .child(chat_picture(one.home, l))
        .child(words)
        .child(text(age(one.at, false)).font(SMALL).color(l.quiet))
}

pub const HOME: &str = "Home chat";

pub fn chat_picture(home: bool, l: &Look) -> El {
    row().size(16.0, 16.0).center().child(icon(if home { &art::HOUSE } else { &art::TALK }, 13.0).color(l.quiet))
}

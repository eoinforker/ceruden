//! What the window knows, and what it asks the engine for.

use crate::attached::Message;
use crate::bots::{About, Room};
use crate::chat::{Chat, Took};
use crate::drafts::{LINE, TOO_MUCH, unstarted};
use crate::engine::{self, Line, News, StartGate};
use crate::files::Files;
use crate::look::THEMES;
use crate::menu::Menu;
use crate::models::{Models, Usual};
use crate::older::Older;
use crate::onward::Leaving;
use crate::people::{Bot, Meter, Place, Project};
use crate::pull::{Pull, Step};
use crate::ready::{Claimed, Warmth};
use crate::recall::Recall;
use crate::request::{change, now, uuid};
use crate::review::{Finished, Review, Then};
use crate::settings::{Page, Saved};
use crate::setup::Setup;
use crate::shell::Shells;
use crate::voices::{Pick, Voices};
use crate::web::{Heard, Web};
use rune::{TextEdit, Tx, WakeKey};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, PartialEq)]
pub enum Doing {
    Idle,
    Working,
    Needs,
    Failed,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Panel {
    Changes,
    Files,
    Browser,
    Bot,
}

pub struct Thread {
    pub session: String,
    pub place: String,
    pub name: String,
    pub agent: String,
    pub doing: Doing,
    pub at: f64,
    /// The last thing said in it.
    pub last: String,
}

#[derive(Clone, PartialEq)]
pub struct Fresh {
    pub place: String,
    pub agent: String,
    pub model: Option<String>,
    pub effort: Option<String>,
}

/// Something said that the engine has not confirmed; it is asked again after a reconnect.
pub struct Sending {
    pub session: String,
    pub said: Message,
    /// The new chat this would make.
    pub fresh: Option<Fresh>,
    method: &'static str,
    params: Value,
}

#[cfg(test)]
impl Sending {
    pub fn of(session: &str, said: Message, fresh: Option<Fresh>) -> Sending {
        Sending { session: session.into(), said, fresh, method: "", params: Value::Null }
    }
}

pub const CREATE: &str = "agentSession.create";
/// Chats held ready after they are left.
const RECENT: usize = 6;
/// Going through chats quickly writes only the last of them down.
pub(crate) const SETTLED: Duration = Duration::from_secs(1);
const HEAR: WakeKey = WakeKey::new(0x6865_6172);
const READY_WAKE: WakeKey = WakeKey::new(0x7265_6164);
/// A first chat made elsewhere is noticed at least this often.
const HEAR_AT_MOST: Duration = Duration::from_secs(30);
const STATUS: &str = "agentSession.subscribeStatus";
/// What a new engine answers until its first chat is made.
const NO_CHATS_YET: &str = "structured_agent_session_unsupported";

pub enum Asked {
    Status,
    Tabs,
    Places,
    Chat,
    Projects,
    Bots,
    Usage,
    Models(String),
    /// What this agent offers.
    Voices(String),
    /// A chat made ahead of its first message, and where.
    Ready(String, String),
    Older(String),
    Said(Sending),
    Agents,
    FreeStarter,
    Access,
    Settings,
    /// Every chat on this computer.
    Vault,
    /// An older chat, opened under this name.
    Revived(String),
    History,
    Parent,
    /// A project was added; its newest chat's title comes along.
    Added(Option<String>),
    Changes(String),
    Diff(String, String),
    Ticked(String, Then),
    Committed(String),
    Pushed(String),
    Undone(String),
    Base(String),
    Compared(String),
    Pull(String, Step),
    Written(String),
    Folder(String, String),
    Named(String, String),
    Mentioned(String, String),
    Read(String, String),
    /// The place, the file, and what was written.
    Saved(String, String, String),
    Shells(String),
    Started(String),
    /// One terminal's output.
    Screen(String),
    Typed(String),
    /// A workspace of its own is being made for a chat.
    Left(Leaving),
    /// The chat it came from, and its copy there.
    Arrived(String, String),
    /// Something about a bot, or one of its chats.
    Bot(String, About),
    /// Something about the browser.
    Web(Heard),
    /// What happens on the page being watched.
    Watching,
    Plain,
    /// This place, then this chat of it, is to be shown in the full window, which may still be opening; how often it was asked.
    Shown(String, Option<String>, u8),
    Update,
    Fetched,
    Installed,
    /// Whether the full window is open, and how often it was asked before it was.
    Full(u8),
}

#[derive(Default)]
pub struct State {
    pub inbox: Arc<Mutex<Vec<News>>>,
    pub start_gate: StartGate,
    pub wake: Option<Arc<dyn Fn() + Send + Sync>>,
    pub setup: Option<Setup>,
    /// The agents installed here that can chat; None while still looking.
    pub agents: Option<Vec<String>>,
    /// The agent a new chat starts with.
    pub helper: String,
    /// Optional starter model chosen by the one-click free starter bootstrap.
    pub starter_model: Option<String>,
    /// Chats ask before running commands or changing files.
    pub asks_first: bool,
    pub(crate) placed: bool,
    pub review: Review,
    pub pulls: HashMap<String, Pull>,
    pub files: Files,
    pub shells: Shells,
    pub room: Room,
    pub recall: Recall,
    pub web: Web,
    /// What stands beside the chat.
    pub panel: Option<Panel>,
    /// What stands in the chat's place.
    pub page: Option<Page>,
    pub saved: Saved,
    pub older: Older,
    pub trouble: Option<&'static str>,
    pub threads: Vec<Thread>,
    pub places: Vec<Place>,
    pub projects: Vec<Project>,
    pub bots: Vec<Bot>,
    pub meters: Vec<Meter>,
    pub update: Option<crate::update::Update>,
    /// Latest scrubbed crash envelope, read lazily only when Settings opens.
    pub recent_crash: Option<crate::crash::RecentCrash>,
    pub copied_diagnostics: bool,
    /// The full window is open too, and has the Dock icon.
    pub full: bool,
    pub models: Models,
    pub usual: Usual,
    /// What each agent offers, once the menu has asked.
    pub voices: HashMap<String, Voices>,
    pub next: Option<Pick>,
    /// The agent whose models the menu shows, and what they are searched for.
    pub unfolded: String,
    pub sought: TextEdit,
    /// None follows the computer.
    pub theme: Option<usize>,
    pub menu: Option<Menu>,
    pub closed: bool,
    pub flat: bool,
    pub search: TextEdit,
    pub listed: bool,
    pub chat: Option<Chat>,
    recent: Vec<(Chat, Models)>,
    pub(crate) keep_at: Option<Instant>,
    front: bool,
    front_asked: bool,
    /// When to see again that macOS has it in front: getting its Dock icon can cost it a focus it had.
    front_at: Option<Instant>,
    front_tries: Vec<Duration>,
    /// When to ask again how chats are going, which is refused until there is one.
    hear_at: Option<Instant>,
    hear_wait: Duration,
    pub warmth: Warmth,
    pub fresh: Option<Fresh>,
    pub draft: TextEdit,
    pub error: Option<String>,
    /// The open chat is being carried to a workspace of its own.
    pub moving: bool,
    pub shown: HashSet<String>,
    /// The message box has been given the keyboard.
    pub focused: bool,
    pub line: Option<Line>,
    pub asked: HashMap<u64, Asked>,
    pub last: u64,
    pub following: u64,
    pub drafts: HashMap<String, TextEdit>,
    /// Closing has asked about files that are not saved.
    pub warned: bool,
    /// Files are held over the chat.
    pub dropping: bool,
    /// Where they would land.
    pub mark: Option<[f32; 4]>,
    /// Pictures that were ready when last looked.
    photos: usize,
    names: HashMap<String, String>,
    lasts: HashMap<String, String>,
    been: Vec<String>,
    been_at: usize,
}

const PROFILES: &str = "ceruden-profile-index.json";
const THEME_FILE: &str = "chat-window-theme";

impl State {
    pub fn new() -> Self {
        let saved = std::env::var("CERUDEN_CHAT_THEME")
            .ok()
            .or_else(|| std::fs::read_to_string(engine::user_data()?.join(THEME_FILE)).ok());
        let mut state = State {
            hear_at: None,
            hear_wait: SETTLED,
            trouble: crate::start::can().then_some(engine::STARTING),
            front_asked: !cfg!(target_os = "macos") || !crate::settings::may_come_forward(),
            front_at: None,
            front_tries: [250, 100].map(Duration::from_millis).to_vec(),
            theme: saved.and_then(|id| THEMES.iter().position(|theme| theme.id == id.trim())),
            ..State::default()
        };
        // Nobody has used Ceruden here yet, so there is no need to wait for the engine to say so.
        if engine::user_data().is_some_and(|folder| !folder.join(PROFILES).exists()) {
            state.set_up(false)
        }
        state.recall();
        state
    }

    pub fn dress(&mut self, theme: Option<usize>) {
        self.theme = theme;
        let id = theme.map_or("system", |theme| THEMES[theme].id);
        if let Some(folder) = engine::user_data() {
            std::fs::write(folder.join(THEME_FILE), id).ok();
        }
    }

    /// Opens a panel beside the chat, or closes it.
    pub fn toggle(&mut self, panel: Panel) {
        self.panel = Some(panel).filter(|panel| self.panel != Some(*panel));
        match self.panel {
            Some(Panel::Changes) => self.look(),
            Some(Panel::Files) => self.look_at_files(),
            Some(Panel::Bot) => self.look_at_bot(),
            Some(Panel::Browser) => self.web.just_opened = true,
            None => {}
        }
    }

    /// The number of the last thing asked.
    pub fn newest(&self) -> u64 {
        self.last
    }

    pub fn ask(&mut self, method: &str, params: Value, asked: Asked) -> bool {
        let Some(line) = &self.line else { return false };
        if params.to_string().len() > LINE {
            self.error = Some(TOO_MUCH.into());
            return false;
        }
        self.last += 1;
        let stream = matches!(asked, Asked::Status | Asked::Chat | Asked::Usage | Asked::Screen(_) | Asked::Watching);
        line.ask(self.last, method, params, stream);
        self.asked.insert(self.last, asked);
        true
    }

    pub fn sending(&self) -> impl Iterator<Item = &Sending> {
        let session = self.chat.as_ref().map(|chat| chat.session.as_str());
        let said = self.asked.values().filter_map(move |asked| match asked {
            Asked::Said(sending) if Some(sending.session.as_str()) == session => Some(sending),
            _ => None,
        });
        let pending = self.warmth.pending.iter().filter(move |sending| Some(sending.session.as_str()) == session);
        said.chain(pending)
            .chain(self.recall.held.iter().filter(move |sending| Some(sending.session.as_str()) == session))
    }

    pub fn thread(&self, session: &str) -> Option<&Thread> {
        self.threads.iter().find(|thread| thread.session == session)
    }

    pub fn poll(&mut self, tx: &mut Tx) -> bool {
        if !self.front_asked {
            self.front_asked = true;
            if !self.front {
                crate::settings::come_forward();
                self.front_at = Some(Instant::now() + Duration::from_millis(15));
            }
        }
        if !self.recall.unsure || self.setup.is_some() || !crate::settings::may_come_forward() {
            self.start_gate.open();
        }
        if let Some(at) = self.front_at {
            let left = at.saturating_duration_since(Instant::now());
            if left.is_zero() {
                self.front_at = self.front_tries.pop().map(|wait| Instant::now() + wait);
                if !self.front {
                    crate::settings::come_forward();
                    crate::settings::open_forward();
                }
            }
            if let Some(at) = self.front_at {
                tx.wake_after(at.saturating_duration_since(Instant::now()))
            }
        }
        if !self.focused && self.setup.is_none() && self.page.is_none() && self.menu.is_none() {
            if self.draft.focused || self.other_input_focused() {
                self.focused = true
            } else {
                tx.focus("draft", false)
            }
        }
        let news = std::mem::take(&mut *self.inbox.lock().unwrap());
        let mut any = false;
        for one in news {
            any |= self.take(one, tx);
        }
        // Looking waits until the chats are up, so it never slows them.
        let looked = self.listed && self.mind_review();
        let found = self.listed && self.mind_files();
        let started = self.listed && self.mind_shells();
        let met = self.listed && self.mind_bot();
        let browsed = self.listed && self.mind_web(tx);
        self.mind_ready();
        if let Some(at) = self.warmth.ready_at.filter(|_| self.line.is_some() && self.listed && self.fresh.is_some()) {
            let left = at.saturating_duration_since(Instant::now());
            if !left.is_zero() {
                tx.wake_after_key(READY_WAKE, left)
            }
        }
        if let Some(at) = self.keep_at {
            let left = at.saturating_duration_since(Instant::now());
            if left.is_zero() {
                self.keep_at = None;
                self.keep()
            } else {
                tx.wake_after(left)
            }
        }
        if let Some(at) = self.hear_at.filter(|_| self.line.is_some()) {
            let left = at.saturating_duration_since(Instant::now());
            if left.is_zero() { self.hear() } else { tx.wake_after_key(HEAR, left) }
        }
        let photos = crate::art::photos_ready();
        let drawn = std::mem::replace(&mut self.photos, photos) != photos;
        drawn || looked || browsed || met || found || started || any
    }

    fn take(&mut self, news: News, tx: &mut Tx) -> bool {
        match news {
            News::Online(line) => {
                self.line = Some(line);
                self.trouble = None;
                let before = std::mem::take(&mut self.asked);
                self.hear();
                self.list();
                self.look_for_agents(false);
                self.look_around();
                self.look();
                self.look_at_files();
                self.look_at_bot();
                match self.page {
                    Some(Page::Settings) => self.read_settings(),
                    Some(Page::Older) => self.look_for_older(),
                    None => {}
                }
                self.ask("accounts.subscribe", Value::Null, Asked::Usage);
                self.look_for_update(Duration::from_secs(3));
                if self.full {
                    self.watch_full(0)
                }
                for asked in before.into_values() {
                    match asked {
                        Asked::Said(sending) => self.say_again(sending),
                        Asked::Ready(session, place) => self.forget_ready(&session, &place),
                        _ => {}
                    }
                }
                if !self.sending().any(|sending| sending.method == CREATE) {
                    self.follow()
                }
                true
            }
            News::Picture(picture) => {
                self.take_picture(picture);
                true
            }
            News::Found(found) => {
                self.take_found(found);
                true
            }
            News::Offline(why) => {
                if self.line.is_none() && self.trouble == Some(why) {
                    return false;
                }
                self.line = None;
                self.moving = false;
                self.menu = None;
                self.review.offline();
                self.pulls_offline();
                self.files.offline();
                self.shells.offline();
                self.web.offline();
                self.older_offline();
                for chat in self.chat.iter_mut().chain(self.recent.iter_mut().map(|(chat, _)| chat)) {
                    chat.reading = false
                }
                self.bot_offline();
                self.trouble = Some(why);
                if !self.starting() {
                    self.let_go()
                }
                true
            }
            News::Frame { id, answer } => match self.asked.get(&id) {
                Some(Asked::Status) => match answer {
                    Ok(event) => self.status(&event),
                    Err(words) if words.contains(NO_CHATS_YET) => {
                        self.asked.remove(&id);
                        self.hear_at = Some(Instant::now() + self.hear_wait);
                        self.hear_wait = (self.hear_wait * 2).min(HEAR_AT_MOST);
                        false
                    }
                    Err(_) => {
                        self.trouble = Some("This window needs a newer Ceruden. Update it, then open it again.");
                        true
                    }
                },
                Some(Asked::Chat) if id == self.following => self.live(answer),
                Some(Asked::Usage) => {
                    if let Ok(event) = answer {
                        Meter::take(&mut self.meters, &event)
                    } else {
                        false
                    }
                }
                Some(Asked::Chat) | None => false,
                Some(Asked::Watching) => {
                    if !self.take_watching(id, answer) {
                        self.asked.remove(&id);
                    }
                    true
                }
                Some(Asked::Screen(handle)) => {
                    let handle = handle.clone();
                    if !self.take_output(&handle, answer) {
                        self.asked.remove(&id);
                    }
                    true
                }
                Some(_) => self.asked.remove(&id).is_some_and(|asked| self.answered(asked, answer, tx)),
            },
        }
    }

    fn hear(&mut self) {
        self.hear_at = None;
        self.ask(STATUS, Value::Null, Asked::Status);
    }

    /// There is a chat now, so the engine will say how it goes.
    pub fn hear_now(&mut self) {
        self.hear_wait = SETTLED;
        if self.hear_at.is_some() {
            self.hear()
        }
    }

    pub fn list(&mut self) {
        if self.asked.values().any(|asked| matches!(asked, Asked::Tabs)) {
            return;
        }
        self.ask("repo.list", json!({}), Asked::Projects);
        self.ask("bots.list", Value::Null, Asked::Bots);
        self.ask("worktree.ps", json!({}), Asked::Places);
        self.ask("session.tabs.listAll", json!({}), Asked::Tabs);
    }

    fn follow(&mut self) {
        let Some(chat) = &self.chat else { return };
        let mut params = json!({ "sessionId": chat.session, "capabilities": {
            "textAppend": 1, "toolOutputAppend": 1, "liveTextViewer": { "id": uuid(), "shown": true, "seq": 1 }
        } });
        if let Some(cursor) = &chat.cursor {
            params["cursor"] = cursor.clone()
        }
        if self.ask("agentSession.subscribe", params, Asked::Chat) {
            self.following = self.last
        }
    }

    fn leave(&mut self) {
        self.let_go();
        self.set_aside();
        let Some(mut chat) = self.chat.take() else { return };
        self.asked.remove(&self.following);
        self.ask("agentSession.unsubscribe", json!({ "sessionId": chat.session }), Asked::Plain);
        let models = std::mem::take(&mut self.models);
        if chat.loaded {
            // Words still arriving are not in the engine's record yet, so that chat is read whole again.
            chat.cursor = chat.cursor.filter(|_| !chat.working);
            self.recent.push((chat, models));
            if self.recent.len() > RECENT {
                self.recent.remove(0);
            }
        }
    }

    fn live(&mut self, answer: Result<Value, String>) -> bool {
        let Some(chat) = &mut self.chat else { return false };
        match answer {
            Ok(event) => {
                let (whole, worked) = (event["type"] == "snapshot", chat.working);
                let (took, mut changed) = chat.take_changed(&event);
                if took == Took::Behind {
                    self.asked.remove(&self.following);
                    self.follow();
                    return false;
                }
                let ended = worked && !chat.working;
                if !self.recall.held.is_empty() {
                    changed = true;
                    for early in std::mem::take(&mut self.recall.held) {
                        self.tell(early.said)
                    }
                }
                if whole || ended {
                    self.keep_at = Some(Instant::now() + SETTLED)
                }
                changed
            }
            Err(words) => {
                self.error = Some(plainly(words));
                true
            }
        }
    }

    fn answered(&mut self, asked: Asked, answer: Result<Value, String>, tx: &mut Tx) -> bool {
        match (asked, answer) {
            (Asked::Places, Ok(found)) => {
                self.places = Place::read(&found);
                self.placed = true;
                // Chats the engine has not loaded yet are only described here.
                for place in found["worktrees"].as_array().into_iter().flatten() {
                    for agent in place["agents"].as_array().into_iter().flatten() {
                        if let Some(session) =
                            agent["cerudenSessionId"].as_str().filter(|id| !self.lasts.contains_key(*id))
                        {
                            self.said(session, agent["lastAssistantMessage"].as_str());
                        }
                    }
                }
                self.recall.places = found;
                self.settle();
                self.finish_setup();
            }
            (Asked::Agents, Ok(found)) => self.take_agents(&found),
            (Asked::Agents, Err(_)) => self.agents = Some(Vec::new()),
            (Asked::FreeStarter, answer) => {
                if self.take_free_starter(answer.map_err(plainly)) {
                    tx.focus("draft", false);
                }
            }
            (Asked::Access, answer) => self.take_access(answer),
            (Asked::Settings, answer) => self.take_settings(answer),
            (Asked::Vault, answer) => self.take_older(answer),
            (Asked::Revived(session), answer) => self.take_revived(session, answer, tx),
            (Asked::History, answer) => self.take_history(answer),
            (Asked::Parent, Ok(found)) => self.take_parent(&found),
            (Asked::Added(last), answer) => self.take_added(last, answer.map_err(plainly)),
            (Asked::Parent, Err(_)) => return false,
            (Asked::Changes(place), answer) => self.take_changes(&place, answer),
            (Asked::Diff(place, path), answer) => self.take_diff(&place, path, answer),
            (Asked::Ticked(place, then), answer) => self.take_ticked(&place, then, answer.map_err(plainly)),
            (Asked::Committed(place), answer) => self.take_done(&place, Finished::Commit, answer.map_err(plainly)),
            (Asked::Pushed(place), answer) => self.take_done(&place, Finished::Push, answer.map_err(plainly)),
            (Asked::Undone(place), answer) => self.take_done(&place, Finished::Undo, answer.map_err(plainly)),
            (Asked::Base(place), answer) => self.take_base(&place, answer),
            (Asked::Compared(place), answer) => self.take_compared(&place, answer),
            (Asked::Pull(place, step), answer) => self.take_pull(place, step, answer.map_err(plainly)),
            (Asked::Written(place), answer) => self.take_done(&place, Finished::Message, answer.map_err(plainly)),
            (Asked::Shells(place), answer) => self.take_shells(&place, answer),
            (Asked::Started(place), answer) => self.take_started(&place, answer.map_err(plainly)),
            (Asked::Typed(handle), answer) => self.take_typed(&handle, answer.map_err(plainly)),
            (Asked::Left(leaving), answer) => self.take_left(leaving, answer),
            (Asked::Arrived(from, session), answer) => self.take_arrived(&from, session, answer, tx),
            (Asked::Bot(id, about), answer) => self.take_bot(id, about, answer, tx),
            (Asked::Web(heard), answer) => self.take_web(heard, answer.map_err(plainly), tx),
            (Asked::Plain | Asked::Watching, _) => return false,
            (Asked::Full(times), answer) => return self.take_full(times, answer),
            (Asked::Update, answer) => self.take_update(answer),
            (Asked::Fetched, answer) => self.take_fetched(answer),
            (Asked::Installed, answer) => self.take_installed(answer, tx),
            (Asked::Shown(place, chat, times), answer) => {
                self.show_full(place, chat, times, answer);
                return false;
            }
            (Asked::Folder(place, folder), answer) => self.take_folder(&place, folder, answer),
            (Asked::Named(place, words), answer) => self.take_named(&place, &words, answer),
            (Asked::Mentioned(place, words), answer) => self.take_mentioned(&place, &words, answer),
            (Asked::Read(place, path), answer) => self.take_file(&place, path, answer, tx),
            (Asked::Saved(place, path, text), answer) => self.take_saved(&place, &path, text, answer.map_err(plainly)),
            (Asked::Projects, Ok(found)) => {
                self.projects = Project::read(&found);
                self.recall.projects = found
            }
            (Asked::Bots, Ok(found)) => {
                self.bots = Bot::read(&found);
                self.recall.bots = found
            }
            (Asked::Models(session), Ok(found)) => self.take_models(session, &found),
            (Asked::Ready(session, place), answer) => return self.take_ready(session, &place, answer),
            (Asked::Voices(agent), answer) => self.take_voices(agent, answer),
            (Asked::Projects | Asked::Bots | Asked::Models(_), Err(_)) => return false,
            (Asked::Tabs, Ok(found)) => {
                self.tabs(&found);
                self.sure();
                self.settle();
                self.keep()
            }
            (Asked::Older(session), answer) => {
                let open = self.chat.as_mut().filter(|chat| chat.session == session);
                let shown = open.is_some();
                let chat = open.or(self.recent.iter_mut().map(|(chat, _)| chat).find(|chat| chat.session == session));
                let Some(chat) = chat else { return false };
                chat.reading = false;
                match answer {
                    Ok(found) => chat.take_older(&found["page"]),
                    Err(words) if shown => self.error = Some(plainly(words)),
                    Err(_) => return false,
                }
            }
            (Asked::Said(sending), answer) => {
                let words = match answer {
                    Ok(result) if result["ok"] != false => {
                        self.moved_on(&sending.session, &sending.params["targetSelection"]);
                        // A new chat can only be followed once the engine has made it.
                        self.hear_now();
                        if sending.method == CREATE
                            && self.chat.as_ref().is_some_and(|chat| chat.session == sending.session)
                        {
                            self.follow();
                            let about = json!({ "sessionId": sending.session });
                            self.ask("agentSession.options", about, Asked::Models(sending.session));
                        }
                        return true;
                    }
                    Ok(result) => result["refusal"]["message"].as_str().unwrap_or("That did not go through.").into(),
                    Err(words) => words,
                };
                if sending.method == "agentSession.setOption" {
                    let about = json!({ "sessionId": sending.session });
                    self.ask("agentSession.options", about, Asked::Models(sending.session.clone()));
                }
                self.refused(sending, words)
            }
            (_, Err(words)) => self.error = Some(plainly(words)),
            _ => return false,
        }
        true
    }

    pub fn tabs(&mut self, found: &Value) {
        self.listed = true;
        let mut threads = Vec::new();
        for place in found["snapshots"].as_array().into_iter().flatten() {
            for tab in place["tabs"].as_array().into_iter().flatten().filter(|tab| tab["type"] == "agent-session") {
                let session = tab["sessionId"].as_str().unwrap_or_default().to_string();
                if self.held_ready(&session) {
                    continue;
                }
                let state = &tab["chatStatus"];
                let old = self.thread(&session);
                let observed = state["evidenceObservedAt"].as_f64().or(state["updatedAt"].as_f64()).unwrap_or(0.0);
                let at = match old {
                    Some(old) if old.at > 0.0 && state["state"].as_str() != Some("working") => old.at,
                    Some(old) => observed.max(old.at),
                    None => observed,
                };
                threads.push(Thread {
                    name: self
                        .names
                        .get(&session)
                        .cloned()
                        .or_else(|| tab["title"].as_str().map(String::from))
                        .unwrap_or_default(),
                    place: place["worktree"].as_str().unwrap_or_default().into(),
                    agent: tab["agent"].as_str().unwrap_or_default().into(),
                    doing: old.map_or(
                        match state["state"].as_str() {
                            Some("working") => Doing::Working,
                            Some("blocked" | "waiting") => Doing::Needs,
                            _ => Doing::Idle,
                        },
                        |old| old.doing,
                    ),
                    at,
                    last: self
                        .lasts
                        .get(&session)
                        .cloned()
                        .or(tab["last"].as_str().map(String::from))
                        .unwrap_or_default(),
                    session,
                });
            }
        }
        threads.sort_by(|a, b| b.at.total_cmp(&a.at));
        self.threads = threads;
        if !self.threads.is_empty() {
            self.hear_now()
        }
    }

    fn other_input_focused(&self) -> bool {
        self.shells.focused
            || self.web.focused
            || self.web.address.focused
            || self.web.dialog.as_ref().is_some_and(|dialog| dialog.typed.focused)
            || self.search.focused
            || self.sought.focused
            || self.older.wanted.focused
            || self.files.wanted.focused
            || self.files.file.as_ref().and_then(|file| file.edit.as_ref()).is_some_and(|edit| edit.focused)
            || self.review.message.focused
            || self.pulls.values().any(Pull::focused)
    }

    /// Projects and bots are also added in the full app and on the command line.
    pub fn came_back(&mut self, focused: bool, tx: &mut Tx) {
        self.front = focused;
        if focused {
            if !self.recall.unsure {
                self.start_gate.open();
            }
            self.front_at = None;
            self.front_tries.clear();
            if !self.focused
                && self.setup.is_none()
                && self.page.is_none()
                && self.menu.is_none()
                && !self.draft.focused
                && !self.other_input_focused()
            {
                tx.focus("draft", false)
            }
        }
        if focused && self.listed && self.line.is_some() {
            self.list()
        }
    }

    /// The full app begins with a project called Home, which nobody chose.
    pub fn nothing_chosen(&self) -> bool {
        self.places.iter().all(|place| self.starter(place))
    }

    pub fn starter(&self, place: &Place) -> bool {
        place.name == "Start here"
            && self.projects.iter().any(|project| project.id == place.project && project.name.contains("Home"))
    }

    /// Opens the newest chat, or a new one, unless something is open already.
    pub fn settle(&mut self) {
        if self.placed && !self.nothing_chosen() && self.setup.as_ref().is_some_and(Setup::untouched) {
            self.setup = None
        }
        if !self.listed || self.chat.is_some() || self.fresh.is_some() || self.setup.is_some() {
            return;
        }
        if self.placed && self.nothing_chosen() && self.threads.is_empty() {
            self.set_up(false);
            return;
        }
        // Whatever was typed before the chats arrived is kept.
        let typed = std::mem::take(&mut self.draft);
        if let Some(first) = self.threads.first() {
            self.open(first.session.clone())
        } else if let Some(place) = self.here().map(String::from) {
            self.start(place)
        }
        self.focused = false;
        if !typed.text.is_empty() {
            Message::written(&typed).put_back(&mut self.draft)
        }
    }

    fn status(&mut self, event: &Value) -> bool {
        let mut changed = false;
        for note in event["conversationNames"].as_array().into_iter().flatten() {
            if let (Some(session), Some(name)) = (note["sessionId"].as_str(), note["conversationName"].as_str()) {
                changed |= self.name(session, name);
            }
        }
        let one = event.get("session").into_iter();
        let mut resorted = false;
        for session in event["sessions"].as_array().into_iter().flatten().chain(one) {
            let id = session["sessionId"].as_str().unwrap_or_default();
            if let Some(name) = session["conversationName"].as_str() {
                changed |= self.name(id, name);
            }
            // A new chat only knows its models once its agent is up.
            if (session["model"].is_string() || session["hostExecutionPhase"] == "ready")
                && (self.models.current.is_empty() || self.models.session != id)
                && self.showing(id)
            {
                self.ask("agentSession.options", json!({ "sessionId": id }), Asked::Models(id.into()));
            }
            changed |= self.said(id, session["lastAssistantMessage"].as_str().or(session["latestPrompt"].as_str()));
            let Some(thread) = self.threads.iter_mut().find(|thread| thread.session == id) else {
                if self.listed {
                    self.list()
                }
                continue;
            };
            let before = thread.doing;
            let next = match session["status"].as_str() {
                Some("working") => Doing::Working,
                Some("attention") => Doing::Needs,
                _ if session["turnOutcome"] == "failure" => Doing::Failed,
                _ => Doing::Idle,
            };
            if next != before {
                thread.doing = next;
                changed = true;
            }
            // Only advance sidebar ordering when new work starts (or the chat has no timestamp yet),
            // so an older background chat finishing its turn never jumps above newer chats.
            if let Some(at) = session["statusStartedAt"].as_f64()
                && at > thread.at
                && (next == Doing::Working || thread.at == 0.0)
            {
                thread.at = at;
                resorted = true;
                changed = true;
            }
            let (place, now) = (thread.place.clone(), thread.doing);
            self.stopped_working(&place, before, now);
            self.files_stopped_working(&place, before, now);
            self.bot_stopped_working(&place, before, now);
        }
        if resorted {
            self.threads.sort_by(|a, b| b.at.total_cmp(&a.at));
        }
        let count = self.threads.len();
        for gone in event["sessionIds"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            self.threads.retain(|thread| thread.session != gone);
        }
        changed || self.threads.len() != count
    }

    fn preview_visible(&self, place: &str) -> bool {
        self.flat
            || !self.search.text.trim().is_empty()
            || self.bot_at(place).is_some()
            || self.threads.iter().filter(|thread| thread.place == place).count() <= 1
    }

    /// Keeps a chat's last line, which can arrive before the chat itself is listed.
    fn said(&mut self, session: &str, words: Option<&str>) -> bool {
        let Some(line) = words.and_then(|words| words.lines().find(|line| !line.trim().is_empty())) else {
            return false;
        };
        let line: String = line.replace(['*', '`', '#'], "").trim().chars().take(160).collect();
        let place = if let Some(thread) = self.threads.iter_mut().find(|thread| thread.session == session)
            && thread.last != line
        {
            thread.last = line.clone();
            Some(thread.place.clone())
        } else {
            None
        };
        self.lasts.insert(session.into(), line);
        place.is_some_and(|place| self.preview_visible(&place))
    }

    fn name(&mut self, session: &str, name: &str) -> bool {
        self.names.insert(session.into(), name.into());
        if let Some(thread) = self.threads.iter_mut().find(|thread| thread.session == session)
            && thread.name != name
        {
            thread.name = name.into();
            return true;
        }
        false
    }

    pub fn open(&mut self, session: String) {
        self.page = None;
        if self.chat.as_ref().is_some_and(|chat| chat.session == session) {
            return;
        }
        self.was_here(&session);
        self.show(session)
    }

    pub fn was_here(&mut self, session: &str) {
        self.been.truncate(self.been_at + 1);
        self.been.push(session.into());
        self.been_at = self.been.len() - 1;
    }

    pub fn can_go(&self, by: isize) -> bool {
        self.been.get(self.been_at.wrapping_add_signed(by)).is_some()
    }

    /// Back or forward through the chats opened so far.
    pub fn go(&mut self, by: isize) {
        let to = self.been_at.wrapping_add_signed(by);
        if let Some(session) = self.been.get(to).cloned() {
            self.been_at = to;
            self.show(session)
        }
    }

    pub fn pick_model(&mut self, model: &str) {
        self.models.current = model.into();
        self.models.effort = None;
        self.act("agentSession.setOption", "agentSession.setOption", json!({ "key": "model", "value": model }))
    }

    fn show(&mut self, session: String) {
        self.leave();
        self.page = None;
        self.fresh = None;
        self.error = None;
        self.take_draft(&session);
        self.next = None;
        let held = self.recent.iter().position(|(chat, _)| chat.session == session);
        let (chat, models) =
            held.map_or_else(|| (Chat::new(session.clone()), Models::default()), |at| self.recent.remove(at));
        self.models = models;
        self.chat = Some(chat);
        self.keep_at = Some(Instant::now() + SETTLED);
        self.follow();
        self.ask("agentSession.options", json!({ "sessionId": session }), Asked::Models(session.clone()));
    }

    pub fn start(&mut self, place: String) {
        // A bot makes its own chats, so each knows who it is.
        if let Some(id) = self.bot_at(&place).map(|bot| bot.id.clone()) {
            return self.new_bot_chat(&id);
        }
        let agent = self.threads.iter().find(|thread| thread.place == place).or(self.threads.first());
        let agent = match (&self.setup, agent) {
            (None, _) if self.saved.agent.is_some() => self.saved.agent.clone().unwrap_or_default(),
            (None, Some(thread)) => thread.agent.clone(),
            _ if self.helper.is_empty() => "claude".into(),
            _ => self.helper.clone(),
        };
        self.setup = None;
        self.page = None;
        self.leave();
        self.error = None;
        self.take_draft(&unstarted(&place));
        let model = self.starter_model.take().filter(|_| agent == crate::setup::FREE_STARTER_AGENT);
        self.fresh = Some(Fresh { place, agent, model, effort: None });
        self.defer_ready();
    }

    pub fn here(&self) -> Option<&str> {
        let open = self.chat.as_ref().and_then(|chat| self.thread(&chat.session)).map(|thread| thread.place.as_str());
        self.fresh.as_ref().map(|fresh| fresh.place.as_str()).or(open).or_else(|| {
            let mut own = self.places.iter().filter(|place| !place.bot_home);
            own.clone().find(|place| !self.starter(place)).or_else(|| own.next()).map(|place| place.id.as_str())
        })
    }

    pub fn older(&mut self) {
        let Some(chat) = &mut self.chat else { return };
        let Some(cursor) = chat.older.clone().filter(|_| !chat.reading && self.line.is_some()) else { return };
        chat.reading = true;
        let session = chat.session.clone();
        self.ask(
            "agentSession.history",
            json!({ "sessionId": session, "direction": "before", "cursor": cursor, "limit": 100 }),
            Asked::Older(session.clone()),
        );
    }

    pub fn send(&mut self, tx: &mut Tx) {
        self.start_gate.open();
        let said = Message::written(&self.draft);
        if said.is_empty() || !self.starting() || (self.chat.is_none() && self.fresh.is_none()) {
            return;
        }
        if !self.fits(&said) {
            return;
        }
        self.error = None;
        self.draft.clear();
        self.keep_at = Some(Instant::now() + SETTLED);
        if self.fresh.is_some() {
            self.send_new(said);
            return;
        }
        if let Some(chat) = &self.chat {
            tx.scroll_to_bottom(format!("history-{}", chat.session))
        }
        self.tell(said)
    }

    fn tell(&mut self, said: Message) {
        let Some(chat) = &self.chat else { return };
        if self.line.is_none() {
            let session = chat.session.clone();
            return self.recall.held.push(Sending { session, said, fresh: None, method: "", params: Value::Null });
        }
        let mut fields = json!({ "body": said.body() });
        if let Some(next) = &self.next {
            fields["targetSelection"] = next.target()
        }
        if chat.working {
            fields["delivery"] = json!("queue-if-active")
        }
        let params = change("agentSession.send", &chat.session, chat.fence, fields);
        let session = chat.session.clone();
        self.say_again(Sending { session, said, fresh: None, method: "agentSession.send", params });
    }

    /// Makes the new chat that is open, with its first message.
    pub fn send_new(&mut self, said: Message) {
        self.warmth.ready_at = None;
        let Some(fresh) = self.fresh.take() else { return };
        let ready = self.claim_ready(&fresh);
        let session = match &ready {
            Claimed::Made(session, _) | Claimed::InFlight(session) => session.clone(),
            Claimed::None => uuid(),
        };
        self.threads.insert(
            0,
            Thread {
                session: session.clone(),
                place: fresh.place.clone(),
                name: said.title(),
                agent: fresh.agent.clone(),
                doing: Doing::Working,
                at: now(),
                last: String::new(),
            },
        );
        if self.models.session != session {
            self.models = Models::default()
        }
        self.chat = Some(Chat::new(session.clone()));
        match ready {
            Claimed::Made(session, fence) => self.send_to_ready(session, fence, said),
            Claimed::InFlight(_) | Claimed::None => {
                let mut fields = json!({ "worktree": format!("id:{}", fresh.place), "agent": fresh.agent,
                    "firstMessage": { "clientMessageId": uuid(), "body": said.body() } });
                if let Some(options) = crate::models::options(fresh.model.as_ref(), fresh.effort.as_ref()) {
                    fields["options"] = options
                }
                let params = change(CREATE, &session, None, fields);
                let sending = Sending { session, said, fresh: Some(fresh), method: CREATE, params };
                if matches!(ready, Claimed::InFlight(_)) {
                    self.warmth.pending = Some(sending);
                } else {
                    self.say_again(sending);
                }
            }
        }
    }

    pub(crate) fn send_to_ready(&mut self, session: String, fence: Option<u64>, said: Message) {
        let params = change("agentSession.send", &session, fence, json!({ "body": said.body() }));
        self.say_again(Sending { session: session.clone(), said, fresh: None, method: "agentSession.send", params });
        if self.chat.as_ref().is_some_and(|chat| chat.session == session) {
            self.follow();
        }
        if let Some(line) = &self.line {
            self.last += 1;
            line.ask_after(
                Duration::from_millis(400),
                self.last,
                "agentSession.options",
                json!({ "sessionId": session }),
                false,
            );
            self.asked.insert(self.last, Asked::Models(session));
        }
    }

    pub(crate) fn say_again(&mut self, sending: Sending) {
        if sending.params.to_string().len() > LINE {
            return self.refused(sending, TOO_MUCH.into());
        }
        if self.line.is_none() {
            // Coming online asks everything said again.
            self.last += 1;
            self.asked.insert(self.last, Asked::Said(sending));
        } else {
            self.ask(sending.method, sending.params.clone(), Asked::Said(sending));
        }
    }

    pub fn act(&mut self, method: &'static str, signed_as: &str, fields: Value) {
        // Pressed with nobody there, it would act on whatever is running later.
        let Some(chat) = self.chat.as_ref().filter(|_| self.line.is_some()) else { return };
        let (session, fence) = (chat.session.clone(), chat.fence);
        let params = change(signed_as, &session, fence, fields);
        self.say_again(Sending { session, said: Message::default(), fresh: None, method, params });
    }

    pub fn stop(&mut self) {
        self.act("agentSession.cancel", "agentSession.cancel", json!({}))
    }

    pub fn answer(&mut self, item: &str, revision: u64, option: &str, question: Option<&str>, approval: bool) {
        let mut fields = json!({ "itemId": item, "expectedRevision": revision });
        match question {
            Some(id) => fields["answers"] = json!([{ "questionId": id, "optionIds": [option] }]),
            None => fields["optionId"] = json!(option),
        }
        if approval {
            self.act("agentSession.respondToApproval", "agentSession.respondTo:approval", fields)
        } else {
            self.act("agentSession.respondToQuestion", "agentSession.respondTo:question", fields)
        }
    }

    pub fn step(&mut self, by: isize) {
        let at =
            self.chat.as_ref().and_then(|chat| self.threads.iter().position(|thread| thread.session == chat.session));
        let to = at.map_or(0, |at| (at as isize + by).clamp(0, self.threads.len() as isize - 1) as usize);
        if let Some(thread) = self.threads.get(to) {
            self.open(thread.session.clone())
        }
    }
}

/// Another chat is simply there: fading between two would redraw the whole window for a moment.
pub fn at_once(tx: &mut Tx) {
    tx.instant();
    tx.focus("draft", false)
}

/// Some refusals are only a code.
pub fn plainly(words: String) -> String {
    if words.contains(' ') { words } else { format!("Ceruden could not do that ({words}).") }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn other_input_focused_detects_secondary_text_fields() {
        let mut state = State::default();
        assert!(!state.other_input_focused());

        state.search.focused = true;
        assert!(state.other_input_focused());
        state.search.focused = false;

        state.files.wanted.focused = true;
        assert!(state.other_input_focused());
        state.files.wanted.focused = false;

        state.review.message.focused = true;
        assert!(state.other_input_focused());
        state.review.message.focused = false;

        state.web.address.focused = true;
        assert!(state.other_input_focused());
        state.web.address.focused = false;

        assert!(!state.other_input_focused());
    }

    #[test]
    fn status_skips_redraw_when_unchanged_and_redraws_on_visible_change() {
        let mut state = State::default();
        state.threads.push(Thread {
            session: "s-1".into(),
            place: "wt-1".into(),
            name: "Chat".into(),
            agent: "claude".into(),
            doing: Doing::Working,
            at: 100.0,
            last: "hello".into(),
        });
        let same = json!({
            "session": {
                "sessionId": "s-1",
                "conversationName": "Chat",
                "status": "working",
                "statusStartedAt": 100.0,
                "lastAssistantMessage": "hello"
            }
        });
        assert!(!state.status(&same));

        let idle = json!({
            "session": {
                "sessionId": "s-1",
                "status": "idle",
                "statusStartedAt": 100.0
            }
        });
        assert!(state.status(&idle));
        assert!(state.threads[0].doing == Doing::Idle);
    }

    #[test]
    fn finishing_older_background_thread_does_not_reorder_sidebar() {
        let mut state = State {
            threads: vec![
                Thread {
                    session: "long-2000".into(),
                    place: "wt-1".into(),
                    name: "long-2000".into(),
                    agent: "claude".into(),
                    doing: Doing::Idle,
                    at: 2000.0,
                    last: String::new(),
                },
                Thread {
                    session: "seed".into(),
                    place: "wt-1".into(),
                    name: "seed".into(),
                    agent: "claude".into(),
                    doing: Doing::Idle,
                    at: 1980.0,
                    last: String::new(),
                },
                Thread {
                    session: "stream-1".into(),
                    place: "wt-1".into(),
                    name: "stream-1".into(),
                    agent: "claude".into(),
                    doing: Doing::Working,
                    at: 1960.0,
                    last: String::new(),
                },
            ],
            ..State::default()
        };

        // Older background stream finishes later than long-2000: spinner clears, but order stays intact.
        let finished = json!({
            "session": {
                "sessionId": "stream-1",
                "status": "idle",
                "statusStartedAt": 2150.0
            }
        });
        assert!(state.status(&finished));
        let order: Vec<&str> = state.threads.iter().map(|t| t.session.as_str()).collect();
        assert_eq!(order, vec!["long-2000", "seed", "stream-1"]);
        assert!(state.threads[2].doing == Doing::Idle);

        // tabs() refresh with newer idle evidenceObservedAt also preserves existing thread order.
        state.tabs(&json!({
            "snapshots": [{
                "worktree": "wt-1",
                "tabs": [
                    { "type": "agent-session", "sessionId": "long-2000", "title": "long-2000", "agent": "claude", "chatStatus": { "state": "idle", "updatedAt": 2000.0 } },
                    { "type": "agent-session", "sessionId": "seed", "title": "seed", "agent": "claude", "chatStatus": { "state": "idle", "updatedAt": 1980.0 } },
                    { "type": "agent-session", "sessionId": "stream-1", "title": "stream-1", "agent": "claude", "chatStatus": { "state": "idle", "evidenceObservedAt": 2150.0 } }
                ]
            }]
        }));
        let order: Vec<&str> = state.threads.iter().map(|t| t.session.as_str()).collect();
        assert_eq!(order, vec!["long-2000", "seed", "stream-1"]);

        // Starting new work in an older thread DOES promote it to the top.
        let resumed = json!({
            "session": {
                "sessionId": "seed",
                "status": "working",
                "statusStartedAt": 2200.0
            }
        });
        assert!(state.status(&resumed));
        let order: Vec<&str> = state.threads.iter().map(|t| t.session.as_str()).collect();
        assert_eq!(order, vec!["seed", "long-2000", "stream-1"]);
    }

    #[test]
    fn said_skips_redraw_when_grouped_multi_thread_hides_preview() {
        let mut state = State {
            threads: vec![
                Thread {
                    session: "s-1".into(),
                    place: "wt-1".into(),
                    name: "one".into(),
                    agent: "claude".into(),
                    doing: Doing::Working,
                    at: 200.0,
                    last: String::new(),
                },
                Thread {
                    session: "s-2".into(),
                    place: "wt-1".into(),
                    name: "two".into(),
                    agent: "claude".into(),
                    doing: Doing::Working,
                    at: 100.0,
                    last: String::new(),
                },
            ],
            ..State::default()
        };
        assert!(!state.said("s-2", Some("streaming chunk")));
        assert_eq!(state.threads[1].last, "streaming chunk");

        state.flat = true;
        assert!(state.said("s-2", Some("next chunk")));
        assert_eq!(state.threads[1].last, "next chunk");
    }
}

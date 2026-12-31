//! The settings page: how the window looks and how new chats behave.

use crate::agents;
use crate::art;
use crate::look::{Look, THEMES, sample};
use crate::sidebar::show_list;
use crate::state::{Asked, State, plainly};
use crate::view::{HEADING, NAME, SMALL, STRONG, panel_head, small_button, style};
use crate::welcome::{choice, list};
use rune::{AppHandle, Color, El, ScrollSpec, col, el, icon, row, text};
use serde_json::{Value, json};
use std::sync::OnceLock;
use std::time::Duration;

const WIDE: f32 = 640.0;
const FULL_WAIT: Duration = Duration::from_millis(150);
const FULL_TRIES: u8 = 60;
const FULL_WATCH: Duration = Duration::from_secs(1);
pub static SELF: OnceLock<AppHandle<State>> = OnceLock::new();

pub fn come_forward() {
    if let Some(app) = SELF.get().filter(|_| may_come_forward()) {
        app.focus()
    }
}

/// macOS turns down an app that brings itself forward, but not one that is opened.
pub fn open_forward() {
    let program = std::env::current_exe().unwrap_or_default();
    let app = program.ancestors().find(|at| at.extension().is_some_and(|kind| kind == "app"));
    if let Some(app) = app.filter(|_| may_come_forward()) {
        let mut opening = std::process::Command::new("/usr/bin/open");
        opening.arg("-a").arg(app);
        std::thread::spawn(move || opening.status());
    }
}

pub(crate) fn may_come_forward() -> bool {
    std::env::var_os("CERUDEN_BACKGROUND_LAUNCH").is_none()
}

/// The engine's names for them, and the app's words.
const ACCESS: [(&str, &str, &str); 5] = [
    ("own", "Each agent’s own settings", "Whatever you have set up in the agent itself"),
    ("ask", "Ask for approval", "Asks before edits or commands it isn’t already allowed to make"),
    ("accept-edits", "Accept edits", "Approves file edits and file commands; asks for the rest"),
    ("auto", "Approve for me", "Reviews approval requests for you"),
    ("full-access", "Full access", "Never asks before edits or commands"),
];
const SWITCHES: [(&str, &str, &str); 3] = [
    ("nativeChatQueueFollowUps", "Queue follow-ups", "Hold what you send until the agent finishes its turn"),
    ("nativeChatResumeWorkOnRestart", "Resume chats on restart", "Pick up chats that were working when Ceruden quit"),
    (
        "nativeChatAutoContinueAfterUsageLimit",
        "Carry on after a limit",
        "Continue by itself once your plan’s limit resets",
    ),
];
const KEYS: [(&str, &str); 15] = [
    ("New chat", "N"),
    ("Search chats", "K"),
    ("Toggle sidebar", "B"),
    ("Settings", ","),
    ("Older chats", if cfg!(target_os = "macos") { "Shift H" } else { "H" }),
    ("Find a file or words in one", "P"),
    ("Save open file", "S"),
    ("Changes", "Shift G"),
    ("Files", "Shift E"),
    ("Browser", "Shift U"),
    ("Terminal", "J"),
    ("The bot you are talking to", "Shift B"),
    ("Stop the agent", "."),
    ("Next or previous chat", "Alt ↓ ↑"),
    ("Back or forward", "[ ]"),
];

/// What stands in the chat's place.
#[derive(Clone, Copy, PartialEq)]
pub enum Page {
    Settings,
    Older,
}

/// What the engine has saved, as it last said.
#[derive(Default)]
pub struct Saved {
    /// The agent picked for new chats; None follows the last one used.
    pub agent: Option<String>,
    access: String,
    on: [bool; SWITCHES.len()],
    known: bool,
    /// A change was refused, so what is kept is being read again.
    again: bool,
}

impl State {
    pub fn open_full(&mut self, with: &[std::ffi::OsString]) {
        self.start_gate.open();
        if !crate::start::open_full(with) {
            self.error = Some("Ceruden could not open its full window. Try again.".into());
            return;
        }
        self.watch_full(0);
        if with.is_empty()
            && let Some(place) = self.here().map(String::from)
        {
            self.ask_full(place, None, 0)
        }
    }

    /// Two windows of one app have one icon on a Mac.
    pub fn watch_full(&mut self, times: u8) {
        let Some(line) = &self.line else { return };
        if cfg!(target_os = "macos") && !self.asked.values().any(|asked| matches!(asked, Asked::Full(_))) {
            self.last += 1;
            line.ask_after(FULL_WATCH, self.last, "status.get", Value::Null, false);
            self.asked.insert(self.last, Asked::Full(times));
        }
    }

    pub fn take_full(&mut self, times: u8, answer: Result<Value, String>) -> bool {
        let open = answer.is_ok_and(|told| told["desktopWindowStatus"] == "available");
        let changed = open != self.full;
        if changed {
            self.full = open;
            if let Some(app) = SELF.get() {
                app.set_dock_icon(!open)
            }
            if !open {
                return true;
            }
        }
        if open {
            self.watch_full(0)
        } else if times < FULL_TRIES {
            self.watch_full(times + 1)
        }
        changed
    }

    fn ask_full(&mut self, place: String, chat: Option<String>, times: u8) {
        let Some(line) = &self.line else { return };
        self.last += 1;
        let mut what = json!({ "worktree": format!("id:{place}"), "navigation": "host" });
        let method = match &chat {
            Some(chat) => {
                what["tabId"] = json!(format!("agent-session:{chat}"));
                "session.tabs.activate"
            }
            None => "worktree.activate",
        };
        line.ask_after(FULL_WAIT, self.last, method, what, false);
        self.asked.insert(self.last, Asked::Shown(place, chat, times + 1));
    }

    /// A window that is still opening has nowhere to show it yet.
    pub fn show_full(&mut self, place: String, chat: Option<String>, times: u8, answer: Result<Value, String>) {
        let shown = answer
            .is_ok_and(|answer| chat.is_some() || answer["hostWindow"].as_str().is_some_and(|window| window != "none"));
        if !shown && times < FULL_TRIES {
            self.ask_full(place, chat, times)
        } else if shown
            && chat.is_none()
            && self.fresh.is_none()
            && self.here() == Some(&place)
            && let Some(open) = self.chat.as_ref().map(|chat| chat.session.clone())
        {
            self.ask_full(place, Some(open), 0)
        }
    }

    pub fn show_settings(&mut self) {
        self.menu = None;
        self.error = None;
        self.copied_diagnostics = false;
        self.page = if self.page == Some(Page::Settings) { None } else { Some(Page::Settings) };
        if self.page == Some(Page::Settings) {
            self.recent_crash = crate::engine::user_data()
                .and_then(|dir| crate::crash::read_latest_crash(&dir.join(crate::crash::CRASH_DIR_NAME)));
        }
        self.read_settings()
    }

    pub fn read_settings(&mut self) {
        self.ask("settings.getAgentLaunch", Value::Null, Asked::Access);
        self.ask("settings.get", Value::Null, Asked::Settings);
    }

    pub fn take_access(&mut self, answer: Result<Value, String>) {
        match answer {
            Ok(found) => {
                let found = &found["settings"];
                self.asks_first = found["permissionMode"] == "manual";
                self.saved.agent =
                    found["defaultTuiAgent"].as_str().filter(|agent| agents::known(agent)).map(String::from);
                self.saved.access = found["agentPermission"]["default"].as_str().unwrap_or_default().into();
                self.saved.again = false
            }
            Err(words) => self.not_saved(words),
        }
    }

    pub fn take_settings(&mut self, answer: Result<Value, String>) {
        match answer {
            Ok(found) => {
                self.saved.on = SWITCHES.map(|(name, ..)| found["settings"][name] == true);
                self.saved.known = true;
                self.saved.again = false
            }
            Err(words) => self.not_saved(words),
        }
    }

    /// Shown at once; what the engine kept replaces it.
    fn not_saved(&mut self, words: String) {
        if self.page == Some(Page::Settings) {
            self.error = Some(plainly(words))
        }
        if !std::mem::replace(&mut self.saved.again, true) {
            self.read_settings()
        }
    }

    fn pick_agent(&mut self, agent: Option<String>) {
        self.error = None;
        self.saved.agent = agent.clone();
        self.ask("settings.mutateAgentLaunch", json!({ "type": "default", "agent": agent }), Asked::Access);
    }

    fn pick_access(&mut self, access: &str) {
        self.error = None;
        self.saved.access = access.into();
        self.ask("settings.mutateAgentLaunch", json!({ "type": "permission", "choice": access }), Asked::Access);
    }

    fn flip(&mut self, at: usize) {
        self.error = None;
        self.saved.on[at] = !self.saved.on[at];
        self.ask("settings.update", json!({ SWITCHES[at].0: self.saved.on[at] }), Asked::Settings);
    }
}

pub fn page_head(s: &State, title: &'static str, inset: f32, l: &Look) -> El {
    show_list(s, panel_head().h(44.0), inset, l)
        .child(text(title).font(HEADING).color(l.text))
        .child(el().grow(1.0))
        .child(small_button("close-page", "Close", &art::CROSS, l).on_press(|s: &mut State| {
            s.page = None;
            s.error = None
        }))
}

pub fn settings(s: &State, inset: f32, l: &Look) -> El {
    let mut all = col().w_full().max_w(WIDE).gap(28.0).pt(8.0).pb(40.0);
    if let Some(words) = &s.error {
        all = all.child(text(words.clone()).key("not-saved").role("alert").font(NAME).color(l.bad).wrap())
    }
    all = all.child(part("Look", themes(s, l), l));
    if s.trouble.is_none() && s.saved.known {
        all = all
            .children(agents(s, l).map(|agents| part("New chats use", agents, l)))
            .child(part("Permissions", access(s, l), l))
            .child(part("While it works", switches(s, l), l))
    }
    if crate::start::has_full() {
        let more = "Make and change bots, use Studio, add plugins and set everything else. Your agents keep working.";
        let open = choice("open-full".into(), None, "Open full Ceruden".into(), Some(more.into()), l)
            .on_press(|s: &mut State| s.open_full(&[]))
            .child(icon(&art::EXPAND, 16.0).color(l.quiet));
        let always = crate::start::prefers_full();
        let about = "Skip this window when Ceruden opens. The full window’s General settings can bring it back.";
        let skip = switch("always-full".into(), "Always open the full window", about, always, l).on_press(
            move |s: &mut State| {
                if !crate::start::prefer_full(!always) {
                    s.error = Some("Your choice could not be saved. Try again.".into())
                }
            },
        );
        all = all.child(part("Everything else", list(vec![open, skip], l), l))
    }
    all = all.child(part("Diagnostics", diagnostics(s, l), l));
    all = all.child(part("Shortcuts", shortcuts(l), l));
    page("settings", "Settings").child(page_head(s, "Settings", inset, l)).child(scrolled("settings-scroll", all))
}

fn diagnostics(s: &State, l: &Look) -> El {
    let mut rows = Vec::new();
    if let Some(crash) = &s.recent_crash {
        let summary = format!("[{}] {}: {}", crash.role, crash.error_name, crash.error_message);
        rows.push(
            col()
                .key("recent-crash-banner")
                .w_full()
                .px(14.0)
                .py(10.0)
                .gap(2.0)
                .child(text("Recent crash captured").font(STRONG).color(l.bad))
                .child(text(summary).font(SMALL).color(l.quiet).wrap()),
        );
    }
    let copy_label = if s.copied_diagnostics { "Diagnostics copied" } else { "Copy diagnostics" };
    let copy_about = "Copy scrubbed version, OS, mode, and latest crash details (no prompts, secrets, or paths).";
    let copy_icon = if s.copied_diagnostics { &art::CHECK } else { &art::COPY };
    rows.push(
        choice("copy-diagnostics".into(), None, copy_label.into(), Some(copy_about.into()), l)
            .on_press(|s: &mut State, tx: &mut rune::Tx| {
                tx.copy(crate::crash::diagnostics_text(s.recent_crash.as_ref()));
                s.copied_diagnostics = true;
            })
            .child(icon(copy_icon, 16.0).color(l.quiet)),
    );
    let report_about = "Open a prefilled GitHub issue with scrubbed environment and error summary.";
    rows.push(
        choice("report-issue".into(), None, "Report issue".into(), Some(report_about.into()), l)
            .on_press(|s: &mut State, tx: &mut rune::Tx| {
                let url = crate::crash::issue_url(s.recent_crash.as_ref());
                if tx.open_url(&url).is_err() {
                    s.error = Some("Ceruden could not open the issue page. Copy diagnostics instead.".into());
                }
            })
            .child(icon(&art::EXPAND, 16.0).color(l.quiet)),
    );
    list(rows, l)
}

pub fn page(key: &'static str, label: &'static str) -> El {
    col().key(key).role("region").label(label).grow(1.0).min_w(0.0).min_h(0.0)
}

fn scrolled(key: &'static str, inside: El) -> El {
    col()
        .key(key)
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .scroll(ScrollSpec::default())
        .child(row().w_full().px(24.0).justify_center().child(inside))
}

fn part(title: &'static str, inside: El, l: &Look) -> El {
    col().key(title).w_full().gap(10.0).child(text(title).font(style(13.0, 600.0, 18.0)).color(l.text)).child(inside)
}

fn themes(s: &State, l: &Look) -> El {
    let mut all = col().role("radiogroup").label("Theme").focus_group().w_full().gap(12.0);
    let picks: Vec<Option<usize>> = std::iter::once(None).chain((0..THEMES.len()).map(Some)).collect();
    for three in picks.chunks(3) {
        let mut line = row().w_full().gap(12.0);
        for pick in three {
            line = line.child(theme(*pick, s.theme == *pick, l))
        }
        all = all.child(line)
    }
    all
}

/// A small window as the theme draws it.
fn theme(pick: Option<usize>, on: bool, l: &Look) -> El {
    let name = pick.map_or("Same as my computer", |at| THEMES[at].name);
    let picture = row().w_full().h(76.0).radius(9.0).clip_rounded(9.0).border(1.0, l.line);
    let picture = match pick {
        Some(at) => picture.child(small_window(at)),
        None => picture.child(small_window(0)).child(small_window(1)),
    };
    col()
        .key(format!("theme-{name}"))
        .role("radio")
        .checked(on)
        .label(name)
        .focusable(true)
        .w(205.0)
        .shrink()
        .min_w(0.0)
        .padding(5.0)
        .gap(7.0)
        .radius(13.0)
        .border(1.5, if on { l.ring } else { Color::TRANSPARENT })
        .hover_fill(l.soft)
        .focus_ring(2.0, 0.0, l.ring)
        .on_press(move |s: &mut State| s.dress(pick))
        .child(picture)
        .child(
            row()
                .w_full()
                .px(4.0)
                .pb(2.0)
                .gap(6.0)
                .center_y()
                .child(text(name).font(if on { STRONG } else { NAME }).color(l.text).truncate().grow(1.0).shrink())
                .children(on.then(|| icon(&art::CHECK, 13.0).color(l.text))),
        )
}

fn small_window(at: usize) -> El {
    let (side, sheet) = sample(at);
    let bar = |wide: f32, ink: Color| el().w(wide).h(4.0).radius(2.0).fill(ink);
    row()
        .grow(1.0)
        .h_full()
        .fill(side.canvas)
        .child(
            col()
                .w(34.0)
                .h_full()
                .px(7.0)
                .pt(11.0)
                .gap(6.0)
                .child(bar(18.0, side.text.alpha(0.75)))
                .child(bar(14.0, side.quiet.alpha(0.6)))
                .child(bar(17.0, side.quiet.alpha(0.6))),
        )
        .child(
            row().grow(1.0).h_full().py(5.0).pr(5.0).child(
                col()
                    .grow(1.0)
                    .h_full()
                    .radius(5.0)
                    .fill(sheet.sheet)
                    .border(1.0, side.line)
                    .px(8.0)
                    .pt(8.0)
                    .gap(6.0)
                    .child(row().w_full().justify_end().child(el().w(26.0).h(9.0).radius(4.0).fill(sheet.said)))
                    .child(bar(34.0, sheet.text.alpha(0.8)))
                    .child(bar(22.0, sheet.quiet.alpha(0.6)))
                    .child(el().w(12.0).h(5.0).radius(2.5).fill(sheet.strong)),
            ),
        )
}

fn agents(s: &State, l: &Look) -> Option<El> {
    let known = s.agents.as_ref().filter(|all| all.len() > 1)?;
    let last = picked("agent-last".into(), None, "The one I used last".into(), None, s.saved.agent.is_none(), l)
        .on_press(|s: &mut State| s.pick_agent(None));
    let rest = known.iter().map(|agent| {
        let (on, pick) = (s.saved.agent.as_ref() == Some(agent), agent.clone());
        let logo = row().size(20.0, 20.0).center().child(agents::logo(agent, 18.0, l));
        picked(format!("agent-{agent}"), Some(logo), agents::name(agent), None, on, l)
            .on_press(move |s: &mut State| s.pick_agent(Some(pick.clone())))
    });
    Some(list(std::iter::once(last).chain(rest).collect(), l).role("radiogroup").label("Agent"))
}

fn access(s: &State, l: &Look) -> El {
    let rows = ACCESS.iter().map(|(id, name, about)| {
        picked(format!("access-{id}"), None, (*name).into(), Some((*about).into()), s.saved.access == *id, l)
            .on_press(move |s: &mut State| s.pick_access(id))
    });
    list(rows.collect(), l).role("radiogroup").label("Permissions")
}

fn picked(key: String, picture: Option<El>, name: String, about: Option<String>, on: bool, l: &Look) -> El {
    choice(key, picture, name, about, l).role("radio").checked(on).child(if on {
        icon(&art::CHECK, 16.0).color(l.text)
    } else {
        el().size(16.0, 16.0)
    })
}

fn switches(s: &State, l: &Look) -> El {
    let rows = SWITCHES.iter().enumerate().map(|(at, (_, name, about))| {
        switch(format!("switch-{at}"), name, about, s.saved.on[at], l).on_press(move |s: &mut State| s.flip(at))
    });
    list(rows.collect(), l)
}

fn switch(key: String, name: &'static str, about: &'static str, on: bool, l: &Look) -> El {
    let knob = el().size(16.0, 16.0).radius(8.0).fill(if on { l.on_strong } else { l.sheet });
    let track = row().w(34.0).h(20.0).px(2.0).center_y().radius(10.0);
    let track = if on { track.justify_end().fill(l.strong) } else { track.fill(l.quiet.alpha(0.45)) };
    choice(key, None, name.into(), Some(about.into()), l).role("switch").checked(on).child(track.child(knob))
}

fn shortcuts(l: &Look) -> El {
    let rows = KEYS.iter().map(|(does, keys)| {
        let first = (!keys.starts_with("Alt")).then_some(if cfg!(target_os = "macos") { "⌘" } else { "Ctrl" });
        let caps = first.into_iter().chain(keys.split(' ')).map(|key| {
            let key =
                if cfg!(target_os = "macos") { key.replace("Shift", "⇧").replace("Alt", "⌥") } else { key.into() };
            row()
                .h(20.0)
                .min_w(20.0)
                .px(6.0)
                .center()
                .radius(5.0)
                .fill(l.soft)
                .child(text(key).font(SMALL).color(l.quiet))
        });
        row()
            .w_full()
            .h(38.0)
            .px(14.0)
            .gap(4.0)
            .center_y()
            .child(text(*does).font(NAME).color(l.text).truncate().grow(1.0).shrink())
            .children(caps)
    });
    list(rows.collect(), l)
}

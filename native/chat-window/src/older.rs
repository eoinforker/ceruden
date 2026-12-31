//! Every chat had on this computer, in Ceruden or in the agents themselves, ready to carry on.

use crate::agents;
use crate::art;
use crate::look::{Look, sheet};
use crate::request::{change, uuid};
use crate::settings::{Page, page, page_head};
use crate::setup::{same_path, time, title};
use crate::state::{Asked, CREATE, State, plainly};
use crate::view::{NAME, SMALL, STRONG, age, middle, plain, spinner};
use rune::{El, ScrollSpec, TextEdit, Tx, col, el, icon, row, text, text_input};
use serde_json::{Value, json};
use std::borrow::Cow;
use std::cell::{Ref, RefCell};

const LOOK_AT: usize = 500;
const TALL: f32 = 52.0;

struct Old {
    /// The agent's own name for it.
    id: String,
    agent: String,
    title: String,
    place: String,
    under: String,
    at: f64,
    /// Ceruden's own chat, when it was one.
    session: Option<String>,
}

#[derive(Default)]
pub struct Older {
    pub wanted: TextEdit,
    chats: Option<Vec<Old>>,
    fits: RefCell<Option<(String, Vec<usize>)>>,
    /// How many are in folders that are not projects here.
    elsewhere: usize,
    /// The one being opened.
    opening: Option<String>,
}

impl State {
    pub fn show_older(&mut self, tx: &mut Tx) {
        if self.page == Some(Page::Older) {
            self.page = None;
            return;
        }
        self.menu = None;
        self.error = None;
        self.older.wanted.clear();
        self.page = Some(Page::Older);
        self.look_for_older();
        tx.focus("find-older", false)
    }

    pub fn look_for_older(&mut self) {
        self.ask("aiVault.listSessions", json!({ "limit": LOOK_AT }), Asked::Vault);
    }

    pub fn take_older(&mut self, answer: Result<Value, String>) {
        let found = match answer {
            Ok(found) => found,
            Err(words) => {
                self.older.chats.get_or_insert_default();
                self.error = Some(plainly(words));
                return;
            }
        };
        let all = found["sessions"].as_array().into_iter().flatten();
        // Chats made outside Ceruden can only be carried on for these two.
        let readable = |chat: &&Value| chat["agent"] == "claude" || chat["agent"] == "codex";
        let own = all.filter(|chat| {
            chat["subagent"].is_null() && (readable(chat) || chat["structuredSession"]["sessionId"].is_string())
        });
        self.older.elsewhere = 0;
        let mut chats = Vec::new();
        for chat in own {
            let Some(title) = title(chat) else { continue };
            let place =
                chat["cwd"].as_str().and_then(|cwd| self.places.iter().find(|place| same_path(place.folder(), cwd)));
            let Some(place) = place.filter(|place| !place.bot_home) else {
                self.older.elsewhere += 1;
                continue;
            };
            let words = |from: &Value| from.as_str().unwrap_or_default().to_string();
            chats.push(Old {
                id: words(&chat["sessionId"]),
                agent: words(&chat["agent"]),
                title,
                under: self.beneath(place),
                place: place.id.clone(),
                at: chat["updatedAt"].as_str().or(chat["modifiedAt"].as_str()).and_then(time).unwrap_or(0.0),
                session: chat["structuredSession"]["sessionId"].as_str().map(String::from),
            })
        }
        chats.sort_by(|a, b| b.at.total_cmp(&a.at));
        self.older.fits.take();
        self.older.chats = Some(chats)
    }

    /// Which ones fit the search, worked out once for each search.
    fn matching(&self) -> Ref<'_, Vec<usize>> {
        let wanted = self.older.wanted.text.trim().to_lowercase();
        if self.older.fits.borrow().as_ref().is_none_or(|(asked, _)| *asked != wanted) {
            let has = |old: &Old| {
                let (title, under) = (old.title.to_lowercase(), old.under.to_lowercase());
                wanted.split_whitespace().all(|word| title.contains(word) || under.contains(word))
            };
            let all = self.older.chats.iter().flatten().enumerate();
            let fits = all.filter(|(_, old)| has(old)).map(|(at, _)| at).collect();
            *self.older.fits.borrow_mut() = Some((wanted, fits))
        }
        Ref::map(self.older.fits.borrow(), |fits| &fits.as_ref().expect("just worked out").1)
    }

    fn older_at(&self, at: usize) -> Option<&Old> {
        let at = *self.matching().get(at)?;
        self.older.chats.as_ref()?.get(at)
    }

    fn open_older(&mut self, id: &str) {
        let Some(old) = self.older.chats.iter().flatten().find(|old| old.id == id) else { return };
        if self.older.opening.is_some() {
            return;
        }
        self.menu = None;
        if let Some(session) = old.session.clone() {
            if self.thread(&session).is_some() {
                self.page = None;
                self.open(session);
                return;
            }
            self.error = None;
            if self.ask("agentSession.reveal", json!({ "sessionId": session }), Asked::Revived(session)) {
                self.older.opening = Some(id.into())
            }
            return;
        }
        let session = uuid();
        let fields = json!({ "worktree": format!("id:{}", old.place), "agent": old.agent,
            "resumeFrom": { "providerSessionId": old.id } });
        let params = change(CREATE, &session, None, fields);
        self.error = None;
        if self.ask(CREATE, params, Asked::Revived(session)) {
            self.older.opening = Some(id.into())
        }
    }

    pub fn take_revived(&mut self, session: String, answer: Result<Value, String>, tx: &mut Tx) {
        self.older.opening = None;
        let refusal = match &answer {
            Ok(made) if made["ok"] == false => {
                Some(made["refusal"]["message"].as_str().unwrap_or("That chat could not be opened.").to_string())
            }
            Ok(_) => None,
            Err(words) => Some(words.clone()),
        };
        if let Some(words) = refusal {
            self.error = Some(plainly(words));
            return;
        }
        self.list();
        // Closing the page meanwhile leaves whatever is open alone.
        if self.page.take() == Some(Page::Older) {
            self.open(session);
            tx.focus("draft", false)
        }
    }

    pub fn older_offline(&mut self) {
        self.older.opening = None
    }
}

pub fn older(s: &State, inset: f32, l: &Look) -> El {
    let count = s.matching().len();
    let body = match &s.older.chats {
        None => col().w_full().grow(1.0).center().child(spinner(18.0, l.quiet)),
        Some(_) if count > 0 => rows(count),
        Some(all) if all.is_empty() => middle("No older chats in your projects", l),
        Some(_) => middle("Nothing found", l),
    };
    page("older", "Older chats")
        .child(page_head(s, "Older chats", inset, l))
        .child(finder(s, l))
        .children(s.error.as_ref().map(|words| {
            text(words.clone()).key("not-opened").role("alert").font(NAME).color(l.bad).wrap().w_full().px(24.0).pb(8.0)
        }))
        .child(body)
        .children((s.older.elsewhere > 0).then(|| elsewhere(s.older.elsewhere, l)))
}

fn finder(s: &State, l: &Look) -> El {
    row().w_full().px(16.0).pb(10.0).child(
        row()
            .w_full()
            .h(34.0)
            .px(11.0)
            .gap(8.0)
            .center_y()
            .radius(9.0)
            .fill(l.soft)
            .child(icon(&art::SEARCH, 14.0).color(l.quiet))
            .child(
                text_input(&s.older.wanted, NAME)
                    .key("find-older")
                    .label("Search older chats")
                    .placeholder("Search older chats", l.quiet)
                    .color(l.text)
                    .caret(l.text, l.ring)
                    .grow(1.0)
                    .on_edit(|s: &mut State| &mut s.older.wanted)
                    .on_submit(|s: &mut State, _: &mut Tx| {
                        if let Some(id) = s.older_at(0).map(|old| old.id.clone()) {
                            s.open_older(&id)
                        }
                    }),
            ),
    )
}

fn rows(count: usize) -> El {
    let rows = col().key("older-rows").w_full().virtual_rows(
        count,
        TALL,
        |s: &State, at| Cow::Owned(s.older_at(at).map_or_else(String::new, |old| old.id.clone())),
        |s: &State, at| s.older_at(at).map_or_else(el, |old| one(s, old, &sheet())),
    );
    col()
        .key("older-list")
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .scroll(ScrollSpec::default())
        .child(col().w_full().px(8.0).pb(12.0).child(rows))
}

fn one(s: &State, old: &Old, l: &Look) -> El {
    let id = old.id.clone();
    let opening = s.older.opening.as_ref() == Some(&old.id);
    row()
        .role("button")
        .label(old.title.clone())
        .focusable(true)
        .w_full()
        .h(TALL)
        .px(12.0)
        .gap(12.0)
        .center_y()
        .radius(9.0)
        .hover_fill(l.soft)
        .focus_ring(2.0, -2.0, l.ring)
        .on_press(move |s: &mut State| s.open_older(&id))
        .child(agents::logo(&old.agent, 18.0, l))
        .child(
            col()
                .grow(1.0)
                .min_w(0.0)
                .gap(1.0)
                .child(text(old.title.clone()).font(STRONG).color(l.text).truncate())
                .child(text(old.under.clone()).font(SMALL).color(l.quiet).truncate()),
        )
        .child(if opening { spinner(14.0, l.busy) } else { text(age(old.at, false)).font(SMALL).color(l.quiet) })
}

fn elsewhere(count: usize, l: &Look) -> El {
    let words = if count == 1 {
        "1 more is in a folder you have not added".into()
    } else {
        format!("{count} more are in folders you have not added")
    };
    row()
        .w_full()
        .h(44.0)
        .px(20.0)
        .gap(8.0)
        .center_y()
        .child(text(words).font(SMALL).color(l.quiet).truncate().grow(1.0).shrink())
        .child(plain("add-older", "Add a project", l).on_press(|s: &mut State| {
            s.page = None;
            s.set_up(true)
        }))
}

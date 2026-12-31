//! The left side: search, bots, projects and the work in them, and the strip along the bottom.

use crate::agents;
use crate::art;
use crate::bots::{HOME, chat_picture};
use crate::engine::{FAILED, NOT_RUNNING};
use crate::look::{Look, QUICK, THEMES, side};
use crate::menu::Menu;
use crate::people::{Bot, Meter, Place, Project};
use crate::request::now;
use crate::review::File;
use crate::start;
use crate::state::{Doing, Panel, State, Thread, at_once};
use crate::talk::counts;
use crate::view::{HEADING, NAME, SMALL, STRONG, age, plain, small_button, spinner, style};
use rune::{Color, El, Icon, ScrollSpec, Tx, col, el, icon, row, text, text_input};
use std::collections::HashMap;

pub const WIDE: f32 = 280.0;
/// How many chats a piece of work lists before "Show all".
const FEW: usize = 4;
const RECENT: usize = 40;
const DONE: &str = "done-threads";
/// In thousandths of a second.
const DAY: f64 = 86_400_000.0;

pub fn sidebar(s: &State, inset: f32) -> El {
    let l = &side();
    let mut list = col().key("list").w_full().px(8.0).pb(12.0).gap(2.0);
    let wanted = s.search.text.trim();
    let wanted: std::borrow::Cow<'_, str> =
        if wanted.is_empty() { std::borrow::Cow::Borrowed("") } else { std::borrow::Cow::Owned(wanted.to_lowercase()) };
    list = if s.flat { flat(s, &wanted, list, l) } else { grouped(s, &wanted, list, l) };
    let mut side = col()
        .w(WIDE)
        .h_full()
        .child(top(s, inset, l))
        .child(
            col().w_full().px(8.0).gap(8.0).pb(8.0).child(search(s, l)).child(
                row()
                    .role("tablist")
                    .label("List")
                    .w_full()
                    .padding(2.0)
                    .radius(9.0)
                    .fill(l.hover.alpha(0.55))
                    .child(half(s, "Threads", true, l))
                    .child(half(s, "Projects", false, l)),
            ),
        )
        .child(list.scroll(ScrollSpec::default()).grow(1.0).min_h(0.0));
    if let Some(words) = s.trouble {
        side = side.child(
            text(words).key("trouble").role("status").font(SMALL).color(l.quiet).wrap().w_full().px(16.0).py(12.0),
        );
        side = side.children(start_here(words, l).map(|start| row().px(8.0).pb(12.0).child(start)))
    }
    side
}

pub fn start_here(words: &str, l: &Look) -> Option<El> {
    let says = if words == FAILED { "Try again" } else { "Start it here" };
    (matches!(words, NOT_RUNNING | FAILED) && start::can())
        .then(|| plain("start", says, l).on_press(|_: &mut State| start::want()))
}

fn top(s: &State, inset: f32, l: &Look) -> El {
    let step = |key: &'static str, label, picture, by: isize| {
        let can = s.can_go(by);
        small_button(key, label, picture, l).disabled(!can).opacity(if can { 1.0 } else { 0.4 }).on_press(
            move |s: &mut State, tx: &mut Tx| {
                s.go(by);
                at_once(tx)
            },
        )
    };
    row()
        .w_full()
        .h(36.0)
        .pl(if inset > 0.0 { inset + 10.0 } else { 10.0 })
        .pr(8.0)
        .gap(8.0)
        .center_y()
        .window_drag()
        .child(icon(&art::FOX, 17.0).color(l.text))
        .child(small_button("hide-list", "Hide the list", &art::PANEL, l).on_press(|s: &mut State| s.closed = true))
        .child(row().grow(1.0))
        .child(
            small_button("older", "Older chats", &art::CLOCK, l)
                .on_press(|s: &mut State, tx: &mut Tx| s.show_older(tx)),
        )
        .child(step("back", "Back", &art::BACK, -1))
        .child(step("on", "Forward", &art::ON, 1))
}

fn search(s: &State, l: &Look) -> El {
    let ground = l.hover;
    row()
        .w_full()
        .h(31.0)
        .px(9.0)
        .gap(8.0)
        .center_y()
        .radius(8.0)
        .fill(ground)
        .child(icon(&art::SEARCH, 14.0).color(l.quiet))
        .child(
            text_input(&s.search, NAME)
                .key("search")
                .label("Search")
                .placeholder("Search", l.quiet)
                .color(l.text)
                .caret(l.text, l.ring)
                .grow(1.0)
                .on_edit(|s: &mut State| &mut s.search),
        )
}

fn half(s: &State, name: &'static str, flat: bool, l: &Look) -> El {
    let on = s.flat == flat;
    let mut one = row()
        .key(name)
        .role("tab")
        .checked(on)
        .label(name)
        .focusable(true)
        .w((WIDE - 20.0) / 2.0)
        .h(26.0)
        .gap(6.0)
        .center()
        .radius(7.0)
        .focus_ring(2.0, 0.0, l.ring)
        .on_press(move |s: &mut State| s.flat = flat)
        .child(text(name).font(STRONG).color(if on { l.text } else { l.quiet }));
    if flat && s.threads.iter().any(|thread| thread.doing != Doing::Idle) {
        let needs = s.threads.iter().any(|thread| thread.doing == Doing::Needs);
        one = one.child(el().size(6.0, 6.0).radius(3.0).fill(if needs { l.ask } else { l.busy }))
    }
    if on { one.fill(l.raised).border(1.0, l.line) } else { one }
}

fn heading(words: &'static str, l: &Look) -> El {
    row().w_full().h(30.0).px(8.0).mt(6.0).center_y().child(text(words).font(STRONG).color(l.quiet).grow(1.0))
}

fn matches(wanted: &str, thread: &Thread, place: Option<&Place>, project: Option<&Project>) -> bool {
    wanted.is_empty()
        || [Some(&thread.name), Some(&thread.last), place.map(|place| &place.name), project.map(|one| &one.name)]
            .into_iter()
            .flatten()
            .any(|words| words.to_lowercase().contains(wanted))
}

fn grouped(s: &State, wanted: &str, mut list: El, l: &Look) -> El {
    let bots: Vec<&Bot> =
        s.bots.iter().filter(|bot| wanted.is_empty() || bot.name.to_lowercase().contains(wanted)).collect();
    if !bots.is_empty() {
        list = list.child(heading("Bots", l));
        for bot in bots {
            list = list.child(bot_row(s, bot, l))
        }
        list = list.child(el().w_full().h(1.0).mt(8.0).fill(l.line));
    }
    let mut work: HashMap<&str, Vec<&Thread>> = HashMap::new();
    for thread in &s.threads {
        work.entry(&thread.place).or_default().push(thread)
    }
    let mut titled = false;
    // The place Ceruden starts everyone with gives way to their own, unless it is in use.
    let chosen = !s.nothing_chosen();
    let spare = |place: &Place| {
        chosen
            && s.starter(place)
            && !work.contains_key(place.id.as_str())
            && s.fresh.as_ref().is_none_or(|fresh| fresh.place != place.id)
    };
    for project in &s.projects {
        let mut places: Vec<(&Place, Vec<&Thread>)> = s
            .places
            .iter()
            .filter(|place| place.project == project.id && !place.bot_home && !spare(place))
            .map(|place| {
                let threads = work.get(place.id.as_str()).cloned().unwrap_or_default();
                (place, threads.into_iter().filter(|one| matches(wanted, one, Some(place), Some(project))).collect())
            })
            .collect();
        places.sort_by(|a, b| {
            let newest = |threads: &Vec<&Thread>| threads.first().map_or(0.0, |thread| thread.at);
            newest(&b.1).total_cmp(&newest(&a.1))
        });
        if !wanted.is_empty() {
            places.retain(|(place, threads)| !threads.is_empty() || place.name.to_lowercase().contains(wanted))
        }
        if places.is_empty() {
            continue;
        }
        if !titled {
            list =
                list.child(heading("Projects", l).pr(4.0).child(
                    small_button("add", "Add a project", &art::PLUS, l).on_press(|s: &mut State| s.set_up(true)),
                ))
        }
        let start = places[0].0.id.clone();
        let none = s.starter(places[0].0);
        list = list.child(
            row()
                .key(format!("project-{}", project.id))
                .w_full()
                .h(32.0)
                .mt(if titled { 8.0 } else { 0.0 })
                .pl(6.0)
                .pr(4.0)
                .gap(7.0)
                .center_y()
                .child(art::folder(&project.front, &project.color))
                .child(
                    text(if none { "No project".into() } else { project.name.clone() })
                        .font(style(13.0, 600.0, 18.0))
                        .color(l.text)
                        .truncate()
                        .grow(1.0)
                        .shrink(),
                )
                .child(small_button("new", "New chat here", &art::PLUS, l).on_press(
                    move |s: &mut State, tx: &mut Tx| {
                        s.start(start.clone());
                        at_once(tx)
                    },
                )),
        );
        titled = true;
        for (place, threads) in places {
            // Chats with no project have only themselves to be called by.
            if none && !threads.is_empty() {
                list = listed(s, list, "no-project".into(), &threads, l);
                continue;
            }
            list = list.child(work_row(s, place, project, &threads, l))
        }
    }
    if s.listed && !titled {
        if wanted.is_empty() {
            list = list
                .child(heading("Projects", l).pr(4.0).child(
                    small_button("add", "Add a project", &art::PLUS, l).on_press(|s: &mut State| s.set_up(true)),
                ))
                .child(text("No projects yet").font(NAME).color(l.quiet).px(8.0).py(12.0));
        } else {
            list = list.child(text("Nothing by that name").font(NAME).color(l.quiet).px(8.0).py(12.0))
        }
    }
    list
}

fn thread_rank(doing: Doing) -> u8 {
    match doing {
        Doing::Needs => 0,
        Doing::Failed => 1,
        Doing::Working => 2,
        Doing::Idle => 3,
    }
}

/// Steps to the previous or next chat in the visual order currently shown in the sidebar.
pub fn step_chat(s: &mut State, by: isize) {
    if !s.flat {
        return s.step(by);
    }
    let mut order: Vec<(u8, usize)> =
        s.threads.iter().enumerate().map(|(at, thread)| (thread_rank(thread.doing), at)).collect();
    order.sort_by_key(|(rank, _)| *rank);
    if order.is_empty() {
        return;
    }
    let cur = s.chat.as_ref().and_then(|chat| order.iter().position(|(_, at)| s.threads[*at].session == chat.session));
    let to = cur.map_or(0, |at| (at as isize + by).clamp(0, order.len() as isize - 1) as usize);
    let session = s.threads[order[to].1].session.clone();
    s.open(session);
}

/// What needs you first, then failed, then working, then the rest; those done with a while ago are folded away.
fn flat(s: &State, wanted: &str, mut list: El, l: &Look) -> El {
    let spot = |thread: &Thread| {
        let place = s.places.iter().find(|place| place.id == thread.place);
        (place, place.and_then(|place| s.projects.iter().find(|one| one.id == place.project)))
    };
    let mut all: Vec<&Thread> = s
        .threads
        .iter()
        .filter(|thread| {
            let (place, project) = spot(thread);
            matches(wanted, thread, place, project)
        })
        .collect();
    if all.is_empty() && s.listed {
        let words = if wanted.is_empty() { "No threads yet" } else { "Nothing by that name" };
        return list.child(text(words).font(NAME).color(l.quiet).px(8.0).py(12.0));
    }
    all.sort_by_key(|thread| thread_rank(thread.doing));
    let since = now() - DAY;
    let live = all.iter().filter(|thread| thread.doing != Doing::Idle).count();
    let (kept, done): (Vec<_>, Vec<_>) = all
        .into_iter()
        .enumerate()
        .partition(|(at, thread)| !wanted.is_empty() || *at < live + FEW || thread.at > since || is_open(s, thread));
    for (_, thread) in kept {
        list = list.child(flat_row(s, thread, spot(thread), l))
    }
    if done.is_empty() {
        return list;
    }
    let open = s.shown.contains(DONE);
    list = list.child(
        pressable(DONE.into(), format!("Done, {}", done.len()), false, l)
            .expanded(open)
            .h(32.0)
            .mt(6.0)
            .px(8.0)
            .gap(8.0)
            .center_y()
            .on_press(|s: &mut State| {
                if !s.shown.remove(DONE) {
                    s.shown.insert(DONE.into());
                }
            })
            .child(icon(&art::CHECK, 14.0).color(l.quiet))
            .child(text("Done").font(STRONG).color(l.quiet).grow(1.0))
            .child(text(done.len().to_string()).font(SMALL).color(l.quiet))
            .child(icon(if open { &art::DOWN } else { &art::CHEVRON }, 13.0).color(l.quiet)),
    );
    if !open {
        return list;
    }
    let every = s.shown.contains("threads");
    let more = done.len() > RECENT && !every;
    for (_, thread) in done.into_iter().take(if every { usize::MAX } else { RECENT }) {
        list = list.child(flat_row(s, thread, spot(thread), l))
    }
    if more {
        list = list.child(plain("all-threads", "Show all", l).on_press(|s: &mut State| {
            s.shown.insert("threads".into());
        }))
    }
    list
}

fn flat_row(s: &State, thread: &Thread, (place, project): (Option<&Place>, Option<&Project>), l: &Look) -> El {
    let bot = s.bot_at(&thread.place);
    let picture = match (bot, place, project) {
        (Some(bot), ..) => art::bot(&bot.avatar, bot.color.as_deref(), &bot.name, l),
        (_, Some(place), Some(project)) if !s.starter(place) => art::mark(place.glyph, &project.color, 32.0),
        _ => row().size(32.0, 32.0).center().child(agents::logo(&thread.agent, 18.0, l)),
    };
    let under = if thread.last.is_empty() {
        place.map_or(String::new(), |place| s.beneath(place))
    } else {
        thread.last.clone()
    };
    let name = bot.filter(|_| is_home(s, thread)).map_or_else(|| thread_name(s, thread), |bot| bot.name.clone());
    let one = two_lines(s, thread, name, picture, under, bot.is_none(), l);
    if thread.doing == Doing::Needs && !is_open(s, thread) { one.fill(l.ask.alpha(0.1)) } else { one }
}

fn thread_name(s: &State, thread: &Thread) -> String {
    if is_home(s, thread) {
        return HOME.into();
    }
    if agents::untitled(&thread.name) { "New chat".into() } else { thread.name.clone() }
}

fn is_home(s: &State, thread: &Thread) -> bool {
    s.bots.iter().any(|bot| bot.session == thread.session)
}

fn is_open(s: &State, thread: &Thread) -> bool {
    s.chat.as_ref().is_some_and(|chat| chat.session == thread.session)
}

fn state_dot(doing: Doing, l: &Look) -> Option<El> {
    let ink = match doing {
        Doing::Idle => return None,
        Doing::Working => l.busy,
        Doing::Needs => l.ask,
        Doing::Failed => l.bad,
    };
    let at = el().absolute(23.0, -2.0).size(11.0, 11.0).radius(6.0);
    Some(at.fill(l.canvas).child(el().absolute(1.5, 1.5).size(8.0, 8.0).radius(4.0).fill(ink)))
}

/// How a chat stands, at the end of its line.
fn standing(thread: &Thread, l: &Look) -> El {
    match thread.doing {
        Doing::Working => spinner(13.0, l.busy).label("Working"),
        Doing::Needs => text("Needs you").font(SMALL).color(l.ask),
        Doing::Failed => text("Failed").font(SMALL).color(l.bad),
        Doing::Idle => {
            text(if thread.at > 0.0 { age(thread.at, false) } else { String::new() }).font(SMALL).color(l.quiet)
        }
    }
}

fn pressable(key: String, label: String, picked: bool, l: &Look) -> El {
    let one =
        row().key(key).role("button").label(label).focusable(true).w_full().radius(10.0).focus_ring(2.0, 0.0, l.ring);
    if picked { one.fill(l.picked) } else { one.hover_fill(l.hover.alpha(0.6)) }
}

fn two_lines(s: &State, thread: &Thread, name: String, picture: El, under: String, logo: bool, l: &Look) -> El {
    let session = thread.session.clone();
    let second = (!under.is_empty()).then(|| {
        let line = row().w_full().h(18.0).gap(6.0).center_y();
        let line = if logo { line.child(agents::logo(&thread.agent, 12.0, l)) } else { line };
        line.child(text(under).font(NAME).color(l.quiet).truncate().grow(1.0).shrink())
    });
    pressable(format!("thread-{session}"), name.clone(), is_open(s, thread), l)
        .px(8.0)
        .py(8.0)
        .gap(10.0)
        .center_y()
        .on_press(move |s: &mut State, tx: &mut Tx| {
            s.open(session.clone());
            at_once(tx)
        })
        .child(el().size(32.0, 32.0).child(picture).children(state_dot(thread.doing, l)))
        .child(
            col()
                .grow(1.0)
                .min_w(0.0)
                .child(
                    row()
                        .w_full()
                        .h(18.0)
                        .gap(8.0)
                        .center_y()
                        .child(text(name).font(NAME).color(l.text).truncate().grow(1.0).shrink())
                        .child(standing(thread, l)),
                )
                .children(second),
        )
}

fn bot_row(s: &State, bot: &Bot, l: &Look) -> El {
    let threads: Vec<&Thread> = s.threads.iter().filter(|thread| thread.place == bot.home).collect();
    let picture = art::bot(&bot.avatar, bot.color.as_deref(), &bot.name, l);
    let doing = [Doing::Needs, Doing::Working].into_iter().find(|doing| threads.iter().any(|one| one.doing == *doing));
    let doing = if bot.needs { Some(Doing::Needs) } else { doing };
    let newest = threads.first();
    let end = match (doing, newest) {
        (Some(Doing::Needs), _) => text("Needs you").font(SMALL).color(l.ask),
        _ if bot.paused => text("Paused").font(SMALL).color(l.quiet),
        (_, Some(newest)) => standing(newest, l),
        _ => el(),
    };
    let last = newest.map(|thread| thread.last.clone()).filter(|last| !last.is_empty());
    let id = bot.id.clone();
    let on = threads.len() < 2 && threads.first().is_some_and(|thread| is_open(s, thread));
    let head = pressable(format!("bot-{}", bot.id), bot.name.clone(), on, l)
        .px(8.0)
        .py(8.0)
        .gap(10.0)
        .center_y()
        .on_press(move |s: &mut State, tx: &mut Tx| s.open_bot(&id, None, tx))
        .child(el().size(32.0, 32.0).child(picture).children(doing.and_then(|doing| state_dot(doing, l))))
        .child(
            col()
                .grow(1.0)
                .min_w(0.0)
                .child(
                    row()
                        .w_full()
                        .h(18.0)
                        .gap(8.0)
                        .center_y()
                        .child(text(bot.name.clone()).font(NAME).color(l.text).truncate().grow(1.0).shrink())
                        .child(end),
                )
                .children(last.map(|last| text(last).font(NAME).color(l.quiet).truncate())),
        );
    let whole = col().key(format!("bot-with-chats-{}", bot.id)).w_full().child(head);
    if threads.len() < 2 { whole } else { listed(s, whole, format!("bot-{}", bot.id), &threads, l) }
}

fn work_row(s: &State, place: &Place, project: &Project, threads: &[&Thread], l: &Look) -> El {
    let picture = || art::mark(place.glyph, &project.color, 32.0);
    let name = if place.name.is_empty() { place.branch.clone() } else { place.name.clone() };
    let Some(newest) = threads.first() else {
        let name = if s.starter(place) { "New chat".into() } else { name };
        let start = place.id.clone();
        let here = s.fresh.as_ref().is_some_and(|fresh| fresh.place == place.id);
        return pressable(format!("place-{}", place.id), name.clone(), here, l)
            .px(8.0)
            .py(8.0)
            .gap(10.0)
            .center_y()
            .on_press(move |s: &mut State, tx: &mut Tx| {
                s.start(start.clone());
                at_once(tx)
            })
            .child(picture())
            .child(text(name).font(NAME).color(l.quiet).truncate().grow(1.0).shrink());
    };
    if threads.len() == 1 {
        let under = if newest.last.is_empty() { thread_name(s, newest) } else { newest.last.clone() };
        return two_lines(s, newest, name, picture(), under, true, l);
    }
    let key = format!("place-{}", place.id);
    let toggled = key.clone();
    let doing = [Doing::Needs, Doing::Working].into_iter().find(|doing| threads.iter().any(|one| one.doing == *doing));
    let mut agents: Vec<&str> = threads.iter().map(|thread| thread.agent.as_str()).collect();
    agents.sort_unstable();
    agents.dedup();
    let session = newest.session.clone();
    let whole = col().key(format!("work-{}", place.id)).w_full().child(
        pressable(key, name.clone(), false, l)
            .px(8.0)
            .py(8.0)
            .gap(10.0)
            .center_y()
            .on_press(move |s: &mut State, tx: &mut Tx| {
                s.open(session.clone());
                at_once(tx)
            })
            .child(el().size(32.0, 32.0).child(picture()).children(doing.and_then(|doing| state_dot(doing, l))))
            .child(
                col()
                    .grow(1.0)
                    .min_w(0.0)
                    .child(
                        row()
                            .w_full()
                            .h(18.0)
                            .gap(8.0)
                            .center_y()
                            .child(text(name).font(NAME).color(l.text).truncate().grow(1.0).shrink())
                            .child(standing(newest, l)),
                    )
                    .child(
                        row()
                            .h(18.0)
                            .gap(5.0)
                            .center_y()
                            .children(agents.into_iter().map(|agent| agents::logo(agent, 12.0, l)))
                            .child(text(format!("{} chats", threads.len())).font(NAME).color(l.quiet)),
                    ),
            ),
    );
    listed(s, whole, toggled, threads, l)
}

/// The chats under their work or bot, a few at a time.
fn listed(s: &State, mut whole: El, key: String, threads: &[&Thread], l: &Look) -> El {
    let all = s.shown.contains(&key);
    for (at, thread) in threads.iter().enumerate() {
        if at < FEW || all || is_open(s, thread) {
            whole = whole.child(one_line(s, thread, l))
        }
    }
    if threads.len() > FEW {
        let more_key = format!("more-{key}");
        whole = whole.child(row().pl(42.0).child(
            plain(&more_key, if all { "Show fewer" } else { "Show all" }, l).on_press(move |s: &mut State| {
                if !s.shown.remove(&key) {
                    s.shown.insert(key.clone());
                }
            }),
        ))
    }
    whole
}

fn one_line(s: &State, thread: &Thread, l: &Look) -> El {
    let session = thread.session.clone();
    let name = thread_name(s, thread);
    pressable(format!("thread-{session}"), name.clone(), is_open(s, thread), l)
        .h(30.0)
        .pl(50.0)
        .pr(8.0)
        .gap(7.0)
        .center_y()
        .on_press(move |s: &mut State, tx: &mut Tx| {
            s.open(session.clone());
            at_once(tx)
        })
        .child(if s.bot_at(&thread.place).is_some() {
            chat_picture(is_home(s, thread), l)
        } else {
            agents::logo(&thread.agent, 13.0, l)
        })
        .child(text(name).font(NAME).color(l.text).truncate().grow(1.0).shrink())
        .child(standing(thread, l))
}

/// Along the bottom: what is used of each plan, and the themes.
pub fn strip(s: &State) -> El {
    let l = &side();
    let mut line = row().w_full().h(26.0).px(14.0).gap(16.0).center_y();
    if !s.meters.is_empty() {
        line = line.child(text("Used").font(SMALL).color(l.quiet))
    }
    for meter in s.meters.iter().take(3) {
        line = line.child(used(meter, l))
    }
    let mut themes = row().role("radiogroup").label("Theme").focus_group().gap(2.0).center_y();
    for (at, theme) in THEMES.iter().enumerate().take(QUICK) {
        let on = s.theme == Some(at);
        let edge = if theme.dark { 0x67c6ff } else { 0x0a6496 };
        let dot = el().size(11.0, 11.0).radius(6.0).border(1.0, rune::Color::srgb(edge));
        let (night, day) = (rune::Color::srgb(0x131b20), rune::Color::srgb(0xf0ede6));
        let dot = match theme.id {
            "split" => {
                dot.linear_gradient(std::f32::consts::FRAC_PI_2, [(0.0, night), (0.5, night), (0.5, day), (1.0, day)])
            }
            _ => dot.fill(if theme.dark { night } else { day }),
        };
        let one = row()
            .key(theme.id)
            .role("radio")
            .checked(on)
            .label(theme.name)
            .help(theme.name)
            .focusable(true)
            .size(20.0, 20.0)
            .center()
            .radius(10.0)
            .focus_ring(2.0, 0.0, l.ring)
            .on_press(move |s: &mut State| s.dress(Some(at)))
            .child(dot);
        themes = themes.child(if on { one.border(1.5, l.ring) } else { one })
    }
    let more = small_button("themes", "More themes", &art::UPWARD, l)
        .expanded(s.menu == Some(Menu::Themes))
        .on_press(|s: &mut State| s.menu = Some(Menu::Themes));
    let tune = small_button("settings-button", "Settings", &art::TUNE, l)
        .size(20.0, 20.0)
        .on_press(|s: &mut State| s.show_settings());
    let full = start::has_full().then(|| {
        small_button("full", "Open full Ceruden", &art::EXPAND, l)
            .size(20.0, 20.0)
            .on_press(|s: &mut State| s.open_full(&[]))
    });
    line.child(row().grow(1.0))
        .children(crate::update::button(s, l))
        .child(themes.child(more))
        .child(tune)
        .children(full)
}

fn used(meter: &Meter, l: &Look) -> El {
    let most = meter.windows.iter().map(|(used, _)| *used).fold(0.0, f64::max).clamp(0.0, 100.0);
    let ink = if most >= 100.0 {
        l.bad
    } else if most >= 80.0 {
        l.ask
    } else {
        l.quiet
    };
    let first = meter.windows[0].0.clamp(0.0, 100.0) as f32 / 100.0;
    let words: Vec<String> = meter
        .windows
        .iter()
        .map(|(used, resets)| {
            let left = resets.map(|at| format!(" {}", until(at))).unwrap_or_default();
            format!("{}%{left}", used.round())
        })
        .collect();
    let told: Vec<String> = meter
        .windows
        .iter()
        .map(|(used, resets)| {
            let again = resets.map(|at| format!(", starts again in {}", until(at))).unwrap_or_default();
            format!("{}% used{again}", used.round())
        })
        .collect();
    let told = format!("{} plan: {}", agents::name(&meter.agent), told.join("; "));
    row()
        .key(format!("used-{}", meter.agent))
        .label(told.clone())
        .help(told)
        .gap(7.0)
        .center_y()
        .child(agents::logo(&meter.agent, 13.0, l))
        .child(el().size(30.0, 5.0).radius(3.0).fill(l.picked).child(el().h(5.0).w(30.0 * first).radius(3.0).fill(ink)))
        .child(text(words.join(" · ")).font(SMALL).color(l.text))
}

pub fn until(at: f64) -> String {
    let minutes = ((at - crate::request::now()) / 60_000.0).max(0.0) as u64;
    match minutes {
        0..60 => format!("{minutes}m"),
        60..1440 => format!("{}h {}m", minutes / 60, minutes % 60),
        _ => format!("{}d {}h", minutes / 1440, minutes % 1440 / 60),
    }
}

/// A top line that also brings a hidden list back.
pub fn show_list(s: &State, line: El, inset: f32, l: &Look) -> El {
    if !s.closed {
        return line;
    }
    line.pl(if inset > 0.0 { inset + 10.0 } else { 8.0 })
        .child(small_button("show-list", "Show the list", &art::PANEL, l).on_press(|s: &mut State| s.closed = false))
}

/// The open work's chats as tabs, above the chat itself.
pub fn tabs(s: &State, inset: f32, l: &Look) -> El {
    let mut line = show_list(s, row().w_full().h(40.0).px(8.0).gap(4.0).center_y().window_drag(), inset, l);
    let here = s.here().unwrap_or_default().to_string();
    let open = s.chat.as_ref().and_then(|chat| s.thread(&chat.session));
    let mut shown: Vec<&Thread> =
        s.threads.iter().filter(|thread| thread.place == here).take(if s.panel.is_some() { 2 } else { 3 }).collect();
    if let Some(open) = open.filter(|open| !shown.iter().any(|one| one.session == open.session)) {
        shown.truncate(shown.len().saturating_sub(1).max(1));
        shown.insert(0, open)
    }
    for thread in shown {
        line = line.child(tab(s, thread, l))
    }
    if s.fresh.is_some() {
        line = line.child(
            row()
                .h(28.0)
                .px(12.0)
                .center_y()
                .radius(9.0)
                .fill(l.soft)
                .child(text("New chat").font(STRONG).color(l.text)),
        )
    }
    let add = small_button("new-chat", "New chat", &art::PLUS, l).on_press(|s: &mut State, tx: &mut Tx| {
        if let Some(place) = s.here().map(String::from) {
            s.start(place);
            at_once(tx)
        }
    });
    line = line.child(if s.bot_opening() { row().size(24.0, 24.0).center().child(spinner(14.0, l.busy)) } else { add });
    line = line.child(el().grow(1.0));
    if s.can_leave() {
        line = line.child(leave(s, l))
    }
    if s.bot_here().is_some() {
        line = line.child(showing(s, Panel::Bot, "Bot", &art::SPARK, l))
    }
    line.child(terminal(s, l))
        .child(showing(s, Panel::Files, "Files", &art::FOLDER, l))
        .child(showing(s, Panel::Browser, "Browser", &art::GLOBE, l))
        .child(changed(s, l))
}

fn leave(s: &State, l: &Look) -> El {
    if s.moving {
        return row().size(28.0, 28.0).center().child(spinner(14.0, l.busy));
    }
    small_button("leave", "Continue in its own workspace", &art::BRANCH, l).on_press(|s: &mut State, tx: &mut Tx| {
        s.leave_for_own_place();
        tx.focus("draft", false)
    })
}

/// Opens the changes, and says how many lines are waiting.
fn changed(s: &State, l: &Look) -> El {
    // All of the branch is not news: only what is not committed is counted here.
    let files = s.review.files.as_deref().filter(|_| !s.review.whole).unwrap_or_default();
    let sum = |pick: fn(&File) -> usize| files.iter().map(pick).sum::<usize>();
    showing(s, Panel::Changes, "Changes", &art::CHANGES, l).child(counts(
        sum(|file| file.added),
        sum(|file| file.removed),
        l,
    ))
}

fn showing(s: &State, panel: Panel, label: &'static str, picture: &'static Icon, l: &Look) -> El {
    switch(s.panel == Some(panel), label, picture, l).on_press(move |s: &mut State| s.toggle(panel))
}

fn terminal(s: &State, l: &Look) -> El {
    switch(s.shells.shown, "Terminal", &art::SHELL, l).on_press(|s: &mut State, tx: &mut Tx| s.toggle_shells(tx))
}

/// Opens or closes something beside or below the chat.
fn switch(on: bool, label: &'static str, picture: &'static Icon, l: &Look) -> El {
    row()
        .key(format!("show-{label}"))
        .role("button")
        .label(label)
        .help(label)
        .expanded(on)
        .focusable(true)
        .h(28.0)
        .px(8.0)
        .gap(6.0)
        .center_y()
        .radius(9.0)
        .fill(if on { l.soft } else { Color::TRANSPARENT })
        .hover_fill(l.soft)
        .focus_ring(2.0, 0.0, l.ring)
        .child(icon(picture, 14.0).color(l.quiet))
}

fn tab(s: &State, thread: &Thread, l: &Look) -> El {
    let (on, session, name) = (is_open(s, thread), thread.session.clone(), thread_name(s, thread));
    let one = row()
        .key(format!("tab-{session}"))
        .role("tab")
        .checked(on)
        .label(name.clone())
        .focusable(true)
        .h(28.0)
        .px(10.0)
        .gap(7.0)
        .max_w(210.0)
        .shrink()
        .min_w(104.0)
        .center_y()
        .radius(9.0)
        .focus_ring(2.0, 0.0, l.ring)
        .on_press(move |s: &mut State, tx: &mut Tx| {
            s.open(session.clone());
            at_once(tx)
        })
        .child(if thread.doing == Doing::Working {
            spinner(13.0, l.busy)
        } else {
            agents::logo(&thread.agent, 13.0, l)
        })
        .child(text(name).font(NAME).color(if on { l.text } else { l.quiet }).truncate().shrink());
    if on { one.fill(l.soft) } else { one.hover_fill(l.soft.alpha(0.6)) }
}

/// A new chat: where it runs.
pub fn fresh(s: &State, l: &Look) -> El {
    let Some(fresh) = &s.fresh else { return el() };
    let place = s.places.iter().find(|place| place.id == fresh.place);
    let project = place.and_then(|place| s.projects.iter().find(|one| one.id == place.project));
    let mut about = col().center().gap(12.0);
    if let (Some(place), Some(project)) = (place, project) {
        about = about.child(art::mark(place.glyph, &project.color, 52.0))
    }
    let words = match (place, project) {
        (Some(place), _) if s.starter(place) => "Ask about anything. Pick a project below if it needs one.".into(),
        (Some(place), Some(project)) if place.name != project.name => format!("{} in {}", place.name, project.name),
        (Some(place), _) => place.name.clone(),
        _ => String::new(),
    };
    about = about.child(
        col()
            .center()
            .gap(4.0)
            .child(text("What should we build?").font(HEADING).color(l.text))
            .child(text(words).font(NAME).color(l.quiet)),
    );
    col().w_full().grow(1.0).center().child(about)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thread(session: &str, doing: Doing, at: f64) -> Thread {
        Thread {
            session: session.into(),
            place: "p1".into(),
            name: session.into(),
            agent: "claude".into(),
            doing,
            at,
            last: String::new(),
        }
    }

    #[test]
    fn flat_stepping_follows_needs_failed_working_idle_order() {
        let mut state = State::default();
        state.flat = true;
        // Chronological order in state.threads: idle newest, then working, failed, needs oldest.
        state.threads = vec![
            thread("idle", Doing::Idle, 40.0),
            thread("working", Doing::Working, 30.0),
            thread("failed", Doing::Failed, 20.0),
            thread("needs", Doing::Needs, 10.0),
        ];
        step_chat(&mut state, 1);
        assert_eq!(state.chat.as_ref().map(|c| c.session.as_str()), Some("needs"));
        step_chat(&mut state, 1);
        assert_eq!(state.chat.as_ref().map(|c| c.session.as_str()), Some("failed"));
        step_chat(&mut state, 1);
        assert_eq!(state.chat.as_ref().map(|c| c.session.as_str()), Some("working"));
        step_chat(&mut state, 1);
        assert_eq!(state.chat.as_ref().map(|c| c.session.as_str()), Some("idle"));
        step_chat(&mut state, -1);
        assert_eq!(state.chat.as_ref().map(|c| c.session.as_str()), Some("working"));
    }
}

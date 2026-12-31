//! One chat: what was said, what was done, and what needs an answer.

use crate::art;
use crate::attached::{Message, bubble, shown};
use crate::chat::{Ask, Block, Change, Chat, Tool};
use crate::files::{slashed, within};
use crate::look::{Look, sheet};
use crate::prose::{Mark, Piece};
use crate::start;
use crate::state::{Asked, State};
use crate::tint;
use crate::view::{BODY, CODE, HEADING, NAME, SMALL, STRONG, age, middle, plain, reading, small_button, spinner};
use rune::{Color, El, Link, ScrollSpec, Span, Tx, col, el, icon, rich, row, text};
use std::borrow::Cow;
use std::cell::RefCell;
use std::time::{Duration, Instant};

const COPIED_FOR: Duration = Duration::from_millis(1500);
const TOOL_LINES: usize = 200;

thread_local! {
    static COPIED: RefCell<Option<(String, Instant)>> = const { RefCell::new(None) };
}

fn mark_copied(key: String, tx: &mut Tx) {
    COPIED.with_borrow_mut(|slot| *slot = Some((key, Instant::now() + COPIED_FOR)));
    tx.wake_after(COPIED_FOR);
}

fn is_copied(key: &str) -> bool {
    COPIED.with_borrow_mut(|slot| {
        if slot.as_ref().is_some_and(|(_, until)| Instant::now() >= *until) {
            *slot = None;
        }
        slot.as_ref().is_some_and(|(held, _)| held == key)
    })
}

pub fn history(s: &State, chat: &Chat, l: &Look) -> El {
    if !chat.loaded {
        return middle("", l);
    }
    let rows = col()
        .key("rows")
        .w_full()
        .virtual_rows(
            chat.rows.len(),
            48.0,
            |s: &State, i| {
                s.chat
                    .as_ref()
                    .and_then(|chat| chat.rows.get(i))
                    .map_or(Cow::Borrowed(""), |row| Cow::Borrowed(row.key.as_str()))
            },
            |s: &State, i| built(s, i).unwrap_or_else(el),
        )
        .virtual_rows_version(chat.version);
    let mut list = col().w_full().pt(24.0).pb(16.0);
    if chat.older.is_some() {
        let control = if chat.reading {
            row()
                .h(28.0)
                .gap(8.0)
                .center_y()
                .child(spinner(13.0, l.quiet))
                .child(text("Loading earlier messages…").font(NAME).color(l.quiet))
        } else {
            plain("older", "Show earlier messages", l).on_press(|s: &mut State| s.older())
        };
        list = list.child(row().w_full().justify_center().pb(12.0).child(control));
    }
    list = list.child(rows);
    for (at, said) in chat.queued.iter().enumerate() {
        list = list.child(waiting(format!("queued-{at}"), said, "Queued", l))
    }
    for (at, sending) in s.sending().filter(|sending| !sending.said.is_empty()).enumerate() {
        list = list.child(waiting(format!("sending-{at}"), &sending.said, "Sending", l))
    }
    if chat.working && chat.waiting() {
        list = list.child(
            reading(
                row()
                    .gap(8.0)
                    .center_y()
                    .child(spinner(14.0, l.busy))
                    .child(text("Working…").font(NAME).color(l.quiet)),
            )
            .pt(4.0),
        );
    }
    col()
        .key(format!("history-{}", chat.session))
        .role("log")
        .label("Messages")
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .scroll(ScrollSpec::stick_bottom())
        .child(list)
}

/// A new chat's first message, before the engine has made the chat.
pub fn starting(s: &State, l: &Look) -> El {
    let none = Message::default();
    let said = s.sending().next().map_or(&none, |sending| &sending.said);
    col().w_full().grow(1.0).pt(24.0).child(waiting("first".into(), said, "Sending", l).pt(16.0))
}

fn waiting(key: String, said: &Message, state: &'static str, l: &Look) -> El {
    reading(
        col()
            .w_full()
            .gap(4.0)
            .child(bubble(said, l).opacity(0.7))
            .child(row().w_full().justify_end().child(text(state).font(SMALL).color(l.quiet))),
    )
    .key(key)
}

fn built(s: &State, i: usize) -> Option<El> {
    let chat = s.chat.as_ref()?;
    let (here, l) = (chat.rows.get(i)?, sheet());
    Some(match chat.block(here)? {
        Block::Said(said) => reading(bubble(said, &l)).pt(16.0).pb(10.0),
        Block::Pictures(paths) => reading(shown(paths, &l)),
        Block::Told { who, about, text } => reading(opened(s, &here.key, who, about, text, None, &l)).pt(16.0).pb(6.0),
        Block::Prose(piece @ Piece::Words { depth: 1.., .. }) => reading(prose(&here.key, piece, &l)).py(2.0),
        Block::Prose(piece) => reading(prose(&here.key, piece, &l)),
        Block::Thought(words) => reading(opened(s, &here.key, "Thought", "", words, None, &l)),
        Block::Tool { state, name, about, output } => {
            reading(opened(s, &here.key, name, &near(s, about), output, Some(*state), &l))
        }
        Block::Note { text: words, error } => reading(
            text(words.clone()).font(NAME).color(if *error { l.bad } else { l.quiet }).selectable(true).wrap().w_full(),
        ),
        Block::Ask(ask) => reading(card(s, ask, &near(s, &ask.detail), &l)),
        Block::Worked { seconds, steps } => reading(worked(chat, &here.item, *seconds, *steps, &l)).pt(8.0).pb(6.0),
        Block::Changed(files) => reading(changed(files, &l)).pt(8.0),
        Block::Done(at) => reading(done(&here.item, *at, &l)).pt(2.0).pb(10.0),
    })
}

/// Paths inside the open work, without the folder they all share.
fn near<'a>(s: &State, words: &'a str) -> Cow<'a, str> {
    match s.here().and_then(|here| here.split_once("::")) {
        Some((_, folder)) => within(folder, words),
        None => Cow::Borrowed(words),
    }
}

fn prose(key: &str, piece: &Piece, l: &Look) -> El {
    match piece {
        Piece::Rule => el().w_full().h(1.0).my(6.0).fill(l.line),
        Piece::Code(language, code) => code_box(key, language, code, code, None, l),
        Piece::Words { text: words, marks, heading, depth, marker, quote } => {
            let font = if *heading { HEADING } else { BODY };
            let mut links = Vec::new();
            let spans: Vec<Span> = marks
                .iter()
                .map(|(from, to, mark)| {
                    let span = Span::new(*from, *to);
                    match mark {
                        Mark::Bold => span.weight(600.0),
                        Mark::Italic => Span { italic: true, ..span },
                        Mark::Code => Span { mono: true, size: Some(12.5), bg: Some(l.inline), bg_pad: 2.0, ..span },
                        Mark::Link(url) => {
                            links.push(Link::new(*from..*to, url.clone()));
                            Span { color: Some(l.link), underline: Some(l.link), ..span }
                        }
                    }
                })
                .collect();
            let words = rich(words.clone(), spans).font(font).color(if *quote { l.quiet } else { l.text });
            let words = links
                .into_iter()
                .fold(words, El::link)
                .on_link(|_: &mut State, url: &str, tx: &mut Tx| {
                    if url.starts_with("https://") || url.starts_with("http://") {
                        tx.open_url(url).ok();
                    }
                })
                .selectable(true)
                .wrap()
                .grow(1.0)
                .min_w(0.0);
            let mut line = row().w_full().pl(depth.saturating_sub(1) as f32 * 20.0);
            if *heading {
                line = line.pt(8.0)
            }
            if *quote {
                line = line.pl(12.0).border_sides([0.0, 0.0, 0.0, 2.0], l.line)
            }
            if *depth > 0 {
                line = line.child(text(marker.clone()).font(font).color(l.quiet).w(22.0))
            }
            line.child(words)
        }
    }
}

fn code_box(key: &str, language: &str, shown: &str, full: &str, footer: Option<String>, l: &Look) -> El {
    let copied = full.to_string();
    let tag = format!("code-{key}");
    let done = is_copied(&tag);
    let body = col()
        .key("code")
        .grow(1.0)
        .min_w(0.0)
        .child(
            row().w_full().scroll_x().px(14.0).py(12.0).child(
                text(shown.to_string())
                    .font(CODE)
                    .spans(tint::spans(language, shown))
                    .color(l.text)
                    .selectable(true)
                    .nowrap(),
            ),
        )
        .children(footer.map(|note| text(note).font(SMALL).color(l.quiet).px(14.0).pb(10.0)));
    row().w_full().radius(10.0).border(1.0, l.line).fill(l.code).child(body).child(col().pt(6.0).pr(6.0).child(
        plain("copy", if done { "Copied" } else { "Copy" }, l).on_press(move |_: &mut State, tx: &mut Tx| {
            tx.copy(copied.clone());
            mark_copied(tag.clone(), tx);
        }),
    ))
}

fn diff_box(key: &str, patch: &str, l: &Look) -> El {
    let lines: Vec<&str> = patch.lines().collect();
    let total = lines.len();
    let copied = patch.to_string();
    let tag = format!("diff-{key}");
    let done = is_copied(&tag);
    let mut rows = col().w_full().py(8.0);
    for raw in lines.iter().take(TOOL_LINES) {
        let (ink, fill) = if raw.starts_with('+') && !raw.starts_with("+++") {
            (l.text, l.added.alpha(if l.dark { 0.16 } else { 0.1 }))
        } else if raw.starts_with('-') && !raw.starts_with("---") {
            (l.text, l.removed.alpha(if l.dark { 0.16 } else { 0.1 }))
        } else if raw.starts_with("@@") {
            (l.quiet, Color::TRANSPARENT)
        } else {
            (l.text, Color::TRANSPARENT)
        };
        rows = rows.child(
            row()
                .w_full()
                .min_h(19.0)
                .px(12.0)
                .fill(fill)
                .child(text((*raw).to_string()).font(CODE).color(ink).selectable(true).nowrap()),
        );
    }
    if total > TOOL_LINES {
        rows = rows.child(
            text(format!("Showing first {TOOL_LINES} of {total} lines")).font(SMALL).color(l.quiet).px(12.0).pt(6.0),
        );
    }
    row()
        .w_full()
        .radius(10.0)
        .border(1.0, l.line)
        .fill(l.code)
        .child(row().key("diff").grow(1.0).min_w(0.0).scroll_x().child(rows))
        .child(col().pt(6.0).pr(6.0).child(plain("copy", if done { "Copied" } else { "Copy" }, l).on_press(
            move |_: &mut State, tx: &mut Tx| {
                tx.copy(copied.clone());
                mark_copied(tag.clone(), tx);
            },
        )))
}

/// A line that opens to show what is behind it.
fn opened(s: &State, key: &str, name: &str, about: &str, inside: &str, state: Option<Tool>, l: &Look) -> El {
    let (open, toggled, can) = (s.shown.contains(key), key.to_string(), !inside.is_empty());
    let mark = match state {
        Some(Tool::Running) => spinner(14.0, l.busy),
        Some(Tool::Failed) => icon(&art::CROSS, 14.0).color(l.bad),
        Some(Tool::Done) => icon(&art::CHECK, 14.0).color(l.quiet),
        None => icon(&art::CHEVRON, 14.0).color(l.quiet).rotate(if open { std::f32::consts::FRAC_PI_2 } else { 0.0 }),
    };
    let label = match state {
        Some(Tool::Running) => format!("{name}, running"),
        Some(Tool::Failed) => format!("{name}, failed"),
        _ => name.to_string(),
    };
    let mut head = row()
        .key("open")
        .w_full()
        .h(28.0)
        .px(6.0)
        .gap(8.0)
        .center_y()
        .radius(8.0)
        .child(mark)
        .child(text(name.to_string()).font(STRONG).color(l.text))
        .child(text(about.to_string()).font(NAME).color(l.quiet).truncate().grow(1.0).shrink());
    if can {
        head = head
            .role("button")
            .label(label)
            .expanded(open)
            .focusable(true)
            .hover_fill(l.soft)
            .focus_ring(2.0, 0.0, l.ring)
            .on_press(move |s: &mut State| {
                if !s.shown.remove(&toggled) {
                    s.shown.insert(toggled.clone());
                }
            });
    }
    let mut whole = col().w_full().gap(4.0).child(head);
    if open && state.is_none() {
        whole =
            whole.child(text(inside.to_string()).font(NAME).color(l.quiet).selectable(true).wrap().w_full().px(28.0));
    } else if open && name == "Edited" {
        whole = whole.child(diff_box(key, inside, l));
    } else if open {
        let total = inside.lines().count();
        let short: String = inside.lines().take(TOOL_LINES).collect::<Vec<_>>().join("\n");
        let note = (total > TOOL_LINES).then(|| format!("Showing first {TOOL_LINES} of {total} lines"));
        whole = whole.child(code_box(key, "", &short, inside, note, l));
    }
    whole
}

fn card(s: &State, ask: &Ask, detail: &str, l: &Look) -> El {
    if !ask.open {
        return text(format!("{} Answered.", ask.title)).font(NAME).color(l.quiet).wrap().w_full();
    }
    let mut card = col()
        .w_full()
        .gap(10.0)
        .padding(14.0)
        .radius(14.0)
        .border(1.0, l.edge)
        .fill(l.raised)
        .child(text(ask.title.clone()).font(STRONG).color(l.text).wrap().w_full());
    if !detail.is_empty() {
        card = card.child(
            text(detail.to_string())
                .font(CODE)
                .color(l.text)
                .selectable(true)
                .wrap()
                .w_full()
                .padding(10.0)
                .radius(8.0)
                .fill(l.soft),
        );
    }
    if ask.options.is_empty() {
        if start::has_full() {
            return card.child(
                row()
                    .w_full()
                    .gap(10.0)
                    .center_y()
                    .child(
                        text("This question has more options in the full window.").font(NAME).color(l.quiet).grow(1.0),
                    )
                    .child(
                        plain("open-full-ask", "Open full Ceruden", l)
                            .border(1.0, l.line)
                            .on_press(|s: &mut State| s.open_full(&[])),
                    ),
            );
        }
        return card.child(text("Open Ceruden to answer this one.").font(NAME).color(l.quiet));
    }
    let answering = s.asked.values().any(|asked| {
        matches!(asked, Asked::Said(sending) if sending.said.is_empty() && sending.session == s.chat.as_ref().map_or("", |chat| chat.session.as_str()))
    });
    let busy = answering || s.line.is_none();
    let mut picks = row().flex_wrap().center_y().gap(8.0);
    for (at, (id, label)) in ask.options.iter().enumerate() {
        let (item, revision, id, question, approval) =
            (ask.item.clone(), ask.revision, id.clone(), ask.question.clone(), ask.approval);
        let first = at == 0 && approval;
        let pick = row()
            .key(format!("pick-{at}"))
            .role("button")
            .focusable(true)
            .disabled(busy)
            .opacity(if busy { 0.55 } else { 1.0 })
            .h(32.0)
            .px(14.0)
            .center()
            .radius(8.0)
            .focus_ring(2.0, 1.0, l.ring)
            .on_press(move |s: &mut State| s.answer(&item, revision, &id, question.as_deref(), approval))
            .child(text(label.clone()).font(STRONG).color(if first { l.on_strong } else { l.text }));
        picks = picks.child(if first { pick.fill(l.strong) } else { pick.border(1.0, l.line).hover_fill(l.soft) });
    }
    if answering {
        picks = picks.child(spinner(14.0, l.busy));
    }
    card.child(picks)
}

/// "Worked for 12s": opens to the steps a finished turn took.
fn worked(chat: &Chat, turn: &str, seconds: u64, steps: bool, l: &Look) -> El {
    let words = match seconds {
        0 => "Worked".into(),
        1..60 => format!("Worked for {seconds}s"),
        _ => format!("Worked for {}m {}s", seconds / 60, seconds % 60),
    };
    let (open, turn) = (chat.is_open(turn), turn.to_string());
    let mut line = row().h(26.0).gap(4.0).center_y().child(text(words.clone()).font(BODY).color(l.quiet));
    if steps {
        line = line
            .key("worked")
            .role("button")
            .label(words)
            .expanded(open)
            .focusable(true)
            .radius(6.0)
            .focus_ring(2.0, 2.0, l.ring)
            .hover_group()
            .on_press(move |s: &mut State| {
                if let Some(chat) = &mut s.chat {
                    chat.toggle(&turn)
                }
            })
            .child(icon(&art::CHEVRON, 14.0).color(l.quiet).rotate(if open {
                std::f32::consts::FRAC_PI_2
            } else {
                0.0
            }));
    }
    row().w_full().child(line)
}

pub fn counts(added: usize, removed: usize, l: &Look) -> El {
    let part =
        |sign: char, count: usize, ink| (count > 0).then(|| text(format!("{sign}{count}")).font(SMALL).color(ink));
    row().gap(5.0).children(part('+', added, l.added)).children(part('-', removed, l.removed))
}

fn changed(files: &[Change], l: &Look) -> El {
    let sum = |pick: fn(&Change) -> usize| files.iter().map(pick).sum::<usize>();
    let head = if files.len() == 1 { "1 changed file".into() } else { format!("{} changed files", files.len()) };
    let mut card = col().w_full().px(14.0).py(10.0).radius(12.0).border(1.0, l.line).child(
        row().h(26.0).gap(8.0).center_y().child(text(head).font(NAME).color(l.text)).child(counts(
            sum(|file| file.added),
            sum(|file| file.removed),
            l,
        )),
    );
    for file in files.iter().take(12) {
        let whole = slashed(&file.path);
        let (folder, name) = whole.rsplit_once('/').unwrap_or(("", &whole));
        let folder: Vec<&str> = folder.rsplit('/').take(2).filter(|part| !part.is_empty()).collect();
        let folder = folder.into_iter().rev().map(|part| format!("{part}/")).collect::<String>();
        let path = file.path.clone();
        card = card.child(
            row()
                .key(format!("changed-{}", file.path))
                .role("button")
                .label(format!("Show changes in {name}"))
                .focusable(true)
                .w_full()
                .h(26.0)
                .gap(8.0)
                .center_y()
                .radius(6.0)
                .hover_fill(l.soft)
                .focus_ring(2.0, 0.0, l.ring)
                .on_press(move |s: &mut State| s.review_file(&path))
                .child(icon(&art::FILE, 14.0).color(l.quiet))
                .child(text(name.to_string()).font(CODE).color(l.text).truncate())
                .child(text(folder).font(CODE).color(l.quiet).truncate().grow(1.0).shrink())
                .child(counts(file.added, file.removed, l)),
        );
    }
    if files.len() > 12 {
        card = card.child(text(format!("and {} more", files.len() - 12)).font(SMALL).color(l.quiet).py(4.0))
    }
    card
}

fn done(turn: &str, at: f64, l: &Look) -> El {
    let turn = turn.to_string();
    let tag = format!("reply-{turn}");
    let copied = is_copied(&tag);
    let picture = if copied { &art::CHECK } else { &art::COPY };
    row()
        .w_full()
        .gap(6.0)
        .center_y()
        .ml(-5.0)
        .child(small_button("copy-reply", if copied { "Copied" } else { "Copy" }, picture, l).on_press(
            move |s: &mut State, tx: &mut Tx| {
                if let Some(chat) = &s.chat {
                    tx.copy(chat.reply(&turn));
                    mark_copied(tag.clone(), tx);
                }
            },
        ))
        .child(text(if at > 0.0 { age(at, true) } else { String::new() }).font(SMALL).color(l.quiet))
}

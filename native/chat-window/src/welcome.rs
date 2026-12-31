//! What first-run setup looks like: one question on the left, one of the bots at work on the right.

use crate::agents;
use crate::art::{self, arrive};
use crate::engine::STARTING;
use crate::look::Look;
use crate::setup::{Found, FreeStarter, Naming, Setup, Step};
use crate::sidebar::start_here;
use crate::state::State;
use crate::view::{BODY, NAME, SMALL, STRONG, age, spinner, style};
use rune::tok::TextStyle;
use rune::{Cx, El, Icon, ScrollSpec, TextEdit, Tx, col, el, icon, row, text, text_input};
use std::cmp::Ordering;

const TITLE: TextStyle = style(30.0, 600.0, 36.0);
const WIDE: f32 = 512.0;
/// Below this there is only room for the question.
const BOTH: f32 = 900.0;
const INSTALL: &str = "https://code.claude.com/docs/en/setup";
const INSTALL_CODEX: &str = "https://developers.openai.com/codex/cli";
const INSTALL_GEMINI: &str = "https://github.com/google-gemini/gemini-cli";

pub fn welcome(s: &State, cx: &Cx<State>, l: &Look) -> El {
    let Some(setup) = &s.setup else { return el() };
    let (wide, tall) = cx.window_size();
    let art = if wide >= BOTH { (wide * 0.46).round() } else { 0.0 };
    let (title, about) = words(setup);
    let question = match setup.step {
        Step::Project => project(s, setup, l),
        Step::Helper => helper(s, setup, l),
        Step::Task => task(s, setup, l),
    };
    let mut page = col().key("page").w_full().gap(28.0).child(
        col().w_full().gap(20.0).children(if setup.adding { None } else { Some(progress(s, setup, l)) }).child(
            col()
                .w_full()
                .gap(6.0)
                .child(text(title).role("heading").font(TITLE).color(l.text).wrap())
                .child(text(about).font(BODY).color(l.quiet).wrap()),
        ),
    );
    page = page.child(el().key(format!("step-{}", setup.step as u8)).w_full().transition(arrive(8.0)).child(question));
    if let Some(words) = s.error.as_deref().or(s.trouble.filter(|why| *why != STARTING)) {
        page = page.child(text(words.to_string()).key("error").role("alert").font(NAME).color(l.bad).wrap().w_full())
    }
    page = page.children(s.trouble.and_then(|words| start_here(words, l)).map(|start| row().child(start)));
    page = page.child(footer(s, setup, l));
    let left = col()
        .w(wide - art)
        .h_full()
        .child(
            row()
                .w_full()
                .h(44.0)
                .pl(cx.titlebar_inset() + 24.0)
                .center_y()
                .window_drag()
                .child(icon(&art::FOX, 22.0).color(l.text)),
        )
        .child(col().key("question").w_full().scroll(ScrollSpec::default()).grow(1.0).min_h(0.0).child(
            col().w_full().min_h(tall - 44.0).center().px(32.0).py(24.0).child(col().w_full().max_w(WIDE).child(page)),
        ));
    let scene = if setup.adding { 3 } else { setup.step as usize };
    row()
        .key("setup")
        .w_full()
        .h_full()
        .fill(l.sheet)
        .child(left)
        .children((art > 0.0).then(|| art::SCENES[scene].draw(art, tall)))
}

fn words(setup: &Setup) -> (&'static str, &'static str) {
    match setup.step {
        Step::Project if setup.adding => ("Add a project", "Your agents work in this folder."),
        Step::Project => {
            ("What are you working on?", "Your agents work in this folder. You see every change before it ships.")
        }
        Step::Helper => ("Who should help first?", "It does the work and shows you what it changed."),
        Step::Task => {
            ("What should it do first?", "Send this one or write your own. It gets going when you press Start.")
        }
    }
}

fn progress(s: &State, setup: &Setup, l: &Look) -> El {
    let steps = setup.steps(s.agents.as_ref().map_or(0, Vec::len));
    let at = steps.iter().position(|step| *step == setup.step).unwrap_or(0);
    let mut bars = row().gap(8.0);
    for (nth, step) in steps.iter().copied().enumerate() {
        let shown = match nth.cmp(&at) {
            Ordering::Less => 0.5,
            Ordering::Equal => 1.0,
            Ordering::Greater => 0.15,
        };
        bars = bars.child(
            row()
                .key(format!("bar-{nth}"))
                .role("button")
                .label(format!("Step {} of {}", nth + 1, steps.len()))
                .h(12.0)
                .center_y()
                .disabled(nth >= at || setup.busy)
                .focusable(nth < at)
                .on_press(move |s: &mut State| {
                    if let Some(setup) = &mut s.setup {
                        setup.step = step
                    }
                })
                .child(el().size(if nth == at { 40.0 } else { 24.0 }, 4.0).radius(2.0).fill(l.text.alpha(shown))),
        )
    }
    bars
}

/// Rows sharing one outline.
pub fn list(rows: Vec<El>, l: &Look) -> El {
    let mut all = col().w_full().radius(12.0).border(1.0, l.line).fill(l.raised).clip_rounded(12.0);
    for (nth, one) in rows.into_iter().enumerate() {
        if nth > 0 {
            all = all.child(el().w_full().h(1.0).fill(l.line))
        }
        all = all.child(one)
    }
    all
}

pub fn choice(key: String, picture: Option<El>, name: String, detail: Option<String>, l: &Look) -> El {
    row()
        .key(key)
        .role("button")
        .label(name.clone())
        .focusable(true)
        .w_full()
        .px(14.0)
        .py(12.0)
        .gap(12.0)
        .center_y()
        .hover_fill(l.soft.alpha(0.6))
        .focus_ring(2.0, -2.0, l.ring)
        .children(picture)
        .child(
            col()
                .grow(1.0)
                .min_w(0.0)
                .gap(1.0)
                .child(text(name).font(STRONG).color(l.text).truncate())
                .children(detail.map(|detail| text(detail).font(SMALL).color(l.quiet).truncate())),
        )
}

fn tile(picture: &'static Icon, l: &Look) -> El {
    row().size(36.0, 36.0).center().radius(9.0).fill(l.soft).child(icon(picture, 16.0).color(l.text))
}

/// Key, picture, name, what it is, and what it does.
type Way = (&'static str, &'static Icon, &'static str, &'static str, fn(&mut State, &mut Tx));

fn project(s: &State, setup: &Setup, l: &Look) -> El {
    if let Some(naming) = setup.naming.filter(|naming| *naming == Naming::Link || setup.adding) {
        return named(setup, naming, l);
    }
    let Some(found) = &setup.found else {
        if s.trouble.is_some_and(|why| why != STARTING) {
            return el();
        }
        return list(
            vec![
                row()
                    .role("status")
                    .w_full()
                    .h(196.0)
                    .center()
                    .gap(8.0)
                    .child(spinner(16.0, l.quiet))
                    .child(text("Looking for projects you’ve worked on…").font(NAME).color(l.quiet)),
            ],
            l,
        );
    };
    let next = || icon(&art::CHEVRON, 16.0).color(l.quiet);
    let ready = !setup.busy && s.trouble.is_none();
    let ways: [Way; 3] = [
        ("folder", &art::FOLDER, "Open a folder", "A repo or any folder on this computer", |s, tx| s.pick_folder(tx)),
        ("link", &art::BRANCH, "Clone a link", "From GitHub, or anywhere else git reaches", |s, tx| {
            s.error = None;
            if let Some(setup) = &mut s.setup {
                (setup.naming, setup.typed) = (Some(Naming::Link), TextEdit::default());
                tx.focus("typed", false)
            }
        }),
        (
            "nothing",
            &art::COMPASS,
            "Start from nothing",
            "Try it in an empty folder and add your project later",
            |s, tx| {
                s.start_from_nothing();
                tx.focus("typed", false)
            },
        ),
    ];
    let starter =
        (!setup.adding && s.agents.as_ref().is_some_and(Vec::is_empty)).then(|| free_starter_banner(s, setup, l));
    if found.is_empty() {
        let rows = ways.map(|(key, picture, name, about, go)| {
            choice(key.into(), Some(tile(picture, l)), name.into(), Some(about.into()), l)
                .disabled(!ready)
                .on_press(go)
                .child(if setup.busy { spinner(16.0, l.quiet) } else { next() })
        });
        return col().w_full().gap(14.0).child(list(rows.into(), l)).children(starter);
    }
    let rows = found.iter().map(|one| known(one, l).disabled(!ready).child(next())).collect();
    let mut buttons = row().w_full().gap(8.0);
    for (key, picture, name, _, go) in ways {
        buttons = buttons.child(button(key, name, Some(picture), false, l).disabled(!ready).on_press(go))
    }
    col().key("found").w_full().gap(16.0).child(list(rows, l)).child(buttons).children(starter).child(if setup.busy {
        row().gap(8.0).center_y().child(spinner(14.0, l.quiet)).child(text("Adding it…").font(SMALL).color(l.quiet))
    } else {
        text("Found in your agents’ history on this computer. It stays here.").font(SMALL).color(l.quiet)
    })
}

fn known(one: &Found, l: &Look) -> El {
    let detail = [Some(age(one.at, true)), one.last.clone()].into_iter().flatten().collect::<Vec<_>>().join(" · ");
    let (path, last) = (one.path.clone(), one.last.clone());
    choice(format!("found-{}", one.path), Some(tile(&art::FOLDER, l)), one.name.clone(), Some(detail), l)
        .on_press(move |s: &mut State| s.add(path.clone(), last.clone()))
        .children(one.agents.iter().take(3).map(|agent| agents::logo(agent, 16.0, l)))
}

pub fn field(edit: &TextEdit, key: &'static str, label: &'static str, hint: &'static str, l: &Look) -> El {
    text_input(edit, BODY)
        .key(key)
        .label(label)
        .placeholder(hint, l.quiet)
        .color(l.text)
        .caret(l.text, l.ring)
        .w_full()
        .px(14.0)
        .py(10.0)
        .radius(10.0)
        .border(1.0, if edit.focused { l.ring.alpha(0.6) } else { l.edge })
        .fill(l.raised)
}

fn typed(s: &mut State) -> Option<&mut TextEdit> {
    s.setup.as_mut().map(|setup| &mut setup.typed)
}

fn named(setup: &Setup, naming: Naming, l: &Look) -> El {
    let link = naming == Naming::Link;
    let (label, hint) = if link { ("Link", "https://github.com/you/project") } else { ("Name", "my-project") };
    let ready = !setup.busy && !setup.typed.text.trim().is_empty();
    col()
        .key("named")
        .w_full()
        .gap(16.0)
        .child(
            field(&setup.typed, "typed", label, hint, l)
                .on_edit_opt(typed)
                .on_submit(|s: &mut State, _: &mut Tx| s.add_typed()),
        )
        .child(
            row()
                .gap(8.0)
                .center_y()
                .child(
                    button("add-typed", if link { "Clone" } else { "Create" }, None, true, l)
                        .disabled(!ready)
                        .on_press(|s: &mut State| s.add_typed()),
                )
                .child(button("other-way", "Another way", None, false, l).disabled(setup.busy).on_press(
                    |s: &mut State| {
                        s.error = None;
                        if let Some(setup) = &mut s.setup {
                            setup.naming = None
                        }
                    },
                ))
                .children(setup.busy.then(|| spinner(14.0, l.quiet))),
        )
}

fn free_starter_banner(s: &State, setup: &Setup, l: &Look) -> El {
    let ready = !setup.busy && s.trouble.is_none();
    let mut card = col()
        .key("free-starter-banner")
        .w_full()
        .padding(14.0)
        .gap(10.0)
        .radius(12.0)
        .border(1.0, l.line)
        .fill(l.soft.alpha(0.5));
    match &setup.free_starter {
        FreeStarter::SettingUp => card
            .child(
                row()
                    .role("status")
                    .gap(8.0)
                    .center_y()
                    .child(spinner(15.0, l.text))
                    .child(text("Setting up OpenCode free starter (no account needed)…").font(STRONG).color(l.text)),
            )
            .child(
                text("Downloading OpenCode once (~15–30s). No account or API key required.")
                    .font(SMALL)
                    .color(l.quiet)
                    .wrap(),
            ),
        FreeStarter::Idle | FreeStarter::Failed(_) => {
            card = card.child(
                text("No coding agent ready yet? Jump straight in free with OpenCode Zen — no account or API key needed.")
                    .font(NAME)
                    .color(l.text)
                    .wrap(),
            );
            if let FreeStarter::Failed(words) = &setup.free_starter {
                card = card
                    .child(text(words.clone()).key("free-starter-error").role("alert").font(SMALL).color(l.bad).wrap());
            }
            let primary = if matches!(setup.free_starter, FreeStarter::Failed(_)) {
                "Try again"
            } else {
                "Start free (no account)"
            };
            card.child(
                row().flex_wrap().gap(8.0).child(
                    button("start-free-quick", primary, None, true, l)
                        .disabled(!ready)
                        .on_press(|s: &mut State| s.start_free_starter()),
                ),
            )
        }
    }
}

fn helper(s: &State, setup: &Setup, l: &Look) -> El {
    let Some(agents) = &s.agents else {
        return row()
            .role("status")
            .gap(8.0)
            .center_y()
            .child(spinner(16.0, l.quiet))
            .child(text("Looking for the agents you have…").font(NAME).color(l.quiet));
    };
    if agents.is_empty() {
        let ready = !setup.busy && s.trouble.is_none();
        let mut card = col().w_full().padding(14.0).gap(12.0).radius(12.0).border(1.0, l.line).fill(l.soft.alpha(0.5));
        if matches!(setup.free_starter, FreeStarter::SettingUp) {
            return card
                .child(row().role("status").gap(8.0).center_y().child(spinner(16.0, l.text)).child(
                    text("Setting up OpenCode free starter (no account needed)…").font(STRONG).color(l.text).wrap(),
                ))
                .child(
                    text("Downloading OpenCode once (~15–30s). You’ll land straight in the composer ready to chat.")
                        .font(SMALL)
                        .color(l.quiet)
                        .wrap(),
                );
        }
        card = card.child(
            text("No agent here yet. Start chatting free right now with OpenCode Zen (no account needed), or sign in to Claude Code, Codex, or Gemini.")
                .font(NAME)
                .color(l.text)
                .wrap(),
        );
        if let FreeStarter::Failed(words) = &setup.free_starter {
            card =
                card.child(text(words.clone()).key("free-starter-error").role("alert").font(NAME).color(l.bad).wrap());
        }
        let primary =
            if matches!(setup.free_starter, FreeStarter::Failed(_)) { "Try again" } else { "Start free (no account)" };
        return card.child(
            row()
                .flex_wrap()
                .gap(8.0)
                .child(
                    button("start-free", primary, None, true, l)
                        .disabled(!ready)
                        .on_press(|s: &mut State| s.start_free_starter()),
                )
                .child(button("install-claude", "Sign in to Claude Code", None, false, l).disabled(!ready).on_press(
                    |s: &mut State, tx: &mut Tx| {
                        if tx.open_url(INSTALL).is_err() {
                            s.error = Some(format!("Open {INSTALL} in your browser."))
                        }
                    },
                ))
                .child(button("install-codex", "Sign in to Codex", None, false, l).disabled(!ready).on_press(
                    |s: &mut State, tx: &mut Tx| {
                        if tx.open_url(INSTALL_CODEX).is_err() {
                            s.error = Some(format!("Open {INSTALL_CODEX} in your browser."))
                        }
                    },
                ))
                .child(button("install-gemini", "Sign in to Gemini", None, false, l).disabled(!ready).on_press(
                    |s: &mut State, tx: &mut Tx| {
                        if tx.open_url(INSTALL_GEMINI).is_err() {
                            s.error = Some(format!("Open {INSTALL_GEMINI} in your browser."))
                        }
                    },
                ))
                .child(
                    button("again", "Check again", None, false, l)
                        .disabled(!ready)
                        .on_press(|s: &mut State| s.look_for_agents(true)),
                ),
        );
    }
    let rows = agents.iter().map(|agent| {
        let (on, pick) = (*agent == s.helper, agent.clone());
        let about = match agent.as_str() {
            "claude" => "Anthropic’s coding agent",
            "codex" => "OpenAI’s coding agent",
            "opencode" => "Open-source coding agent (free starter available)",
            _ => "Already on this computer",
        };
        let logo = row().size(36.0, 36.0).center().child(agents::logo(agent, 22.0, l));
        let one = choice(format!("helper-{agent}"), Some(logo), agents::name(agent), Some(about.into()), l)
            .role("radio")
            .checked(on)
            .on_press(move |s: &mut State| s.helper = pick.clone())
            .children(on.then(|| icon(&art::CHECK, 16.0).color(l.text)));
        if on { one.fill(l.soft) } else { one }
    });
    col().w_full().gap(14.0).child(list(rows.collect(), l).role("radiogroup").label("Agent")).children(asks(s, l))
}

fn asks(s: &State, l: &Look) -> Option<El> {
    s.asks_first.then(|| text("It asks before it runs commands or changes files.").font(NAME).color(l.quiet).wrap())
}

fn task(s: &State, setup: &Setup, l: &Look) -> El {
    let ideas = setup.ideas().into_iter().filter(|idea| *idea != setup.task.text).take(3);
    let rows = ideas.enumerate().map(|(nth, idea)| {
        let pick = idea.clone();
        choice(format!("idea-{nth}"), None, idea, None, l)
            .on_press(move |s: &mut State, tx: &mut Tx| {
                if let Some(setup) = &mut s.setup {
                    setup.task = TextEdit::new(pick.clone())
                }
                tx.focus("task", false)
            })
            .child(icon(&art::TAKE, 15.0).color(l.quiet))
    });
    let runs = row()
        .gap(6.0)
        .center_y()
        .child(text("Runs on").font(NAME).color(l.quiet))
        .child(agents::logo(&s.helper, 14.0, l))
        .child(text(agents::name(&s.helper)).font(STRONG).color(l.text));
    col()
        .w_full()
        .gap(18.0)
        .child(
            field(&setup.task, "task", "First task", "Describe a task", l)
                .min_h(96.0)
                .max_h(220.0)
                .on_edit_opt(|s: &mut State| s.setup.as_mut().map(|setup| &mut setup.task))
                .on_submit(|s: &mut State, _: &mut Tx| s.onward()),
        )
        .child(
            col()
                .w_full()
                .gap(8.0)
                .child(text("Or start with").font(style(12.0, 500.0, 16.0)).color(l.quiet))
                .child(list(rows.collect(), l)),
        )
        .children((!s.helper.is_empty()).then(|| col().gap(2.0).child(runs).children(asks(s, l))))
}

pub fn button(
    key: &'static str,
    words: impl Into<String>,
    picture: Option<&'static Icon>,
    strong: bool,
    l: &Look,
) -> El {
    let (words, ink) = (words.into(), if strong { l.on_strong } else { l.text });
    let whole = row()
        .key(key)
        .role("button")
        .label(words.clone())
        .focusable(true)
        .h(34.0)
        .px(13.0)
        .gap(7.0)
        .center()
        .radius(9.0)
        .focus_ring(2.0, 1.0, l.ring)
        .children(picture.map(|picture| icon(picture, 15.0).color(ink)))
        .child(text(words).font(STRONG).color(ink));
    if strong { whole.fill(l.strong) } else { whole.border(1.0, l.line).hover_fill(l.soft) }
}

fn footer(s: &State, setup: &Setup, l: &Look) -> El {
    let free = !setup.busy;
    let quiet = |key, words| button(key, words, None, false, l).border(0.0, l.line).disabled(!free);
    let mut line = row().w_full().gap(8.0).center_y();
    if setup.step != Step::Project {
        line = line.child(quiet("back-step", "Back").on_press(|s: &mut State| {
            if let Some(setup) = &mut s.setup {
                setup.step = if setup.step == Step::Task && s.agents.as_ref().is_none_or(|all| all.len() != 1) {
                    Step::Helper
                } else {
                    Step::Project
                }
            }
        }))
    }
    let later = if setup.adding { "Cancel" } else { "Set up later" };
    line = line.child(row().grow(1.0)).child(quiet("later", later).on_press(|s: &mut State, tx: &mut Tx| {
        s.set_up_later();
        s.settle();
        tx.focus("draft", false)
    }));
    let can = free && s.trouble.is_none() && !s.helper.is_empty();
    match setup.step {
        Step::Project => line,
        Step::Helper => line.child(
            button("go", "Continue", None, true, l).disabled(!can).opacity(if can { 1.0 } else { 0.5 }).on_press(
                |s: &mut State, tx: &mut Tx| {
                    s.onward();
                    tx.focus("task", true)
                },
            ),
        ),
        Step::Task => {
            let can = can && !setup.task.text.trim().is_empty();
            line.child(
                button("go", "Start", None, true, l)
                    .disabled(!can)
                    .opacity(if can { 1.0 } else { 0.5 })
                    .on_press(|s: &mut State| s.onward()),
            )
        }
    }
}

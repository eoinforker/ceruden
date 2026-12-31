//! The panel beside the chat that finds, shows and edits files.

use crate::art;
use crate::files::{Files, LINE, Leaf, Opened};
use crate::look::{Look, sheet};
use crate::state::State;
use crate::tint;
use crate::view::{CODE, NAME, SMALL, STRONG, middle, panel, panel_head, plain, small_button, spinner};
use crate::welcome::button;
use rune::{Color, El, ScrollSpec, Tx, col, el, icon, row, text, text_input};
use std::borrow::Cow;

pub fn files(s: &State, l: &Look) -> El {
    let whole = panel("files", "Files");
    match &s.files.file {
        Some(file) => {
            whole.child(opened_head(file, l)).children(trouble(file, l)).child(inside(file, s.files.version, l))
        }
        None => whole
            .child(
                panel_head()
                    .child(text("Files").font(STRONG).color(l.text))
                    .child(el().grow(1.0))
                    .child(
                        small_button("look-again", "Look again", &art::AGAIN, l)
                            .on_press(|s: &mut State| s.look_at_files()),
                    )
                    .child(
                        small_button("close-files", "Close", &art::CROSS, l).on_press(|s: &mut State| s.panel = None),
                    ),
            )
            .child(finder(&s.files, l))
            .child(list(&s.files, l)),
    }
}

fn finder(files: &Files, l: &Look) -> El {
    row().w_full().px(12.0).pb(8.0).child(
        row()
            .w_full()
            .h(31.0)
            .px(9.0)
            .gap(8.0)
            .center_y()
            .radius(8.0)
            .fill(l.soft)
            .child(icon(&art::SEARCH, 14.0).color(l.quiet))
            .child(
                text_input(&files.wanted, NAME)
                    .key("find-file")
                    .label("Find a file or words in one")
                    .placeholder("Find a file or words in one", l.quiet)
                    .color(l.text)
                    .caret(l.text, l.ring)
                    .grow(1.0)
                    .on_edit(|s: &mut State| &mut s.files.wanted)
                    .on_submit(|s: &mut State, _: &mut Tx| s.open_first()),
            ),
    )
}

fn list(files: &Files, l: &Look) -> El {
    if files.rows.is_empty() {
        let words = match (files.missing, files.waiting(), files.searching()) {
            (true, ..) => "Ceruden could not read this folder",
            (_, true, _) => "",
            (_, _, true) => "Nothing found",
            _ => "This folder is empty",
        };
        return middle(words, l);
    }
    let rows = col()
        .key("file-rows")
        .role("tree")
        .w_full()
        .virtual_rows(
            files.rows.len(),
            28.0,
            |s: &State, at| {
                Cow::Owned(match s.files.rows.get(at) {
                    Some(Leaf::Entry { path, .. }) => format!("entry-{path}"),
                    Some(Leaf::Heading(words)) => words.to_string(),
                    Some(Leaf::Said { path, line, .. }) => format!("said-{line}-{path}"),
                    None => String::new(),
                })
            },
            |s: &State, at| s.files.rows.get(at).map_or_else(el, |leaf| drawn(&s.files, leaf, &sheet())),
        )
        .virtual_rows_version(files.version);
    let key = if files.searching() { "files-found".into() } else { format!("files-{}", files.place) };
    col()
        .key(key)
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .scroll(ScrollSpec::default())
        .child(col().w_full().px(8.0).pb(12.0).child(rows))
}

fn line(label: String, l: &Look) -> El {
    row()
        .role("treeitem")
        .label(label)
        .focusable(true)
        .w_full()
        .h(28.0)
        .px(8.0)
        .gap(7.0)
        .center_y()
        .radius(7.0)
        .hover_fill(l.soft)
        .focus_ring(2.0, -2.0, l.ring)
}

fn drawn(files: &Files, leaf: &Leaf, l: &Look) -> El {
    match leaf {
        Leaf::Heading(words) => {
            row().w_full().h(32.0).px(8.0).center_y().child(text(*words).font(SMALL).color(l.quiet))
        }
        Leaf::Entry { path, folder: true, depth } => {
            let (at, open) = (path.clone(), files.open.contains(path));
            line(path.clone(), l)
                .pl(8.0 + *depth as f32 * 16.0)
                .expanded(open)
                .on_press(move |s: &mut State| s.open_folder(&at))
                .child(icon(&art::CHEVRON, 13.0).color(l.quiet).rotate(if open {
                    std::f32::consts::FRAC_PI_2
                } else {
                    0.0
                }))
                .child(text(name(path).to_string()).font(NAME).color(l.text).truncate().shrink().min_w(0.0))
        }
        Leaf::Entry { path, depth, .. } => {
            let at = path.clone();
            let mut one = line(path.clone(), l)
                .pl(8.0 + *depth as f32 * 16.0)
                .on_press(move |s: &mut State| s.read_file(&at, None))
                .child(icon(&art::FILE, 13.0).color(l.quiet))
                .child(text(name(path).to_string()).font(NAME).color(l.text).truncate().shrink().min_w(0.0));
            if files.searching() {
                let folder = path.rsplit_once('/').map_or("", |(folder, _)| folder);
                one = one.child(text(folder.to_string()).font(SMALL).color(l.quiet).truncate().shrink().min_w(0.0))
            }
            one.children(files.is_unsaved(path).then(|| text("Not saved").font(SMALL).color(l.ask)))
        }
        Leaf::Said { path, line: at, words } => {
            let (to, number) = (path.clone(), *at);
            line(format!("{path}, line {number}"), l)
                .h(44.0)
                .on_press(move |s: &mut State| s.read_file(&to, Some(number)))
                .child(
                    col()
                        .grow(1.0)
                        .min_w(0.0)
                        .gap(1.0)
                        .child(
                            text(words.replace('\t', " "))
                                .font(CODE)
                                .spans(tint::spans(path, words))
                                .color(l.text)
                                .truncate(),
                        )
                        .child(text(format!("{path}:{number}")).font(SMALL).color(l.quiet).truncate()),
                )
        }
    }
}

fn name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn opened_head(file: &Opened, l: &Look) -> El {
    let folder = file.path.rsplit_once('/').map_or("", |(folder, _)| folder);
    let changed = file.changed();
    let mut head = panel_head()
        .pl(8.0)
        .child(small_button("all-files", "All files", &art::BACK, l).on_press(|s: &mut State| s.close_file()))
        .child(text(name(&file.path).to_string()).font(STRONG).color(l.text).truncate().shrink().min_w(0.0))
        .child(text(folder.to_string()).font(SMALL).color(l.quiet).truncate().shrink().min_w(0.0))
        .child(el().grow(1.0));
    if file.saving {
        head = head.child(spinner(14.0, l.quiet))
    } else if file.edit.is_some() {
        head = head
            .child(
                plain("stop-editing", if changed { "Undo all" } else { "Done" }, l)
                    .on_press(|s: &mut State| s.reread_file()),
            )
            .children(changed.then(|| {
                button("save-file", "Save", None, true, l).h(28.0).on_press(|s: &mut State| s.save_file(false))
            }))
    } else if file.editable() {
        head = head.child(plain("edit-file", "Edit", l).on_press(|s: &mut State, tx: &mut Tx| s.edit_file(tx)))
    }
    head.child(small_button("close-files", "Close", &art::CROSS, l).on_press(|s: &mut State| {
        s.close_file();
        s.panel = None
    }))
}

fn trouble(file: &Opened, l: &Look) -> Option<El> {
    let words = if file.clash { "This file changed on disk after you opened it." } else { file.error.as_deref()? };
    let line = row()
        .key("file-trouble")
        .role("alert")
        .w_full()
        .px(16.0)
        .py(8.0)
        .gap(8.0)
        .center_y()
        .fill(l.soft)
        .child(text(words.to_string()).font(NAME).color(l.text).wrap().grow(1.0).min_w(0.0));
    Some(if file.clash {
        line.child(plain("take-theirs", "Read it again", l).on_press(|s: &mut State| s.reread_file()))
            .child(plain("keep-mine", "Keep mine", l).on_press(|s: &mut State| s.save_file(true)))
    } else {
        line
    })
}

fn inside(file: &Opened, version: u64, l: &Look) -> El {
    if let Some(words) = file.note {
        return middle(words, l);
    }
    if file.loading {
        return middle("", l);
    }
    if let Some(edit) = &file.edit {
        let whole = col().key("editing").w_full().grow(1.0).min_h(0.0).scroll(ScrollSpec::default());
        // A short file's own box is small; a press anywhere under it is meant for it too.
        return whole.on_press(|_: &mut State, tx: &mut Tx| tx.focus("file-text", false)).child(
            text_input(edit, CODE)
                .key("file-text")
                .label(format!("Text of {}", name(&file.path)))
                .spans(tint::spans(&file.path, &edit.text))
                .color(l.text)
                .caret(l.text, l.ring)
                .w_full()
                .px(16.0)
                .pt(4.0)
                .pb(24.0)
                .on_edit_opt(|s: &mut State| s.files.file.as_mut()?.edit.as_mut()),
        );
    }
    if file.code.text().is_empty() {
        return middle("This file is empty", l);
    }
    let digits = file.code.len().max(1).ilog10() as f32 + 1.0;
    let numbers = 24.0 + digits * 7.6;
    let rows = col()
        .key("lines")
        .w_full()
        .virtual_rows(
            file.code.len(),
            LINE,
            |_: &State, at| Cow::Owned(at.to_string()),
            move |s: &State, at| {
                let (l, Some(file)) = (sheet(), &s.files.file) else { return el() };
                let (words, spans) = file.code.line(at);
                row()
                    .w_full()
                    .min_h(LINE)
                    .pr(12.0)
                    .child(
                        row()
                            .w(numbers)
                            .pr(12.0)
                            .justify_end()
                            .child(text((at + 1).to_string()).font(CODE).color(l.quiet.alpha(0.7))),
                    )
                    .child(
                        text(words)
                            .font(CODE)
                            .spans(spans)
                            .color(l.text)
                            .selectable(true)
                            .wrap_anywhere()
                            .grow(1.0)
                            .min_w(0.0),
                    )
            },
        )
        .virtual_rows_version(version);
    col()
        .key("file-lines")
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .fill(Color::TRANSPARENT)
        .scroll(ScrollSpec::default())
        .child(col().w_full().pt(4.0).pb(24.0).child(rows))
}

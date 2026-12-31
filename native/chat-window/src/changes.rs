//! The panel beside the chat that shows what changed, and commits it.

use crate::art;
use crate::diff::Line;
use crate::look::{Look, sheet};
use crate::pull::pull;
use crate::review::{File, Review, Row, Shown};
use crate::state::{Panel, State};
use crate::talk::counts;
use crate::tint::Code;
use crate::view::{CODE, NAME, SMALL, STRONG, middle, panel, panel_head, small_button, spinner};
use crate::welcome::{button, field};
use rune::{Color, El, ScrollSpec, Tx, col, el, icon, row, text};
use std::borrow::Cow;

pub fn changes(s: &State, l: &Look) -> El {
    let review = &s.review;
    let files = review.files.as_deref().unwrap_or_default();
    let sum = |pick: fn(&File) -> usize| files.iter().map(pick).sum::<usize>();
    let undo = !review.whole && review.busy.is_none() && files.iter().any(File::can_undo);
    let head = panel_head()
        .child(text("Changes").font(STRONG).color(l.text))
        .child(counts(sum(|file| file.added), sum(|file| file.removed), l))
        .child(el().grow(1.0))
        .children(undo.then(|| {
            small_button("undo-all", "Undo all changes", &art::UNDO, l).on_press(|s: &mut State| s.may_undo(None))
        }))
        .child(small_button("look-again", "Look again", &art::AGAIN, l).on_press(|s: &mut State| s.look()))
        .child(
            small_button("close-changes", "Close", &art::CROSS, l).on_press(|s: &mut State| s.toggle(Panel::Changes)),
        );
    let body = match &review.files {
        None => middle("", l),
        Some(files) if files.is_empty() && review.whole => middle("Nothing new on this branch yet", l),
        Some(files) if files.is_empty() => middle("Nothing to commit", l),
        Some(_) => list(review),
    };
    let views = row()
        .role("tablist")
        .label("What to show")
        .mx(12.0)
        .mb(8.0)
        .padding(2.0)
        .radius(9.0)
        .fill(l.hover.alpha(0.55))
        .child(view(review, "Not committed", false, l))
        .child(view(review, "This branch", true, l));
    let whole = panel("changes", "Changes").child(head).child(views).children(against(review, l)).child(body);
    if review.whole {
        whole.children(pull(s, l))
    } else if !review.undoing.is_empty() {
        whole.child(undoing(review, l))
    } else if files.is_empty() && !s.can_push() && review.error.is_none() {
        whole
    } else {
        whole.child(committing(s, review, l))
    }
}

fn view(review: &Review, name: &'static str, whole: bool, l: &Look) -> El {
    let on = review.whole == whole;
    let one = row()
        .key(name)
        .role("tab")
        .checked(on)
        .label(name)
        .focusable(true)
        .grow(1.0)
        .h(26.0)
        .center()
        .radius(7.0)
        .focus_ring(2.0, 0.0, l.ring)
        .on_press(move |s: &mut State| s.view_whole(whole))
        .child(text(name).font(STRONG).color(if on { l.text } else { l.quiet }));
    if on { one.fill(l.raised).border(1.0, l.line) } else { one }
}

/// How far the branch is from the one it will join.
fn against(review: &Review, l: &Look) -> Option<El> {
    let count = |name: &str| review.compared[name].as_u64().unwrap_or(0);
    let (ahead, behind) = (count("commitsAhead"), count("commitsBehind"));
    if !review.whole || review.files.as_ref().is_none_or(Vec::is_empty) {
        return None;
    }
    let mut words = format!("{ahead} {} not in {}", if ahead == 1 { "commit" } else { "commits" }, review.base);
    if behind > 0 {
        words += &format!(", {behind} behind")
    }
    Some(row().px(16.0).pb(8.0).child(text(words).font(SMALL).color(l.quiet).truncate()))
}

fn undoing(review: &Review, l: &Look) -> El {
    let words = match review.undoing.as_slice() {
        [one] => format!("Undo the changes to {}?", one.rsplit('/').next().unwrap_or(one)),
        some => format!("Undo the changes to all {} files?", some.len()),
    };
    let news = review.files.iter().flatten().filter(|file| review.undoing.contains(&file.path) && file.is_new());
    let gone = match (news.count(), review.undoing.len()) {
        (0, _) => "They go back to the last commit. You can't get the changes back.".to_string(),
        (_, 1) => "It is a new file, so it is deleted. You can't get it back.".into(),
        (1, _) => "One is new, so it is deleted. You can't get the changes back.".into(),
        (new, _) => format!("{new} are new, so they are deleted. You can't get the changes back."),
    };
    let buttons = row()
        .w_full()
        .gap(8.0)
        .justify_end()
        .child(button("keep", "Keep them", None, false, l).on_press(|s: &mut State| s.review.undoing.clear()))
        .child(button("undo", "Undo", None, true, l).fill(l.bad).on_press(|s: &mut State| s.undo()));
    col()
        .key("undoing")
        .role("alertdialog")
        .label(words.clone())
        .w_full()
        .px(16.0)
        .py(12.0)
        .gap(4.0)
        .border_sides([1.0, 0.0, 0.0, 0.0], l.line)
        .child(text(words).font(STRONG).color(l.text).wrap().w_full())
        .child(text(gone).font(NAME).color(l.quiet).wrap().w_full())
        .child(buttons.mt(8.0))
}

fn list(review: &Review) -> El {
    let rows = col()
        .key("changed-rows")
        .w_full()
        .virtual_rows(
            review.rows.len(),
            20.0,
            |s: &State, at| Cow::Owned(key(&s.review, at)),
            |s: &State, at| drawn(&s.review, at).unwrap_or_else(el),
        )
        .virtual_rows_version(review.version);
    col()
        .key(format!("changed-{}", review.place))
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .scroll(ScrollSpec::default())
        .child(col().w_full().pb(12.0).child(rows))
}

fn key(review: &Review, at: usize) -> String {
    let path = |file: usize| review.file(file).map_or("", |file| file.path.as_str());
    match review.rows.get(at) {
        Some(Row::File(file)) => format!("file-{}", path(*file)),
        Some(Row::Line(file, line)) => format!("line-{line}-{}", path(*file)),
        Some(Row::Note(file)) => format!("note-{}", path(*file)),
        None => String::new(),
    }
}

fn drawn(review: &Review, at: usize) -> Option<El> {
    let l = sheet();
    Some(match review.rows.get(at)? {
        Row::File(file) => {
            let file = review.file(*file)?;
            heading(file, review.open.contains(&file.path), review.whole, &l)
        }
        Row::Line(file, at) => match review.shown.get(&review.file(*file)?.path)? {
            Shown::Lines(lines, sides) => line(lines.get(*at)?, sides, &l),
            _ => return None,
        },
        Row::Note(file) => match review.shown.get(&review.file(*file)?.path)? {
            Shown::Note(words) => row().px(40.0).py(8.0).child(text(*words).font(NAME).color(l.quiet)),
            _ => return None,
        },
    })
}

/// The box of a checkbox.
pub fn ticked(on: bool, l: &Look) -> El {
    row()
        .size(16.0, 16.0)
        .center()
        .radius(5.0)
        .fill(if on { l.strong } else { Color::TRANSPARENT })
        .border(1.0, if on { l.strong } else { l.quiet.alpha(0.55) })
        .children(on.then(|| icon(&art::CHECK, 11.0).color(l.on_strong)))
}

fn heading(file: &File, open: bool, whole: bool, l: &Look) -> El {
    let (folder, name) = file.path.rsplit_once('/').unwrap_or(("", &file.path));
    let (path, ticking, on) = (file.path.clone(), file.path.clone(), file.ticked);
    let gone = file.status == "deleted";
    let tick = row()
        .key("tick")
        .role("checkbox")
        .label(format!("Commit {name}"))
        .checked(on)
        .focusable(true)
        .radius(5.0)
        .focus_ring(2.0, 1.0, l.ring)
        .on_press(move |s: &mut State| s.tick(&ticking))
        .child(ticked(on, l));
    let title = row()
        .key("open")
        .role("button")
        .label(file.path.clone())
        .expanded(open)
        .focusable(true)
        .h_full()
        .grow(1.0)
        .min_w(0.0)
        .gap(7.0)
        .center_y()
        .focus_ring(2.0, -2.0, l.ring)
        .on_press(move |s: &mut State| s.open_file(&path))
        .child(icon(&art::CHEVRON, 13.0).color(l.quiet).rotate(if open { std::f32::consts::FRAC_PI_2 } else { 0.0 }))
        .child(text(name.to_string()).font(STRONG).color(if gone { l.quiet } else { l.text }).truncate())
        .child(text(folder.to_string()).font(SMALL).color(l.quiet).truncate().grow(1.0).shrink())
        .children(word(&file.status).map(|word| text(word).font(SMALL).color(l.quiet)))
        .child(counts(file.added, file.removed, l));
    row()
        .w_full()
        .h(36.0)
        .pl(16.0)
        .pr(14.0)
        .gap(10.0)
        .center_y()
        .fill(if open { l.soft } else { Color::TRANSPARENT })
        .hover_fill(l.soft)
        .children((!whole).then_some(tick))
        .child(title)
        .children((!whole && file.can_undo()).then(|| {
            let path = file.path.clone();
            small_button("undo-file", "Undo the changes to this file", &art::UNDO, l)
                .on_press(move |s: &mut State| s.may_undo(Some(&path)))
        }))
}

fn word(status: &str) -> Option<&'static str> {
    match status {
        "untracked" | "added" => Some("New"),
        "deleted" => Some("Deleted"),
        "renamed" => Some("Renamed"),
        "copied" => Some("Copied"),
        "conflict" => Some("Conflict"),
        _ => None,
    }
}

fn line(line: &Line, [before, after]: &[Code; 2], l: &Look) -> El {
    let (at, sign, side, ink) = match line {
        Line::Skipped(count) => {
            let words = if *count == 1 { "1 unchanged line".into() } else { format!("{count} unchanged lines") };
            return row().w_full().h(24.0).pl(40.0).center_y().child(text(words).font(SMALL).color(l.quiet));
        }
        Line::Same(_, at) => (at, " ", after, None),
        Line::Removed(at) => (at, "-", before, Some(l.removed)),
        Line::Added(at) => (at, "+", after, Some(l.added)),
    };
    let (words, spans) = side.line(at - 1);
    row()
        .w_full()
        .min_h(19.0)
        .pr(12.0)
        .fill(ink.map_or(Color::TRANSPARENT, |ink| ink.alpha(if l.dark { 0.16 } else { 0.1 })))
        .child(row().w(38.0).justify_end().child(text(at.to_string()).font(CODE).color(l.quiet)))
        .child(row().w(22.0).justify_center().child(text(sign).font(CODE).color(ink.unwrap_or(l.quiet))))
        .child(text(words).font(CODE).spans(spans).color(l.text).selectable(true).wrap_anywhere().grow(1.0).min_w(0.0))
}

fn committing(s: &State, review: &Review, l: &Look) -> El {
    let count = review.files.as_ref().map_or(0, Vec::len);
    let free = review.busy.is_none() && s.trouble.is_none();
    let mut whole = col().w_full().px(12.0).pt(12.0).pb(12.0).gap(10.0).border_sides([1.0, 0.0, 0.0, 0.0], l.line);
    if let Some(words) = &review.error {
        whole = whole.child(text(words.clone()).key("error").role("alert").font(NAME).color(l.bad).wrap().w_full())
    }
    if count > 0 {
        whole = whole.child(
            field(&review.message, "commit-message", "Commit message", "What changed?", l)
                .max_h(140.0)
                .on_edit(|s: &mut State| &mut s.review.message)
                .on_submit(|s: &mut State, _: &mut Tx| s.commit()),
        )
    }
    let mut buttons = row().w_full().gap(8.0).center_y();
    if let Some(words) = review.busy {
        buttons = buttons.child(spinner(14.0, l.quiet)).child(text(words).font(NAME).color(l.quiet))
    } else if count > 0 {
        buttons = buttons.child(
            button("write", "Write it for me", None, false, l)
                .disabled(!free)
                .on_press(|s: &mut State| s.write_message()),
        )
    }
    buttons = buttons.child(el().grow(1.0));
    if s.can_push() {
        let words = if review.tracked { "Push" } else { "Publish branch" };
        buttons =
            buttons.child(button("push", words, None, count == 0, l).disabled(!free).on_press(|s: &mut State| s.push()))
    }
    if count > 0 {
        let words = match review.ticked() {
            0 => "Commit all".to_string(),
            all if all == count => "Commit all".into(),
            1 => "Commit 1 file".into(),
            some => format!("Commit {some} files"),
        };
        buttons = buttons.child(button("commit", words, None, true, l).disabled(!free).on_press(
            |s: &mut State, tx: &mut Tx| {
                if s.review.message.text.trim().is_empty() { tx.focus("commit-message", false) } else { s.commit() }
            },
        ))
    }
    whole.child(buttons)
}

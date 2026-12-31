//! Pictures and files in a message: each stands in the words where it was put, and is sent from there.

use crate::art;
use crate::engine::user_data;
use crate::look::Look;
use crate::people::Place;
use crate::request::{now, uuid};
use crate::state::State;
use crate::view::STRONG;
use rune::{ClipboardContent, Color, El, FileDialogOptions, PillStyle, TextEdit, Tx, el, icon, row, text};
use serde_json::{Value, json};
use std::ops::Range;
use std::path::{Path, PathBuf};

const PICTURE: &str = "picture:";
const FILE: &str = "file:";
/// What agents can look at; anything else goes as a file they can open.
const TYPES: [&str; 5] = ["png", "jpg", "jpeg", "gif", "webp"];
/// The engine's own limits for one message.
const MOST: usize = 20;
const BIGGEST: u64 = 50 * 1024 * 1024;
const ALTOGETHER: u64 = 64 * 1024 * 1024;

/// What is said: its words hold `[Image #1]` where the first of its pictures stands.
#[derive(Clone, Default, PartialEq, Debug)]
pub struct Message {
    pub text: String,
    pub pictures: Vec<String>,
}

enum Part<'a> {
    Words(&'a str),
    Picture(&'a str),
}

impl From<String> for Message {
    fn from(text: String) -> Self {
        Message { text, pictures: Vec::new() }
    }
}

impl Message {
    pub fn is_empty(&self) -> bool {
        self.text.trim().is_empty() && self.pictures.is_empty()
    }

    pub fn written(edit: &TextEdit) -> Message {
        let (mut text, mut pictures, mut from) = (String::new(), Vec::new(), 0);
        for (at, id) in edit.pills() {
            text += &edit.text[from..at.start];
            from = at.end;
            // One that will not open is still a file they can be pointed to.
            if let Some(path) = id.strip_prefix(PICTURE).filter(|path| broken(path)) {
                text += &reference(path)
            } else if let Some(path) = id.strip_prefix(PICTURE) {
                let known = pictures.iter().position(|one| one == path);
                let place = known.unwrap_or_else(|| {
                    pictures.push(path.to_string());
                    pictures.len() - 1
                });
                text += &format!("[Image #{}]", place + 1)
            } else {
                text += id.strip_prefix(FILE).unwrap_or(&edit.text[at])
            }
        }
        text += &edit.text[from..];
        Message { text: text.trim().into(), pictures }
    }

    /// Puts it back at the end of what is being written.
    pub fn put_back(&self, edit: &mut TextEdit) {
        edit.set_selection(edit.text.len(), edit.text.len());
        if !edit.text.is_empty() {
            edit.insert("\n\n")
        }
        for part in self.parts() {
            match part {
                Part::Words(words) => edit.insert(words),
                Part::Picture(path) => edit.insert_pill(format!("{PICTURE}{path}"), &called(path)),
            }
        }
    }

    pub fn heard(body: &Value) -> Message {
        let blocks = || body["blocks"].as_array().into_iter().flatten();
        let words: Vec<&str> = blocks().filter_map(|block| block["text"].as_str()).collect();
        let pictures = blocks().filter(|block| block["type"] == "image-ref").filter_map(|block| block["path"].as_str());
        Message { text: words.join("\n"), pictures: pictures.map(String::from).collect() }
    }

    pub fn body(&self) -> Value {
        let words = (!self.text.is_empty()).then(|| json!({ "type": "text", "text": self.text }));
        let pictures = self.pictures.iter().map(|path| json!({ "type": "image-ref", "path": path }));
        json!({ "kind": "message", "role": "user", "blocks": words.into_iter().chain(pictures).collect::<Vec<_>>() })
    }

    /// One line that names it in the list of chats.
    pub fn title(&self) -> String {
        let words = self.parts().into_iter().map(|part| if let Part::Words(words) = part { words } else { "" });
        let words = words.collect::<String>();
        let first = words.trim().lines().next().unwrap_or_default();
        let first = first.split_whitespace().collect::<Vec<_>>().join(" ");
        if first.is_empty() && !self.pictures.is_empty() { "Picture".into() } else { first }
    }

    fn parts(&self) -> Vec<Part<'_>> {
        let (mut parts, mut from, mut look) = (Vec::new(), 0, 0);
        while let Some(at) = self.text[look..].find("[Image #").map(|at| at + look) {
            look = at + 8;
            let Some(end) = self.text[look..].find(']').map(|end| end + look) else { break };
            let number = self.text[look..end].parse::<usize>().ok();
            if let Some(path) = number.and_then(|number| self.pictures.get(number.checked_sub(1)?)) {
                parts.extend([Part::Words(&self.text[from..at]), Part::Picture(path)]);
                (from, look) = (end + 1, end + 1)
            }
        }
        parts.push(Part::Words(&self.text[from..]));
        parts
    }

    /// The words as they are read, and where each picture stands in them; none when it is only pictures.
    pub fn read(&self) -> (String, Vec<(Range<usize>, &str)>) {
        let (mut words, mut marks, mut any) = (String::new(), Vec::new(), false);
        for part in self.parts() {
            match part {
                Part::Words(some) => {
                    any |= !some.trim().is_empty();
                    words += some
                }
                Part::Picture(path) => {
                    let from = words.len();
                    words += &called(path);
                    marks.push((from..words.len(), path))
                }
            }
        }
        if any { (words, marks) } else { Default::default() }
    }
}

/// A file's name, short enough to sit in a sentence.
fn called(path: &str) -> String {
    let name = path.rsplit(['/', '\\']).find(|part| !part.is_empty()).unwrap_or(path);
    if name.starts_with("ceruden-paste-") {
        return "Pasted picture".into();
    }
    let letters: Vec<char> = name.chars().collect();
    if letters.len() <= 28 {
        return name.into();
    }
    let part = |some: &[char]| some.iter().collect::<String>();
    format!("{}…{}", part(&letters[..16]), part(&letters[letters.len() - 10..]))
}

/// The nearest gap, so letting go over a word never splits it.
fn between(words: &str, at: usize) -> usize {
    let part = |letter: char| letter.is_alphanumeric();
    let before = words[..at].chars().rev().take_while(|letter| part(*letter));
    let after = words[at..].chars().take_while(|letter| part(*letter));
    let (back, on) = (before.clone().count(), after.clone().count());
    match (back, on) {
        (0, _) | (_, 0) => at,
        _ if back <= on => at - before.map(char::len_utf8).sum::<usize>(),
        _ => at + after.map(char::len_utf8).sum::<usize>(),
    }
}

fn broken(path: &str) -> bool {
    art::photo(path).is_some_and(|image| image.error().is_some())
}

fn is_picture(path: &Path) -> bool {
    path.extension().is_some_and(|end| TYPES.contains(&end.to_string_lossy().to_lowercase().as_str()))
}

/// How a file is named to an agent.
fn reference(path: &str) -> String {
    if !path.contains(|letter: char| letter.is_whitespace() || letter == '@') && !path.starts_with(['"', '\'']) {
        return format!("@{path}");
    }
    if path.contains('"') && !path.contains('\'') {
        return format!("@'{path}'");
    }
    format!("@\"{}\"", path.replace('"', "\\\""))
}

/// A copied picture is kept where the engine keeps its own, and cleared away with them.
fn keep(png: &[u8]) -> std::io::Result<PathBuf> {
    let folder = user_data().ok_or(std::io::ErrorKind::NotFound)?.join("agent-session-attachments").join(uuid());
    let mut making = std::fs::DirBuilder::new();
    let mut open = std::fs::OpenOptions::new();
    #[cfg(unix)]
    {
        std::os::unix::fs::DirBuilderExt::mode(&mut making, 0o700);
        std::os::unix::fs::OpenOptionsExt::mode(&mut open, 0o600);
    }
    making.recursive(true).create(&folder)?;
    let file = folder.join(format!("ceruden-paste-{}-{}.png", now() as u64, &uuid()[..8]));
    std::io::Write::write_all(&mut open.write(true).create_new(true).open(&file)?, png)?;
    Ok(file)
}

impl State {
    /// Shows where a picture would land while it is held over the words.
    pub fn aim(&mut self, x: f32, y: f32, tx: &mut Tx) {
        tx.text_offset_at("draft", x, y, |s: &mut State, at, tx| {
            let Some(at) = at.map(|at| between(&s.draft.text, at)) else { return };
            s.draft.set_selection(at, at);
            let words = &s.draft.text;
            // The edge of the letter beside it, as the field's own caret hides while another app is in front.
            let after = words[at..].chars().next().filter(|letter| *letter != '\n');
            let range = match (after, words[..at].chars().last()) {
                (Some(letter), _) => at..at + letter.len_utf8(),
                (None, Some(letter)) => at - letter.len_utf8()..at,
                (None, None) => return s.mark = None,
            };
            tx.text_range_rects("draft", range, move |s: &mut State, boxes, _| {
                s.mark = boxes.first().filter(|_| s.dropping).map(|[x, y, wide, tall]| {
                    let across = if after.is_some() { 0.0 } else { *wide };
                    [x + across - 1.0, *y, 2.0, *tall]
                })
            })
        })
    }

    pub fn hover(&mut self, over: bool, tx: &mut Tx) {
        self.dropping = over;
        self.mark = None;
        if over {
            tx.focus("draft", false)
        }
    }

    pub fn dropped(&mut self, files: &[PathBuf], tx: &mut Tx) {
        self.hover(false, tx);
        let files = files.to_vec();
        match tx.drop_point() {
            Some(point) => tx.text_offset_at("draft", point.window_x, point.window_y, move |s: &mut State, at, tx| {
                if let Some(at) = at.map(|at| between(&s.draft.text, at)) {
                    s.draft.set_selection(at, at)
                }
                s.attach(&files, tx)
            }),
            None => self.attach(&files, tx),
        }
    }

    pub fn choose_files(&mut self, tx: &mut Tx) {
        tx.open_files(FileDialogOptions::default(), |s: &mut State, answer, tx| match answer {
            Ok(Some(files)) => s.attach(&files, tx),
            Ok(None) => {}
            Err(_) => s.error = Some("Your computer could not show a file picker.".into()),
        })
    }

    /// Whether what was copied is a picture or files, rather than words.
    pub fn pasted(&mut self, copied: &ClipboardContent, tx: &mut Tx) -> bool {
        if !copied.files().is_empty() {
            self.attach(copied.files(), tx);
            return true;
        }
        let Some(image) = copied.image().filter(|_| copied.text().trim().is_empty()) else { return false };
        match keep(image.png()) {
            Ok(file) => self.attach(&[file], tx),
            Err(_) => self.error = Some("That picture could not be saved. Check that your disk has room.".into()),
        }
        true
    }

    fn attach(&mut self, files: &[PathBuf], tx: &mut Tx) {
        tx.focus("draft", false);
        self.error = None;
        let place: Option<&Place> = self.here().and_then(|here| self.places.iter().find(|place| place.id == here));
        let project = place.and_then(|place| self.projects.iter().find(|project| project.id == place.project));
        if project.is_some_and(|project| project.away) {
            self.error = Some("This project is on another computer. Use the Ceruden app to send it files.".into());
            return;
        }
        for file in files {
            let path = file.to_string_lossy();
            if !is_picture(file) {
                self.set_down(&format!("{FILE}{}", reference(&path)), &called(&path));
                continue;
            }
            let held = Message::written(&self.draft).pictures;
            let size = |path: &Path| std::fs::metadata(path).map_or(0, |about| about.len());
            let new = !held.iter().any(|one| *one == path);
            let whole = held.iter().map(|one| size(Path::new(one))).sum::<u64>() + size(file);
            if new && held.len() >= MOST {
                self.error = Some(format!("A message can hold {MOST} pictures."));
                return;
            }
            if new && (size(file) > BIGGEST || whole > ALTOGETHER) {
                self.error = Some(format!("{} is too big to send with this message.", called(&path)));
                return;
            }
            self.set_down(&format!("{PICTURE}{path}"), &called(&path))
        }
    }

    /// Puts one at the caret, with room on both sides.
    fn set_down(&mut self, id: &str, label: &str) {
        let (from, to) = (self.draft.anchor.min(self.draft.focus), self.draft.anchor.max(self.draft.focus));
        let near = |letter: Option<char>| letter.is_some_and(|letter| !letter.is_whitespace());
        let (before, after) = (self.draft.text[..from].chars().last(), self.draft.text[to..].chars().next());
        if near(before) {
            self.draft.insert(" ")
        }
        self.draft.insert_pill(id, label);
        if near(after) || after.is_none() {
            self.draft.insert(" ")
        }
    }

    fn take_out(&mut self, nth: usize) {
        let Some(at) = pictures(&self.draft).nth(nth).map(|(at, _)| at) else { return };
        let space = self.draft.text[at.end..].starts_with(' ');
        self.draft.set_selection(at.start, at.end + usize::from(space));
        self.draft.insert("")
    }
}

fn pictures(edit: &TextEdit) -> impl Iterator<Item = (Range<usize>, &str)> {
    edit.pills().filter_map(|(at, id)| Some((at, id.strip_prefix(PICTURE)?)))
}

/// How a picture or file looks among the words of what is being written.
pub fn chips(field: El, l: &Look) -> El {
    let look = chip(l);
    field
        .pill_style(move |_| look)
        .pill_icon(|id| id.strip_prefix(PICTURE).is_none_or(broken).then_some(&art::FILE))
        .pill_image(|id| {
            let image = art::photo(id.strip_prefix(PICTURE)?)?;
            image.error().is_none().then(|| image.pixels().clone())
        })
}

fn chip(l: &Look) -> PillStyle {
    PillStyle::new().bg(l.soft).fg(l.text).ring(l.line, 1.0).radius(6.0)
}

/// Every picture in what is being written, large enough to tell apart.
pub fn tray(s: &State, l: &Look) -> Option<El> {
    let mut all = row().key("pictures").w_full().flex_wrap().gap(8.0);
    let mut any = false;
    for (nth, (_, path)) in pictures(&s.draft).enumerate() {
        any = true;
        let name = called(path);
        let away = row()
            .key("away")
            .role("button")
            .label(format!("Remove {name}"))
            .help("Remove")
            .focusable(true)
            .size(20.0, 20.0)
            .center()
            .radius(10.0)
            .fill(l.raised)
            .border(1.0, l.edge)
            .hover_fill(l.hover)
            .focus_ring(2.0, 0.0, l.ring)
            .child(icon(&art::CROSS, 11.0).color(l.text))
            .on_press(move |s: &mut State, tx: &mut Tx| {
                s.take_out(nth);
                tx.focus("draft", false)
            });
        all = all.child(
            el().key(format!("{nth}-{path}"))
                .size(62.0, 62.0)
                .child(photo(path, 56.0, 56.0, 10.0, l).absolute(0.0, 6.0))
                .child(away.absolute(42.0, 0.0)),
        )
    }
    any.then_some(all)
}

fn photo(path: &str, wide: f32, tall: f32, round: f32, l: &Look) -> El {
    let whole = row().size(wide, tall).radius(round).center().fill(l.soft).role("img").label(called(path));
    match art::photo(path) {
        Some(image) if image.error().is_none() => {
            whole.child(el().size(wide, tall).radius(round).pixels_fit(image.pixels(), rune::SurfaceFit::Fill))
        }
        _ => whole.child(icon(&art::FILE, 18.0).color(l.quiet)),
    }
}

/// The pictures of a message, whole, side by side.
pub fn shown(paths: &[String], l: &Look) -> El {
    let tall = if paths.len() == 1 { 180.0 } else { 120.0 };
    let mut all = row().flex_wrap().gap(8.0);
    for (nth, path) in paths.iter().enumerate() {
        let size = art::photo(path).and_then(|image| image.size());
        let shape = size.map_or(1.0, |[wide, tall]| wide as f32 / tall.max(1) as f32);
        all = all.child(photo(path, (tall * shape).clamp(tall * 0.5, tall * 2.2), tall, 12.0, l).key(format!("{nth}")))
    }
    all
}

/// Your own words, with each picture named where you put it.
pub fn bubble(said: &Message, l: &Look) -> El {
    let (words, marks) = said.read();
    let mut whole = rune::col().w_full().gap(6.0).items_end();
    if !said.pictures.is_empty() {
        whole = whole.child(shown(&said.pictures, l).max_w(560.0).justify_end())
    }
    if words.is_empty() {
        return whole;
    }
    let mut said = text(words).font(crate::view::BODY).color(l.text).selectable(true);
    for (at, path) in marks {
        said = match art::photo(path).filter(|_| !broken(path)) {
            Some(image) => said.pill_with_image(at, chip(l).bg(l.raised), image.pixels().clone()),
            None => said.pill(at, chip(l).bg(l.raised).icon(&art::FILE)),
        }
    }
    let said = said.wrap().max_w(560.0).min_w(0.0).shrink();
    whole.child(row().w_full().justify_end().child(said.px(15.0).py(9.0).radius(16.0).border(1.0, l.line).fill(l.said)))
}

/// Says where to let go, over the chat, while something is held above it.
pub fn landing(l: &Look) -> El {
    row().w_full().justify_center().child(
        row()
            .h(30.0)
            .px(12.0)
            .center()
            .radius(15.0)
            .fill(l.strong)
            .shadow(2.0, 10.0, Color::srgba(0x0000_0033))
            .child(text("Drop it where it belongs in your message").font(STRONG).color(l.on_strong)),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    // A picture sent from the wrong place, or lost on the way back, would change what was asked.
    #[test]
    fn pictures_keep_their_places() {
        let mut edit = TextEdit::new("Use  by day, [Image #9] and  at night");
        edit.set_selection(28, 28);
        edit.insert_pill("picture:/a/moon é.png", "moon é.png");
        edit.set_selection(4, 4);
        edit.insert_pill("picture:/a/sun.png", "sun.png");
        let said = Message::written(&edit);
        assert_eq!(said.text, "Use [Image #1] by day, [Image #9] and [Image #2] at night");
        assert_eq!(said.pictures, ["/a/sun.png", "/a/moon é.png"]);
        let mut again = TextEdit::default();
        said.put_back(&mut again);
        assert_eq!(again.text, "Use sun.png by day, [Image #9] and moon é.png at night");
        assert_eq!(Message::written(&again), said);
        assert_eq!(Message::heard(&said.body()), said);
        assert_eq!(between("Use été now", 6), 4);
        assert_eq!(between("Use été now", 7), 9);
        assert_eq!(reference("/a/b c.txt"), "@\"/a/b c.txt\"");
    }
}

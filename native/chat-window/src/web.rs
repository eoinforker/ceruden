//! The browser beside the chat: its tabs, the page in front and what is done to it.

use crate::address::{address, short};
use crate::picture::Picture;
use crate::request::now;
use crate::state::{Asked, Panel, State};
use rune::edit::{Key, KeyEvent};
use rune::{Cursor, Drag, Phase, Pixels, TextEdit, Tx, WakeKey, WheelEvent};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::time::Duration;

const LOOK: WakeKey = WakeKey::new(0x7765_6231);
/// Agents open and close tabs too, so the tabs are read again this often while they show.
const OFTEN: f64 = 2000.0;
const SOON: f64 = 400.0;
/// Pulling an edge should not ask for a new size at every step.
const STILL: f64 = 120.0;
const BLANK: &str = "about:blank";

pub struct Page {
    pub id: String,
    pub title: String,
    pub url: String,
}

pub struct Asking {
    pub kind: String,
    pub words: String,
    pub typed: TextEdit,
}

pub enum Heard {
    Tabs(String),
    /// A tab opened for this place.
    Opened(String),
    /// The page went somewhere, or could not.
    Went,
    Closed,
    Moved,
    /// The words picked on the page, for copying.
    Picked,
}

type Size = (u32, u32, u32);

#[derive(Default)]
pub struct Web {
    pub place: String,
    pub tabs: Vec<Page>,
    pub known: bool,
    front: HashMap<String, String>,
    size: Option<Size>,
    sized: f64,
    pub picture: Pixels,
    /// The picture is of the page in front.
    pub seen: bool,
    watched: Option<(String, Size)>,
    stream: u64,
    subscription: String,
    pub address: TextEdit,
    asked_at: f64,
    asking: bool,
    changed: bool,
    pub opening: bool,
    pub going: bool,
    pub error: Option<String>,
    pub dialog: Option<Asking>,
    pub cursor: Cursor,
    /// Where the link under the pointer goes.
    pub link: String,
    pub focused: bool,
    /// Asked for a moment ago, so an empty one takes the keyboard.
    pub just_opened: bool,
    /// Clicked into, the address is picked whole, after the click has placed its caret.
    pub whole: bool,
    /// The page about to appear takes the keyboard.
    arriving: bool,
    moving: bool,
    moved: Option<(f32, f32)>,
}

impl Web {
    pub fn front(&self) -> Option<&Page> {
        let id = self.front.get(&self.place);
        self.tabs.iter().find(|page| Some(&page.id) == id).or(self.tabs.last())
    }

    pub fn offline(&mut self) {
        self.asking = false;
        self.opening = false;
        self.going = false;
        self.unwatch()
    }

    fn unwatch(&mut self) {
        self.watched = None;
        self.stream = 0;
        self.subscription.clear();
        self.seen = false;
        self.dialog = None;
        self.moving = false;
        self.moved = None;
        self.cursor = Cursor::Default;
        self.link.clear()
    }

    fn show_address(&mut self) {
        // Never over what someone is typing.
        if !self.address.focused {
            self.address = TextEdit::new(self.front().map_or("", |page| short(&page.url)))
        }
    }
}

impl State {
    /// Keeps the tabs and the picture in step with what is open, only while the browser shows.
    pub fn mind_web(&mut self, tx: &mut Tx) -> bool {
        if self.panel != Some(Panel::Browser) || self.page.is_some() || self.line.is_none() {
            if self.web.watched.is_some() {
                self.stop_watching();
                self.web.picture = Pixels::new()
            }
            return false;
        }
        let here = self.here().unwrap_or_default().to_string();
        if here.is_empty() {
            return false;
        }
        let (at, mut any) = (now(), std::mem::take(&mut self.web.whole));
        if any {
            self.web.address.set_selection(0, self.web.address.text.len())
        }
        if self.web.place != here {
            self.stop_watching();
            self.web.place = here;
            self.web.tabs.clear();
            self.web.known = false;
            self.web.error = None;
            self.web.asked_at = 0.0;
            self.web.show_address();
            any = true
        }
        let due = self.web.asked_at + if self.web.changed { SOON } else { OFTEN };
        if at >= due && !self.web.asking {
            self.web.asked_at = at;
            self.web.changed = false;
            let place = self.web.place.clone();
            let params = json!({ "worktree": format!("id:{place}") });
            self.web.asking = self.ask("browser.tabList", params, Asked::Web(Heard::Tabs(place)));
        }
        let mut wake = (due - at).max(SOON);
        let want = self.web.front().map(|page| page.id.clone()).zip(self.web.size);
        if want != self.web.watched {
            let same = want.as_ref().map(|(id, _)| id) == self.web.watched.as_ref().map(|(id, _)| id);
            let left = self.web.sized + STILL - at;
            if same && left > 0.0 {
                wake = left
            } else {
                if !same {
                    self.stop_watching();
                    self.web.show_address()
                }
                self.watch(want);
                any = true
            }
        }
        tx.wake_after_key(LOOK, Duration::from_millis(wake as u64 + 1));
        any
    }

    fn watch(&mut self, want: Option<(String, Size)>) {
        if let Some((page, (wide, tall, scale))) = &want {
            let density = *scale as f32 / 100.0;
            let whole = |side: u32| (side as f32 * density).ceil() as u32;
            let params = json!({
                "page": page, "worktree": format!("id:{}", self.web.place), "format": "jpeg", "quality": 90,
                "viewportWidth": wide, "viewportHeight": tall, "deviceScaleFactor": density,
                "maxWidth": whole(*wide), "maxHeight": whole(*tall), "frameAck": 1, "pointerEvents": 1,
            });
            if self.ask("browser.screencast", params, Asked::Watching) {
                self.web.stream = self.newest()
            }
        }
        self.web.watched = want
    }

    fn stop_watching(&mut self) {
        if !self.web.subscription.is_empty() {
            let params = json!({ "subscriptionId": self.web.subscription });
            self.ask("browser.screencast.unsubscribe", params, Asked::Plain);
        }
        self.web.unwatch()
    }

    /// Something from the watched page. Returns whether more will come.
    pub fn take_watching(&mut self, id: u64, answer: Result<Value, String>) -> bool {
        let current = id == self.web.stream;
        let Ok(event) = answer else {
            if current {
                // Looked for again with the tabs, in case it was closed.
                self.web.unwatch();
                self.web.changed = true
            }
            return false;
        };
        let words = |name: &str| event[name].as_str().unwrap_or_default().to_string();
        let kind = words("type");
        if !current {
            // It had not said its name when it was left.
            if kind == "ready" {
                let params = json!({ "subscriptionId": words("subscriptionId") });
                self.ask("browser.screencast.unsubscribe", params, Asked::Plain);
            }
            return kind != "end";
        }
        match kind.as_str() {
            "ready" => self.web.subscription = words("subscriptionId"),
            "pointer" => {
                self.web.cursor = shape(event["cursor"].as_str().unwrap_or_default());
                self.web.link = words("targetUrl")
            }
            "dialog" => {
                let typed = TextEdit::new(words("defaultPromptText"));
                self.web.dialog = Some(Asking { kind: words("dialogType"), words: words("message"), typed })
            }
            "dialogClosed" => self.web.dialog = None,
            "end" => {
                self.web.unwatch();
                self.web.changed = true;
                return false;
            }
            _ => {}
        }
        true
    }

    pub fn take_picture(&mut self, picture: Picture) {
        if self.web.subscription.is_empty() {
            return;
        }
        let params = json!({ "subscriptionId": self.web.subscription, "seq": picture.seq });
        self.ask("browser.screencast.ack", params, Asked::Plain);
        self.web.picture.set(picture.wide, picture.tall, picture.rgba);
        self.web.seen = true;
        self.web.changed = true
    }

    pub fn take_web(&mut self, heard: Heard, answer: Result<Value, String>, tx: &mut Tx) {
        match (heard, answer) {
            (Heard::Tabs(place), answer) => {
                self.web.asking = false;
                if place == self.web.place {
                    self.take_tabs(answer);
                    if !self.web.tabs.is_empty() && std::mem::take(&mut self.web.arriving) {
                        tx.focus("web-page", false)
                    }
                    if std::mem::take(&mut self.web.just_opened) && self.web.tabs.is_empty() {
                        tx.focus("web-address", false)
                    }
                }
            }
            (Heard::Opened(place), answer) => {
                self.web.opening = false;
                match answer {
                    Ok(made) => {
                        if let Some(id) = made["browserPageId"].as_str() {
                            self.web.front.insert(place, id.into());
                        }
                        self.web.asked_at = 0.0
                    }
                    Err(words) => self.web.error = Some(words),
                }
            }
            (Heard::Went, answer) => {
                self.web.going = false;
                self.web.asked_at = 0.0;
                // The page itself says why it could not load.
                self.web.error = answer.err().filter(|words| !words.contains("net::ERR_"))
            }
            (Heard::Closed, answer) => {
                self.web.asked_at = 0.0;
                self.web.error = answer.err()
            }
            (Heard::Moved, _) => {
                self.web.moving = false;
                if let Some((x, y)) = self.web.moved.take() {
                    self.point(x, y)
                }
            }
            (Heard::Picked, Ok(found)) => {
                let words = match &found["result"] {
                    Value::String(words) => words.clone(),
                    _ => String::new(),
                };
                if !words.is_empty() {
                    tx.copy(words)
                }
            }
            (Heard::Picked, Err(_)) => {}
        }
    }

    fn take_tabs(&mut self, answer: Result<Value, String>) {
        self.web.known = true;
        let found = match answer {
            Ok(found) => found,
            Err(words) => return self.web.error = Some(words),
        };
        let words = |from: &Value| from.as_str().unwrap_or_default().to_string();
        let first = self.web.tabs.is_empty() && !self.web.front.contains_key(&self.web.place);
        let mut active = None;
        let old = std::mem::take(&mut self.web.tabs);
        for one in found["tabs"].as_array().into_iter().flatten() {
            let mut page =
                Page { id: words(&one["browserPageId"]), title: words(&one["title"]), url: words(&one["url"]) };
            // A page out of sight may only be known by its address; its own name was better.
            if let Some(known) = old.iter().find(|known| known.id == page.id && known.url == page.url)
                && page.url.contains(&page.title)
            {
                page.title.clone_from(&known.title)
            }
            // A page that opened another one steps aside for it, as in any browser.
            if one["active"] == true && (first || !old.iter().any(|known| known.id == page.id)) {
                active = Some(page.id.clone())
            }
            self.web.tabs.push(page)
        }
        if let Some(id) = active {
            self.web.front.insert(self.web.place.clone(), id);
        }
        self.web.show_address()
    }

    pub fn show_page(&mut self, id: &str) {
        self.web.front.insert(self.web.place.clone(), id.into());
        self.web.error = None;
        self.web.show_address()
    }

    pub fn open_page(&mut self, url: &str) {
        if self.web.opening || self.web.place.is_empty() {
            return;
        }
        self.web.error = None;
        let place = self.web.place.clone();
        let params = json!({ "worktree": format!("id:{place}"), "url": url });
        self.web.opening = self.ask("browser.tabCreate", params, Asked::Web(Heard::Opened(place)))
    }

    pub fn new_page(&mut self, tx: &mut Tx) {
        self.open_page(BLANK);
        self.web.address = TextEdit::default();
        tx.focus("web-address", false)
    }

    pub fn close_page(&mut self, id: &str) {
        let params = json!({ "page": id, "worktree": format!("id:{}", self.web.place) });
        self.ask("browser.tabClose", params, Asked::Web(Heard::Closed));
        self.web.tabs.retain(|page| page.id != id);
        self.web.show_address()
    }

    pub fn visit(&mut self, tx: &mut Tx) {
        let Some(url) = address(&self.web.address.text) else { return };
        match self.web.front().map(|page| page.id.clone()) {
            Some(_) => self.travel("browser.goto", json!({ "url": url })),
            None => {
                self.web.arriving = true;
                return self.open_page(&url);
            }
        }
        tx.focus("web-page", false)
    }

    /// Goes somewhere in the page in front: a new address, back, forward, or here again.
    pub fn travel(&mut self, method: &str, mut params: Value) {
        let Some(page) = self.web.front() else { return };
        params["page"] = json!(page.id);
        params["worktree"] = json!(format!("id:{}", self.web.place));
        self.web.error = None;
        self.web.going = self.ask(method, params, Asked::Web(Heard::Went))
    }

    pub fn fit_web(&mut self, wide: f32, tall: f32, scale: f32) {
        let side = |points: f32| (points.round() as u32).clamp(1, 4096);
        let size = (side(wide), side(tall), (scale.clamp(1.0, 3.0) * 100.0) as u32);
        if self.web.size.replace(size) != Some(size) {
            self.web.sized = now()
        }
    }

    fn on_page(&mut self, method: &str, mut params: Value, heard: Option<Heard>) {
        let Some((page, _)) = &self.web.watched else { return };
        params["page"] = json!(page);
        self.ask(method, params, heard.map_or(Asked::Plain, Asked::Web));
    }

    /// One move at a time: the page gets the newest place, not every one on the way.
    pub fn point(&mut self, x: f32, y: f32) {
        if self.web.moving {
            self.web.moved = Some((x, y));
        } else if self.web.seen {
            self.web.moving = true;
            self.on_page("browser.mouseMove", json!({ "x": x, "y": y }), Some(Heard::Moved))
        }
    }

    pub fn press_page(&mut self, x: f32, y: f32, down: bool, button: &str) {
        self.web.moved = None;
        let method = if down { "browser.mouseDown" } else { "browser.mouseUp" };
        self.on_page(method, json!({ "x": x, "y": y, "button": button }), None)
    }

    pub fn drag_page(&mut self, drag: &Drag) {
        match drag.phase {
            Phase::Down => self.press_page(drag.x, drag.y, true, "left"),
            Phase::Move => self.point(drag.x, drag.y),
            Phase::Up => self.press_page(drag.x, drag.y, false, "left"),
        }
    }

    pub fn turn_page(&mut self, event: WheelEvent) {
        let params = json!({ "x": event.x, "y": event.y, "dx": -event.dx, "dy": -event.dy });
        self.on_page("browser.mouseWheel", params, None)
    }

    pub fn answer_page(&mut self, yes: bool) {
        let Some(asking) = self.web.dialog.take() else { return };
        let params = if yes && asking.kind == "prompt" { json!({ "text": asking.typed.text }) } else { json!({}) };
        self.on_page(if yes { "browser.dialogAccept" } else { "browser.dialogDismiss" }, params, None)
    }

    fn copy_page(&mut self) {
        let worktree = format!("id:{}", self.web.place);
        self.on_page("browser.eval", json!({ "worktree": worktree, "expression": PICKED }), Some(Heard::Picked))
    }

    pub fn page_key(&mut self, event: &KeyEvent, tx: &mut Tx) -> bool {
        if event.is_command('l') {
            tx.focus("web-address", true)
        } else if event.is_command('r') {
            self.travel("browser.reload", json!({}))
        } else if event.is_command('t') {
            self.new_page(tx)
        } else if event.is_command('w') {
            if let Some(id) = self.web.front().map(|page| page.id.clone()) {
                self.close_page(&id)
            }
        } else if event.is_command('c') {
            self.copy_page()
        } else if event.is_command('x') {
            self.copy_page();
            self.on_page("browser.keypress", json!({ "key": "Delete" }), None)
        } else if event.is_command('v') {
            tx.read_clipboard(|s: &mut State, held, _| {
                s.on_page("browser.keyboardInsertText", json!({ "text": held.text() }), None)
            })
        } else {
            match said(event) {
                Some(Said::Key(key)) => self.on_page("browser.keypress", json!({ "key": key }), None),
                Some(Said::Words(words)) => self.on_page("browser.keyboardInsertText", json!({ "text": words }), None),
                None => return false,
            }
        }
        true
    }
}

const PICKED: &str = "(() => { const at = document.activeElement; \
    return at && typeof at.selectionStart === 'number' \
    ? at.value.slice(at.selectionStart, at.selectionEnd) : String(getSelection()) })()";

#[derive(Debug, PartialEq)]
enum Said {
    Key(String),
    Words(String),
}

/// A key as the engine names it, with what is held; words no single key types go in whole.
fn said(event: &KeyEvent) -> Option<Said> {
    let mods = event.mods;
    let mac = cfg!(target_os = "macos");
    let named = match &event.key {
        // Option types its own letters on a Mac.
        Key::Text(words) if !mods.ctrl && !mods.cmd && (mac || !mods.alt) => {
            let one = words.len() == 1 && words.is_ascii() && words != " ";
            return Some(match words.as_str() {
                " " => Said::Key("Space".into()),
                _ if one => Said::Key(words.clone()),
                _ => Said::Words(words.clone()),
            });
        }
        Key::Text(words) if words == " " => "Space".into(),
        Key::Text(words) => words.clone(),
        Key::Command(letter) => letter.to_string(),
        Key::Enter => "Enter".into(),
        Key::Backspace => "Backspace".into(),
        Key::Delete => "Delete".into(),
        Key::Left => "ArrowLeft".into(),
        Key::Right => "ArrowRight".into(),
        Key::Up => "ArrowUp".into(),
        Key::Down => "ArrowDown".into(),
        Key::Home => "Home".into(),
        Key::End => "End".into(),
        Key::PageUp => "PageUp".into(),
        Key::PageDown => "PageDown".into(),
        Key::Escape => "Escape".into(),
        Key::Tab => "Tab".into(),
        Key::Function(at @ 1..=12) => format!("F{at}"),
        _ => return None,
    };
    let mut whole = String::new();
    for (held, name) in
        [(mods.ctrl, "Control+"), (mods.alt, "Alt+"), (mac && mods.cmd, "Meta+"), (mods.shift, "Shift+")]
    {
        if held {
            whole.push_str(name)
        }
    }
    Some(Said::Key(whole + &named))
}

fn shape(name: &str) -> Cursor {
    match name {
        "pointer" => Cursor::Pointer,
        "text" | "vertical-text" => Cursor::Text,
        "grab" => Cursor::Grab,
        "grabbing" => Cursor::Grabbing,
        "not-allowed" | "no-drop" => Cursor::NotAllowed,
        "move" => Cursor::Move,
        "all-scroll" => Cursor::AllScroll,
        "col-resize" => Cursor::ResizeColumn,
        "row-resize" => Cursor::ResizeRow,
        "ew-resize" | "e-resize" | "w-resize" => Cursor::ResizeEw,
        "ns-resize" | "n-resize" | "s-resize" => Cursor::ResizeNs,
        _ => Cursor::Default,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rune::Mods;

    #[test]
    fn keys_are_named_as_the_engine_reads_them() {
        let said = |key: Key, mods: Mods| said(&KeyEvent { key, mods }).unwrap();
        let (none, shift) = (Mods::NONE, Mods { shift: true, ..Mods::NONE });
        assert_eq!(said(Key::Text("A".into()), shift), Said::Key("A".into()));
        assert_eq!(said(Key::Text("+".into()), shift), Said::Key("+".into()));
        assert_eq!(said(Key::Text(" ".into()), none), Said::Key("Space".into()));
        assert_eq!(said(Key::Text("é".into()), none), Said::Words("é".into()));
        assert_eq!(said(Key::Tab, shift), Said::Key("Shift+Tab".into()));
        let ctrl = Mods { ctrl: true, ..none };
        assert_eq!(said(Key::Left, ctrl), Said::Key("Control+ArrowLeft".into()));
    }
}

//! The terminals of the open work: starting them, typing into them and following what they say.

use crate::request::uuid;
use crate::screen::{Screen, Size, cell};
use crate::state::{Asked, State};
use crate::typing::{pasted, typed};
use alacritty_terminal::term::TermMode;
use rune::edit::KeyEvent;
use rune::{Drag, Phase, Tx, WheelEvent};
use serde_json::{Value, json};
use std::cell::RefCell;
use std::collections::HashMap;

/// The longest piece of typing sent at once.
const PIECE: usize = 64 * 1024;

pub struct Shell {
    pub handle: String,
    pub place: String,
    pub screen: RefCell<Screen>,
    /// Typed but not sent; one piece goes at a time, so nothing arrives out of order.
    waiting: String,
    sending: bool,
    following: bool,
}

#[derive(Default)]
pub struct Shells {
    pub shown: bool,
    pub all: Vec<Shell>,
    /// The one in front, for each place.
    front: HashMap<String, String>,
    pub size: Option<Size>,
    pub scale: f32,
    pub tall: f32,
    /// The terminal has the keyboard.
    pub focused: bool,
    /// The place whose terminals were asked for.
    listed: String,
    pub starting: bool,
    /// Typed before there was a terminal to take it.
    early: String,
    pub error: Option<String>,
    /// Typed while a paste is still being read, to go after it.
    after: Option<String>,
    client: String,
}

impl Shells {
    pub fn front(&self) -> Option<&Shell> {
        let handle = self.front.get(&self.listed)?;
        self.all.iter().find(|shell| shell.handle == *handle)
    }

    pub fn here(&self) -> impl Iterator<Item = &Shell> {
        self.all.iter().filter(|shell| shell.place == self.listed)
    }

    fn find(&mut self, handle: &str) -> Option<&mut Shell> {
        self.all.iter_mut().find(|shell| shell.handle == handle)
    }

    /// Everything is asked for again after a reconnect.
    pub fn offline(&mut self) {
        self.all.clear();
        self.listed.clear();
        self.starting = false
    }

    fn who(&mut self) -> Value {
        if self.client.is_empty() {
            self.client = uuid()
        }
        json!({ "id": self.client, "type": "desktop" })
    }
}

impl State {
    pub fn toggle_shells(&mut self, tx: &mut Tx) {
        self.shells.shown = !self.shells.shown;
        self.shells.error = None;
        tx.focus(if self.shells.shown { "terminal" } else { "draft" }, false)
    }

    /// Finds the open work's terminals once there is room to draw them, or starts one.
    pub fn mind_shells(&mut self) -> bool {
        let here = self.here().unwrap_or_default().to_string();
        if !self.shells.shown || here.is_empty() || self.shells.listed == here || self.shells.size.is_none() {
            return false;
        }
        self.shells.listed = here.clone();
        self.shells.error = None;
        if self.shells.here().next().is_none() {
            let params = json!({ "worktree": format!("id:{here}"), "includePreview": false });
            self.shells.starting = self.ask("terminal.list", params, Asked::Shells(here))
        }
        true
    }

    pub fn take_shells(&mut self, place: &str, answer: Result<Value, String>) {
        let found = answer.unwrap_or_default();
        let mut any = false;
        for one in found["terminals"].as_array().into_iter().flatten() {
            if let Some(handle) = one["handle"].as_str().filter(|_| one["connected"] == true) {
                self.follow_shell(place, handle);
                any = true
            }
        }
        if place == self.shells.listed {
            self.shells.starting = false
        }
        if !any && place == self.shells.listed {
            self.new_shell()
        }
    }

    pub fn new_shell(&mut self) {
        let place = self.shells.listed.clone();
        if place.is_empty() || self.shells.starting {
            return;
        }
        self.shells.error = None;
        let params = json!({ "worktree": format!("id:{place}") });
        self.shells.starting = self.ask("terminal.create", params, Asked::Started(place))
    }

    pub fn take_started(&mut self, place: &str, answer: Result<Value, String>) {
        self.shells.starting = false;
        match answer {
            Ok(made) => {
                if let Some(handle) = made["terminal"]["handle"].as_str() {
                    self.follow_shell(place, handle);
                    self.shells.front.insert(place.into(), handle.into());
                }
            }
            Err(words) => self.shells.error = Some(words),
        }
    }

    fn follow_shell(&mut self, place: &str, handle: &str) {
        let Some(size) = self.shells.size.filter(|_| self.shells.find(handle).is_none()) else { return };
        let who = self.shells.who();
        let params = json!({ "terminal": handle, "client": who,
            "viewport": { "cols": size.columns, "rows": size.lines } });
        self.ask("terminal.subscribe", params, Asked::Screen(handle.into()));
        self.shells.all.push(Shell {
            handle: handle.into(),
            place: place.into(),
            screen: RefCell::new(Screen::new(size)),
            waiting: std::mem::take(&mut self.shells.early),
            sending: false,
            following: false,
        });
        self.shells.front.entry(place.into()).or_insert(handle.into());
    }

    /// Output, or the end of it. Returns whether more will come.
    pub fn take_output(&mut self, handle: &str, answer: Result<Value, String>) -> bool {
        let size = self.shells.size;
        let Some(shell) = self.shells.find(handle) else { return false };
        let Ok(event) = answer else {
            self.drop_shell(handle);
            return false;
        };
        match event["type"].as_str() {
            Some("scrollback") => {
                let side = |name: &str| {
                    event[name].as_u64().filter(|side| (1..=1024).contains(side)).map(|side| side as usize)
                };
                let mut screen = match (side("cols"), side("rows")) {
                    (Some(columns), Some(lines)) => Screen::new(Size { columns, lines }),
                    _ => Screen::new(size.unwrap_or(Size { columns: 80, lines: 24 })),
                };
                // Questions in what was already said have been answered.
                match event["serialized"].as_str() {
                    Some(words) => _ = screen.take(words),
                    None => {
                        let lines: Vec<&str> =
                            event["lines"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
                        _ = screen.take(&lines.join("\r\n"))
                    }
                }
                if let Some(size) = size {
                    screen.resize(size)
                }
                shell.screen = RefCell::new(screen);
                shell.following = true;
                self.send_typing(handle)
            }
            Some("data") => {
                let told = shell.screen.get_mut().take(event["chunk"].as_str().unwrap_or_default());
                if !told.is_empty() {
                    let params = json!({ "terminal": handle, "text": told, "inputKind": "query-reply" });
                    self.ask("terminal.send", params, Asked::Plain);
                }
            }
            Some("end") => {
                self.drop_shell(handle);
                return false;
            }
            _ => {}
        }
        true
    }

    fn drop_shell(&mut self, handle: &str) {
        self.shells.all.retain(|shell| shell.handle != handle);
        self.shells.front.retain(|_, front| front != handle);
        if let Some(next) = self.shells.here().last().map(|shell| shell.handle.clone()) {
            self.shells.front.entry(self.shells.listed.clone()).or_insert(next);
        } else {
            self.shells.shown = false;
            self.shells.listed.clear()
        }
    }

    pub fn show_shell(&mut self, handle: &str) {
        self.shells.front.insert(self.shells.listed.clone(), handle.into());
    }

    pub fn close_shell(&mut self, handle: &str) {
        self.ask("terminal.close", json!({ "terminal": handle }), Asked::Plain);
        self.drop_shell(handle)
    }

    /// The room for a terminal changed.
    pub fn fit_shells(&mut self, wide: f32, tall: f32, scale: f32) {
        let (one, _) = cell(scale);
        let size = Size {
            columns: ((wide / one) as usize).clamp(20, 1024),
            lines: ((tall / crate::screen::TALL) as usize).clamp(8, 500),
        };
        self.shells.scale = scale;
        if self.shells.size.replace(size) == Some(size) {
            return;
        }
        let who = self.shells.who();
        let mut handles = Vec::new();
        for shell in &mut self.shells.all {
            shell.screen.get_mut().resize(size);
            handles.push(shell.handle.clone())
        }
        for handle in handles {
            let params = json!({ "terminal": handle, "client": who, "claim": true,
                "viewport": { "cols": size.columns, "rows": size.lines } });
            self.ask("terminal.updateViewport", params, Asked::Plain);
        }
    }

    fn type_in(&mut self, words: &str) {
        if let Some(after) = &mut self.shells.after {
            return after.push_str(words);
        }
        let Some(handle) = self.shells.front().map(|shell| shell.handle.clone()) else { return };
        let Some(shell) = self.shells.find(&handle) else { return };
        shell.waiting.push_str(words);
        let screen = shell.screen.get_mut();
        screen.latest();
        screen.unselect();
        self.send_typing(&handle)
    }

    fn send_typing(&mut self, handle: &str) {
        let who = self.shells.who();
        let Some(shell) = self.shells.find(handle) else { return };
        if shell.sending || !shell.following || shell.waiting.is_empty() {
            return;
        }
        let end = shell.waiting.floor_char_boundary(PIECE);
        let words: String = shell.waiting.drain(..end).collect();
        shell.sending = true;
        self.ask(
            "terminal.send",
            json!({ "terminal": handle, "text": words, "client": who }),
            Asked::Typed(handle.into()),
        );
    }

    pub fn take_typed(&mut self, handle: &str, answer: Result<Value, String>) {
        let Some(shell) = self.shells.find(handle) else { return };
        shell.sending = false;
        match answer {
            Ok(done) if done["send"]["accepted"] != false => self.shells.error = None,
            Ok(_) => self.shells.error = Some("This terminal is not taking what you type.".into()),
            Err(words) => self.shells.error = Some(words),
        }
        self.send_typing(handle)
    }

    pub fn shell_key(&mut self, event: &KeyEvent, tx: &mut Tx) -> bool {
        let Some(mut screen) = self.shells.front().map(|shell| shell.screen.borrow_mut()) else {
            let early = typed(event, TermMode::empty()).filter(|_| self.shells.starting);
            self.shells.early.push_str(early.as_deref().unwrap_or_default());
            return early.is_some();
        };
        // Copying is Command C on a Mac and Control Shift C elsewhere, where Control C stops a program.
        let ours = cfg!(target_os = "macos") || event.mods.shift;
        if ours && event.is_command('c') {
            if let Some(words) = screen.selected() {
                tx.copy(words)
            }
            return true;
        }
        if ours && event.is_command('v') {
            drop(screen);
            self.shells.after.get_or_insert_default();
            tx.read_clipboard(|s: &mut State, held, _| {
                let after = s.shells.after.take().unwrap_or_default();
                let mode = s.shells.front().map_or(TermMode::empty(), |shell| shell.screen.borrow().mode());
                s.type_in(&(pasted(held.text(), mode) + &after))
            });
            return true;
        }
        if event.mods.shift && matches!(event.key, rune::edit::Key::PageUp | rune::edit::Key::PageDown) {
            screen.page(event.key == rune::edit::Key::PageUp);
            return true;
        }
        let mode = screen.mode();
        drop(screen);
        let Some(words) = typed(event, mode) else { return false };
        self.type_in(&words);
        true
    }

    /// Says where the mouse is to a program that asked, in the way every such program now reads.
    fn point_at(&self, button: u8, x: f32, y: f32, released: bool) -> String {
        let (wide, _) = cell(self.shells.scale);
        let (column, line) = ((x / wide).max(0.0) as u32 + 1, (y / crate::screen::TALL).max(0.0) as u32 + 1);
        format!("\x1b[<{button};{column};{line}{}", if released { 'm' } else { 'M' })
    }

    fn front_mode(&self) -> TermMode {
        self.shells.front().map_or(TermMode::empty(), |shell| shell.screen.borrow().mode())
    }

    pub fn shell_drag(&mut self, drag: &Drag) {
        let mode = self.front_mode();
        if mode.contains(TermMode::SGR_MOUSE) && mode.intersects(TermMode::MOUSE_MODE) && !drag.press_mods().shift {
            let words = match drag.phase {
                Phase::Down => self.point_at(0, drag.x, drag.y, false),
                Phase::Move if mode.intersects(TermMode::MOUSE_DRAG | TermMode::MOUSE_MOTION) => {
                    self.point_at(32, drag.x, drag.y, false)
                }
                Phase::Move => return,
                Phase::Up => self.point_at(0, drag.x, drag.y, true),
            };
            return self.type_in(&words);
        }
        let (wide, _) = cell(self.shells.scale);
        let Some(shell) = self.shells.front() else { return };
        let mut screen = shell.screen.borrow_mut();
        match drag.phase {
            Phase::Down => screen.press(drag.x, drag.y, wide, drag.clicks),
            Phase::Move => screen.drag(drag.x, drag.y, wide),
            Phase::Up if screen.selected().is_none() => screen.unselect(),
            Phase::Up => {}
        }
    }

    pub fn shell_wheel(&mut self, event: WheelEvent) {
        let Some(lines) = self.shells.front().map(|shell| shell.screen.borrow_mut().turn(event.dy)) else { return };
        let mode = self.front_mode();
        let one = if mode.contains(TermMode::SGR_MOUSE) && mode.intersects(TermMode::MOUSE_MODE) {
            self.point_at(if lines > 0 { 64 } else { 65 }, event.x, event.y, false)
        } else if mode.contains(TermMode::ALT_SCREEN) {
            let start = if mode.contains(TermMode::APP_CURSOR) { "\x1bO" } else { "\x1b[" };
            format!("{start}{}", if lines > 0 { 'A' } else { 'B' })
        } else {
            return;
        };
        if lines != 0 {
            self.type_in(&one.repeat(lines.unsigned_abs() as usize))
        }
    }
}

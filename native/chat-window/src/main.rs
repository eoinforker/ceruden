//! Ceruden's chats in a window of their own, drawn natively, on Ceruden's own engine.
#![cfg_attr(all(windows, not(test)), windows_subsystem = "windows")]

mod address;
mod agents;
mod art;
mod attached;
mod bots;
mod browser;
mod changes;
mod chat;
mod composer;
mod crash;
mod diff;
mod drafts;
mod drawer;
mod engine;
mod files;
mod look;
mod menu;
mod models;
mod older;
mod onward;
mod people;
mod picture;
mod places;
mod prose;
mod pull;
mod ready;
mod recall;
mod request;
mod review;
mod screen;
mod settings;
mod setup;
mod shell;
mod sidebar;
mod start;
mod state;
mod talk;
mod tint;
mod tree;
mod typing;
mod update;
mod view;
mod voices;
mod web;
mod welcome;

use rune::edit::{Key, KeyEvent};
use rune::{AppSpec, Chrome};
use state::{Panel, State, at_once};

const FONTS: &[&[u8]] = &[include_bytes!("../../../src/renderer/src/assets/fonts/Geist-Variable.woff2")];

fn keys(s: &mut State, event: &KeyEvent, tx: &mut rune::Tx) -> bool {
    if s.setup.is_some() {
        return s.setup_key(event, tx);
    }
    // A program reads Control J as a new line.
    if event.is_command('`') || event.is_command('j') && (cfg!(target_os = "macos") || !s.shells.focused) {
        if !s.shells.shown {
            s.page = None;
        }
        s.menu = None;
        s.toggle_shells(tx);
        return true;
    }
    // The program in front has the other keys, except the window's own on a Mac.
    if s.shells.focused && !(cfg!(target_os = "macos") && event.mods.cmd) {
        return false;
    }
    // The page has Escape and what a browser does with the keys it is given.
    if s.web.focused && event.key == Key::Escape {
        return false;
    }
    if event.is_command(',') {
        s.show_settings()
    } else if event.is_command('h') && (event.mods.shift || !cfg!(target_os = "macos")) {
        s.show_older(tx)
    } else if event.key == Key::Escape && s.menu.is_none() && s.page.is_some() {
        s.page = None
    } else if event.is_command('n') {
        if let Some(place) = s.here().map(String::from) {
            s.menu = None;
            s.start(place);
            at_once(tx)
        }
    } else if event.is_command('k') {
        s.menu = None;
        s.closed = false;
        tx.focus("search", true)
    } else if event.is_command('b') && event.mods.shift && s.bot_here().is_some() {
        s.menu = None;
        s.page = None;
        s.toggle(Panel::Bot)
    } else if event.is_command('b') && !event.mods.shift {
        s.closed = !s.closed
    } else if event.is_command('g') && event.mods.shift {
        s.menu = None;
        s.page = None;
        s.toggle(Panel::Changes)
    } else if event.is_command('e') && event.mods.shift {
        s.menu = None;
        s.page = None;
        s.toggle(Panel::Files)
    } else if event.is_command('u') && event.mods.shift {
        s.menu = None;
        s.page = None;
        s.toggle(Panel::Browser)
    } else if event.is_command('p') || (event.is_command('f') && event.mods.shift) {
        s.menu = None;
        s.page = None;
        s.panel = Some(Panel::Files);
        s.close_file();
        s.files.wanted.clear();
        tx.focus("find-file", false)
    } else if event.is_command('s') && s.page.is_none() && s.panel == Some(Panel::Files) {
        s.save_file(false)
    } else if event.is_command('[') && s.can_go(-1) {
        s.menu = None;
        s.go(-1);
        at_once(tx)
    } else if event.is_command(']') && s.can_go(1) {
        s.menu = None;
        s.go(1);
        at_once(tx)
    } else if event.is_command('.')
        || (event.key == Key::Escape && s.menu.is_none() && s.chat.as_ref().is_some_and(|chat| chat.working))
    {
        s.stop()
    } else if event.mods.alt && matches!(event.key, Key::Up | Key::Down) {
        s.menu = None;
        sidebar::step_chat(s, if event.key == Key::Up { -1 } else { 1 });
        at_once(tx)
    } else {
        return false;
    }
    true
}

fn main() {
    crash::install_panic_hook();
    if start::hand_over() {
        return;
    }
    // Linux finds the name, the icon and the pinned launcher of both windows by this.
    if start::has_full() {
        rune::set_app_id("ceruden-ide")
    }
    if !start::is_first() {
        return;
    }
    // The one build.rs puts in the program.
    #[cfg(windows)]
    rune::set_app_icon_resource(1);
    let app = rune::App::new(AppSpec::<State> {
        fonts: FONTS,
        families: ("Geist", "ui-monospace"),
        min_size: Some((640.0, 420.0)),
        setup: Some(|s, waker| {
            art::ready(waker.clone());
            s.wake = Some(waker.clone());
            engine::connect(s.inbox.clone(), s.start_gate.clone(), move || waker())
        }),
        poll: Some(|s, _, tx| s.poll(tx)),
        ..AppSpec::new("Ceruden", (1180.0, 780.0), State::new, view::view)
    })
    // The Mac's window buttons, level with the sidebar's title.
    .chrome(Chrome { traffic_lights: Some((14.0, 11.0)), ..Chrome::DEFAULT })
    .on_key_capture(keys)
    .on_close_request(|s, _| s.may_close())
    .on_close(State::closing)
    .on_focus(State::came_back)
    // The full app checks both before it acts on them.
    .on_open_url(|s, url, _| s.open_full(&[url.into()]))
    .on_open_files(|s, files, _| s.open_full(&files.iter().map(Into::into).collect::<Vec<_>>()))
    // Match main.css `-webkit-font-smoothing: antialiased` on macOS so 1x Geist glyphs stay crisp.
    .font_smoothing(if cfg!(target_os = "macos") {
        rune::FontSmoothing::Off
    } else {
        rune::FontSmoothing::default()
    });
    // Keep the focused caret solid so an idle window in front never wakes to blink.
    rune::set_caret_blink_timeout(std::time::Duration::ZERO);
    let _ = settings::SELF.set(app.handle());
    app.run();
}

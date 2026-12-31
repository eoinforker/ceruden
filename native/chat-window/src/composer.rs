//! Where the next message is written: which agent and model hears it, and on which branch.

use crate::agents;
use crate::art;
use crate::attached::{chips, landing, tray};
use crate::look::{Look, sheet};
use crate::menu::Menu;
use crate::state::State;
use crate::view::{CODE, COMPOSER, NAME, STRONG, reading, small_button};
use rune::{Color, El, Icon, Tx, col, icon, row, text, text_input};
use std::borrow::Cow;

pub fn composer(s: &State) -> El {
    let l = &sheet();
    let working = s.chat.as_ref().is_some_and(|chat| chat.working);
    let empty = s.draft.text.trim().is_empty();
    let hint: Cow<'_, str> = match s.bot_here() {
        _ if working => Cow::Borrowed("Add a message for when this is done"),
        Some(bot) => Cow::Owned(format!("Message {}", bot.name)),
        None => Cow::Borrowed("Ask anything"),
    };
    let field = text_input(&s.draft, COMPOSER)
        .key("draft")
        .label("Message")
        .placeholder(hint, l.quiet)
        .color(l.text)
        .caret(l.text, l.ring)
        .w_full()
        .min_h(22.0)
        .max_h(200.0)
        .on_edit(|s: &mut State| &mut s.draft)
        .on_input_paste(|s: &mut State, copied, tx| s.pasted(copied, tx))
        .on_submit(|s: &mut State, tx: &mut Tx| s.send(tx));
    let field = chips(field, l);
    let add = small_button("add", "Add pictures or files", &art::PLUS, l)
        .size(30.0, 30.0)
        .radius(15.0)
        .ml(-6.0)
        .on_press(|s: &mut State, tx: &mut Tx| s.choose_files(tx));
    let mut buttons = row().w_full().justify_end().center_y().gap(8.0).child(add).child(listener(s, l));
    if working {
        buttons =
            buttons.child(round("stop", "Stop", &art::STOP, l.soft, l.text, l).on_press(|s: &mut State| s.stop()));
    }
    let idle = empty || !s.starting() || (s.chat.is_none() && s.fresh.is_none());
    let (fill, ink) = if idle { (l.soft, l.quiet) } else { (l.strong, l.on_strong) };
    buttons = buttons.child(
        round("send", "Send", &art::UP, fill, ink, l).disabled(idle).on_press(|s: &mut State, tx: &mut Tx| s.send(tx)),
    );
    let mut whole = col().w_full().gap(6.0);
    if let Some(words) = &s.error {
        whole = whole.child(text(words.clone()).key("error").role("alert").font(NAME).color(l.bad).wrap().w_full())
    }
    if s.dropping {
        whole = whole.child(landing(l))
    }
    whole = whole.child(
        col()
            .w_full()
            .gap(14.0)
            .pt(14.0)
            .pl(16.0)
            .pr(8.0)
            .pb(8.0)
            .radius(18.0)
            .border(
                1.0,
                if s.dropping {
                    l.ring
                } else if s.draft.focused {
                    l.ring.alpha(0.6)
                } else {
                    l.edge
                },
            )
            .fill(l.raised)
            .shadow(2.0, 10.0, Color::srgba(if l.dark { 0x0000_0040 } else { 0x2620_140d }))
            .key("box")
            .on_press(|_: &mut State, tx: &mut Tx| tx.focus("draft", false))
            .children(tray(s, l))
            .child(field)
            .child(buttons),
    );
    let place = s.here().and_then(|here| s.places.iter().find(|place| place.id == here));
    let branch = place.map(|place| place.branch.as_str()).filter(|branch| !branch.is_empty());
    let mut under = row().h(24.0).pl(16.0).gap(6.0).center_y();
    if let Some(place) = place.filter(|_| s.fresh.is_some() && s.bot_here().is_none()) {
        under = under.child(crate::places::chip(s, place, l))
    }
    if let Some(branch) = branch {
        under = under
            .child(icon(&art::BRANCH, 12.0).color(l.quiet))
            .child(text(branch.to_string()).font(CODE).color(l.quiet).truncate());
    } else if let Some(place) = place.filter(|_| s.fresh.is_none()) {
        under = under.child(text(s.beneath(place)).font(NAME).color(l.quiet).truncate());
    }
    reading(whole.child(under)).pt(4.0).pb(8.0)
}

/// The agent's logo and the model it answers with, which can be changed.
fn listener(s: &State, l: &Look) -> El {
    let Some((agent, name, effort)) = s.voice_words() else { return row().grow(1.0) };
    let mut pill = row()
        .key("model")
        .h(30.0)
        .px(8.0)
        .gap(6.0)
        .center_y()
        .radius(8.0)
        .child(agents::logo(&agent, 14.0, l))
        .child(text(name).font(STRONG).color(l.text).truncate().shrink())
        .children(effort.map(|effort| text(effort).font(NAME).color(l.quiet).truncate()));
    if s.has_voices() {
        pill = pill
            .role("button")
            .label("Model")
            .focusable(true)
            .hover_fill(l.hover)
            .focus_ring(2.0, 0.0, l.ring)
            .child(icon(&art::DOWN, 13.0).color(l.quiet))
            .expanded(s.menu == Some(Menu::Models))
            .on_press(|s: &mut State| s.open_voices());
    }
    row().grow(1.0).justify_end().child(pill)
}

pub fn capital(name: &str) -> String {
    let mut letters = name.chars();
    letters.next().map(|first| first.to_uppercase().chain(letters).collect()).unwrap_or_default()
}

fn round(key: &str, label: &'static str, picture: &'static Icon, fill: Color, ink: Color, l: &Look) -> El {
    row()
        .key(key.to_string())
        .role("button")
        .label(label)
        .help(label)
        .focusable(true)
        .size(32.0, 32.0)
        .center()
        .radius(16.0)
        .fill(fill)
        .focus_ring(2.0, 1.0, l.ring)
        .child(icon(picture, 16.0).color(ink))
}

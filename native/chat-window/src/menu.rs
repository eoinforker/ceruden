//! Ceruden's own small menu, the same on every system.

use crate::art;
use crate::look::{Look, THEMES};
use crate::state::State;
use crate::view::NAME;
use rune::{Align, Color, El, ScrollSpec, Side, col, el, icon, row, text};

#[derive(Clone, Copy, PartialEq)]
pub enum Menu {
    Models,
    Themes,
    Places,
}

/// The open menu, above the button that opened it.
pub fn menu(s: &State, l: &Look) -> Option<El> {
    let open = s.menu?;
    let mut list = col().key("menu-list").w_full().padding(4.0).gap(1.0);
    let under = match open {
        Menu::Models => {
            list = crate::voices::list(s, list, l);
            "model"
        }
        Menu::Themes => {
            let names = std::iter::once("Same as my computer").chain(THEMES.iter().map(|theme| theme.name));
            for (at, name) in names.enumerate() {
                let theme = at.checked_sub(1);
                list = list.child(item(at, name, s.theme == theme, l).on_press(move |s: &mut State| {
                    s.menu = None;
                    s.dress(theme)
                }))
            }
            "themes"
        }
        Menu::Places => {
            list = crate::places::list(s, list, l);
            "where"
        }
    };
    let (label, wide, end) = match open {
        Menu::Models => ("Model", 264.0, Align::End),
        Menu::Themes => ("Theme", 220.0, Align::End),
        Menu::Places => ("Where it works", 264.0, Align::Start),
    };
    Some(
        col()
            .key("menu")
            .role("menu")
            .label(label)
            .modal(true, |s: &mut State| s.menu = None)
            .focus_group()
            .w(wide)
            .max_h(380.0)
            .radius(12.0)
            .border(1.0, l.edge)
            .fill(l.raised)
            .shadow(8.0, 28.0, Color::srgba(if l.dark { 0x0000_0080 } else { 0x2620_1429 }))
            .anchored(under, Side::Top, end, 6.0)
            .child(list.max_h(378.0).scroll(ScrollSpec::default())),
    )
}

pub fn item(at: usize, name: &str, on: bool, l: &Look) -> El {
    row()
        .key(format!("item-{at}"))
        .role("menuitemradio")
        .checked(on)
        .label(name.to_string())
        .focusable(true)
        .w_full()
        .h(30.0)
        .px(9.0)
        .gap(8.0)
        .center_y()
        .radius(8.0)
        .hover_fill(l.hover)
        .focus_ring(2.0, -1.0, l.ring)
        .child(text(name.to_string()).font(NAME).color(l.text).truncate().grow(1.0).shrink())
        .child(if on { icon(&art::CHECK, 14.0).color(l.text) } else { el().size(14.0, 14.0) })
}

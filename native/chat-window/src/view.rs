//! The window: the sidebar on Ceruden's canvas, the chat on its own sheet, the strip below.

use crate::art;
use crate::bots::bot_panel;
use crate::browser::browser;
use crate::changes::changes;
use crate::composer::composer;
use crate::drawer::drawer;
use crate::look::{Look, sheet, side, wear};
use crate::menu::{Menu, menu};
use crate::older::older;
use crate::request::now;
use crate::settings::{Page, settings};
use crate::sidebar::{WIDE as WIDE_LIST, fresh, sidebar, strip, tabs};
use crate::state::{Panel, State};
use crate::talk::{history, starting};
use crate::tree::files;
use crate::welcome::welcome;
use rune::tok::{Family, TextStyle};
use rune::{Color, Cx, El, Icon, LoopSpec, col, el, icon, row, text};

pub const BODY: TextStyle = style(14.0, 400.0, 22.0);
pub const COMPOSER: TextStyle = style(15.0, 500.0, 22.0);
pub const HEADING: TextStyle = style(16.0, 600.0, 24.0);
pub const NAME: TextStyle = style(13.0, 400.0, 18.0);
pub const STRONG: TextStyle = style(13.0, 500.0, 18.0);
pub const SMALL: TextStyle = style(12.0, 400.0, 16.0);
pub const CODE: TextStyle = TextStyle { family: Family::Mono, tracking: 0.0, ..style(12.5, 400.0, 19.0) };
const READING: f32 = 736.0;
/// The least a chat and a panel beside it each need.
const NARROWEST: f32 = 400.0;

pub const fn style(size: f32, weight: f32, line_height: f32) -> TextStyle {
    let tracking = if size <= 16.0 { 0.2 } else { 0.0 };
    TextStyle { line_height, tracking, features: "'tnum' 1", ..TextStyle::new(size, weight) }
}

pub fn hex(color: &str) -> Color {
    Color::srgb(u32::from_str_radix(color.trim_start_matches('#'), 16).unwrap_or(0x808080))
}

pub fn view(s: &State, cx: &mut Cx<State>) -> El {
    wear(s.theme.unwrap_or(usize::from(cx.system_dark())));
    let (l, canvas) = (sheet(), side());
    let inset = cx.titlebar_inset();
    let inside = match (&s.chat, &s.fresh) {
        (Some(chat), _) if s.sending().next().is_some() && !chat.loaded => starting(s, &l),
        (Some(chat), _) => history(s, chat, &l),
        (None, Some(_)) => fresh(s, &l),
        _ if s.trouble.is_some() => middle("", &l),
        _ if s.listed => middle("No chats yet", &l),
        _ => middle("Opening your chats…", &l),
    };
    let main = col()
        .grow(1.0)
        .min_w(0.0)
        .h_full()
        .radius(if s.closed { 0.0 } else { 12.0 })
        .fill(l.sheet)
        .border(1.0, canvas.line);
    let chat = || {
        col()
            .key("chat")
            .grow(1.0)
            .min_w(0.0)
            .min_h(0.0)
            .on_drop_files(|s: &mut State, files, tx| s.dropped(files, tx))
            .on_drop_hover(|s: &mut State, over, tx| s.hover(over, tx))
            .on_drop_move(|s: &mut State, at, tx| s.aim(at.window_x, at.window_y, tx))
            .child(tabs(s, inset, &l))
            .child(inside)
            .child(composer(s))
    };
    let (wide, tall) = cx.window_size();
    let room = wide - if s.closed { 0.0 } else { WIDE_LIST };
    let beside = s.panel.filter(|_| s.page.is_none()).and_then(|panel| match panel {
        Panel::Changes => Some(changes(s, &l)),
        Panel::Files => Some(files(s, &l)),
        Panel::Browser => Some(browser(s, &l)),
        Panel::Bot => s.bot_here().map(|bot| bot_panel(s, bot, &l)),
    });
    let main = match beside {
        _ if s.page == Some(Page::Settings) => main.child(settings(s, inset, &l)),
        _ if s.page == Some(Page::Older) => main.child(older(s, inset, &l)),
        None => main.child(chat()),
        Some(panel) if room < NARROWEST * 2.0 => main.child(panel.w_full().grow(1.0)),
        Some(panel) => main.child(
            row()
                .w_full()
                .grow(1.0)
                .min_h(0.0)
                .child(chat())
                .child(el().w(1.0).h_full().fill(l.line))
                .child(panel.w((room * 0.5).clamp(NARROWEST, 620.0))),
        ),
    };
    let main = main.children((s.shells.shown && s.page.is_none()).then(|| drawer(s, tall, &l)));
    let mut body = row().w_full().grow(1.0).min_h(0.0);
    if !s.closed {
        body = body.child(sidebar(s, inset))
    }
    if s.setup.is_some() {
        return welcome(s, cx, &l).children(menu(s, &l));
    }
    let below = if s.menu == Some(Menu::Themes) { canvas } else { l };
    col()
        .key("app")
        .w_full()
        .h_full()
        .fill(canvas.canvas)
        .child(body.child(main))
        .child(strip(s))
        .children(s.mark.map(|[x, y, wide, tall]| el().absolute(x, y).size(wide, tall).radius(1.0).fill(l.ring)))
        .children(menu(s, &below))
}

pub fn middle(words: &str, l: &Look) -> El {
    col().w_full().grow(1.0).center().child(text(words.to_string()).font(BODY).color(l.quiet))
}

/// What stands beside the chat, or in its place when there is little room.
pub fn panel(key: &'static str, label: &'static str) -> El {
    col().key(key).role("region").label(label).h_full().min_w(0.0)
}

pub fn panel_head() -> El {
    row().w_full().h(40.0).pl(16.0).pr(8.0).gap(8.0).center_y().window_drag()
}

pub fn small_button(key: &str, label: &'static str, picture: &'static Icon, l: &Look) -> El {
    row()
        .key(key.to_string())
        .role("button")
        .label(label)
        .help(label)
        .focusable(true)
        .size(24.0, 24.0)
        .center()
        .radius(6.0)
        .hover_fill(l.hover)
        .focus_ring(2.0, 0.0, l.ring)
        .child(icon(picture, 14.0).color(l.quiet))
}

pub fn spinner(size: f32, ink: Color) -> El {
    icon(&art::SPIN, size).key("spin").color(ink).looping(LoopSpec::rotation(1.0))
}

/// How long ago, or as it reads in a sentence.
pub fn age(at: f64, sentence: bool) -> String {
    let minutes = ((now() - at) / 60_000.0).max(0.0) as u64;
    let short = match minutes {
        0 => return if sentence { "Just now" } else { "now" }.into(),
        1..60 => format!("{minutes}m"),
        60..1440 => format!("{}h", minutes / 60),
        _ => format!("{}d", minutes / 1440),
    };
    if sentence { format!("{short} ago") } else { short }
}

/// Centres one thing at reading width.
pub fn reading(child: El) -> El {
    row().w_full().justify_center().px(24.0).py(6.0).child(col().w_full().max_w(READING).child(child))
}

pub fn plain(key: &str, words: &'static str, l: &Look) -> El {
    row()
        .key(key.to_string())
        .role("button")
        .focusable(true)
        .h(28.0)
        .px(10.0)
        .center()
        .radius(8.0)
        .hover_fill(l.soft)
        .focus_ring(2.0, 0.0, l.ring)
        .child(text(words).font(NAME).color(l.quiet))
}

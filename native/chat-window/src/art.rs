//! Ceruden's pictures: the fox, project folders, workspace marks, bots and agent logos.

use crate::look::{Look, shade};
use rune::image::{Image, ImageCache};
use rune::{El, Icon, OwnedIcon, Transition, col, el, icon, row, text};
use std::cell::{OnceCell, RefCell};
use std::collections::HashMap;
use std::sync::Arc;

macro_rules! icons { ($($name:ident $body:literal)*) => { $(pub static $name: Icon = Icon { name: stringify!($name), view: 24.0,
    body: concat!(r#"<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">"#, $body, "</g>") };)* } }
icons! {
    PLUS r#"<path d="M5 12h14M12 5v14"/>"#
    EXPAND r#"<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>"#
    UP r#"<path d="m5 12 7-7 7 7M12 19V5"/>"#
    CHEVRON r#"<path d="m9 18 6-6-6-6"/>"#
    DOWN r#"<path d="m6 9 6 6 6-6"/>"#
    UPWARD r#"<path d="m18 15-6-6-6 6"/>"#
    ON r#"<path d="M5 12h14M12 5l7 7-7 7"/>"#
    CHECK r#"<path d="M20 6 9 17l-5-5"/>"#
    CROSS r#"<path d="M18 6 6 18M6 6l12 12"/>"#
    SEARCH r#"<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>"#
    PANEL r#"<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>"#
    COPY r#"<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>"#
    FOLDER r#"<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>"#
    CHANGES r#"<path d="M12 3v14M5 10h14M5 21h14"/>"#
    AGAIN r#"<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>"#
    COMPASS r#"<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/>"#
    TAKE r#"<path d="M14 9 9 4 4 9"/><path d="M20 20h-7a4 4 0 0 1-4-4V4"/>"#
    SHELL r#"<path d="m4 17 6-6-6-6M12 19h8"/>"#
    BRANCH r#"<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>"#
    FILE r#"<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 12.5 8 15l2 2.5M14 12.5l2 2.5-2 2.5"/>"#
    TALK r#"<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>"#
    UNDO r#"<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>"#
    SPARK r#"<rect width="16" height="12" x="4" y="8" rx="3"/><path d="M12 8V4M9 13v2M15 13v2M2 14h2M20 14h2"/>"#
    SPIN r#"<path d="M21 12a9 9 0 1 1-6.219-8.56"/>"#
    HOUSE r#"<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>"#
    CLOCK r#"<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>"#
    GLOBE r#"<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>"#
    BACK r#"<path d="m12 19-7-7 7-7M19 12H5"/>"#
    AHEAD r#"<path d="M5 12h14M12 5l7 7-7 7"/>"#
    TUNE r#"<path d="M10 5H3M12 19H3M14 3v4M16 17v4M21 12h-9M21 19h-5M21 5h-7M8 10v4M8 12H3"/>"#
    STOP r#"<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/>"#
}

pub static FOX: Icon = Icon::svg(
    "fox",
    r#"<svg viewBox="2 2 60 60"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M24 22 L16 10 L8 26.8 V30 L32 54 L56 30 V26.8 L48 10 L40 22" stroke-width="8"/><path d="M18.8 29.6q3.2 3 6.4 0M38.8 29.6q3.2 3 6.4 0" stroke-width="4"/><path d="M28.8 40.8H35.2L32 45Z" fill="currentColor" stroke-width="2.8"/></g></svg>"#,
);

pub const PLAIN: &str = "#737373";
/// In the order Auto hands them out.
pub const COLORS: [&str; 7] = ["#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6"];
const PHOTOS_HELD: usize = 48;
const SKY: &str = "#b3dbf4";

thread_local! {
    static MADE: RefCell<HashMap<String, OwnedIcon>> = RefCell::default();
    static PICTURES: OnceCell<ImageCache> = const { OnceCell::new() };
    static MASCOTS: RefCell<HashMap<&'static str, Image>> = RefCell::default();
    /// Pictures in messages, by where they are.
    static PHOTOS: RefCell<HashMap<String, Image>> = RefCell::default();
    static GLYPHS: OnceCell<Vec<[&'static str; 2]>> = const { OnceCell::new() };
}

pub fn ready(waker: Arc<dyn Fn() + Send + Sync>) {
    PICTURES.with(|held| held.set(ImageCache::new(waker)).ok());
}

/// A picture on this computer, made small away from the window; its shape is known once it is ready.
pub fn photo(path: &str) -> Option<Image> {
    PHOTOS.with_borrow_mut(|held| {
        if let Some(image) = held.get(path) {
            return Some(image.clone());
        }
        if held.len() >= PHOTOS_HELD {
            held.clear()
        }
        let image = PICTURES.with(|cache| cache.get().map(|cache| cache.file_scaled(path, 240.0, 2.0)))?;
        held.insert(path.into(), image.clone());
        Some(image)
    })
}

/// How many are ready to show, so the window lays itself out again when one arrives.
pub fn photos_ready() -> usize {
    PHOTOS.with_borrow(|held| held.values().filter(|image| image.is_ready() || image.error().is_some()).count())
}

fn made(key: String, make: impl FnOnce() -> String) -> OwnedIcon {
    MADE.with_borrow_mut(|made| made.entry(key).or_insert_with_key(|key| OwnedIcon::svg(key.as_str(), make())).clone())
}

/// The app's own list of marks: a line and a fainter second line each.
fn with_glyphs<T>(read: impl FnOnce(&[[&'static str; 2]]) -> T) -> T {
    GLYPHS.with(|held| {
        read(held.get_or_init(|| {
            include_str!("../../../src/renderer/src/components/sidebar/workspace-card/crew/workspace-glyph-art.ts")
                .lines()
                .filter_map(|line| {
                    let mut parts = line.split_once(": [")?.1.split('\'');
                    Some([parts.nth(1)?, parts.nth(1)?])
                })
                .collect()
        }))
    })
}

pub fn glyph_count() -> usize {
    with_glyphs(<[_]>::len)
}

/// One piece of work's own mark, in its project's colour.
pub fn mark(glyph: usize, color: &str, size: f32) -> El {
    let made = made(format!("mark-{glyph}-{color}"), || {
        let [line, second] = with_glyphs(|all| all[glyph % all.len()]);
        let turn = [0.0, 24.0, -24.0][glyph % 3];
        let tone = |lightness, chroma| shade(color, lightness, chroma, turn);
        let mut body = format!(
            r#"<svg viewBox="0 0 32 32"><defs><clipPath id="c"><rect width="32" height="32" rx="8"/></clipPath></defs><g clip-path="url(#c)" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M0 0h32v32H0z" fill="{}"/>"#,
            tone(0.42, 0.12)
        );
        for (width, lightness) in [(25.0, 0.5), (18.5, 0.6), (12.5, 0.71)] {
            body += &format!(r#"<path d="{line}{second}" stroke-width="{width}" stroke="{}"/>"#, tone(lightness, 0.15));
        }
        body += &format!(r#"<path d="{second}" stroke-width="4" stroke="{}"/>"#, tone(0.9, 0.07));
        body + &format!(r##"<path d="{line}" stroke-width="4.2" stroke="#fdf8ef"/></g></svg>"##)
    });
    icon(made, size)
}

#[derive(Clone, PartialEq)]
pub enum Front {
    Letters(String),
    House,
    Emoji(String),
}

/// A project: a folder in its colour, with its letters or picture on the front.
pub fn folder(front: &Front, color: &str) -> El {
    let made = made(format!("folder-{color}"), || {
        let tone = |lightness, chroma| shade(color, lightness, chroma, 0.0);
        format!(
            r##"<svg viewBox="1 1.5 30 30"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop stop-color="{}"/><stop offset="1" stop-color="{}"/></linearGradient></defs><path d="M2 8a4 4 0 0 1 4-4h5.6a4 4 0 0 1 2.9 1.2L16 6.8A4 4 0 0 0 18.9 8H26a4 4 0 0 1 4 4v12H2Z" fill="{}"/><rect x="5" y="9" width="22" height="12" rx="2" fill="#fefcf7"/><path d="M2 16a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4Z" fill="url(#f)"/></svg>"##,
            tone(0.82, 0.13),
            tone(0.7, 0.16),
            tone(0.56, 0.15)
        )
    });
    let ink = crate::view::hex(&shade(color, 0.28, 0.08, 0.0));
    let on = match front {
        Front::Letters(letters) => text(letters.clone()).font(crate::view::style(9.5, 700.0, 10.0)).color(ink),
        Front::House => icon(&HOUSE, 10.0).color(ink),
        Front::Emoji(emoji) => text(emoji.clone()).font(crate::view::style(11.0, 400.0, 12.0)),
    };
    el().size(24.0, 24.0)
        .child(icon(made, 24.0).absolute(0.0, 0.0))
        .child(row().absolute(0.0, 9.0).size(24.0, 12.0).center().child(on))
}

macro_rules! mascots { ($($id:literal)*) => { [$(($id, include_bytes!(concat!("../art/", $id, ".webp")).as_slice())),*] } }
static MASCOT_FILES: [(&str, &[u8]); 20] =
    mascots!("A1" "B1" "D1" "E1" "F1" "G1" "H1" "H2" "I1" "J1" "K2" "L2" "M1" "N1" "O1" "P3" "Q1" "R3" "S2" "T1");

/// A bot and its work drawn large, as on the app's first-run screens: its colour, picture and pattern.
pub struct Scene {
    pub ground: &'static str,
    name: &'static str,
    bot: &'static [u8],
    pattern: &'static str,
}

macro_rules! scene {
    ($ground:literal $bot:literal $pattern:literal) => {
        Scene {
            ground: $ground,
            name: $bot,
            bot: include_bytes!(concat!("../../../src/shared/bot-mascots/", $bot, ".webp")),
            pattern: include_str!(concat!("../art/pattern-", $pattern, ".svg")),
        }
    };
}
pub static SCENES: [Scene; 4] = [
    scene!("#c9b8e8" "R3" "dependency-updates"),
    scene!("#f8cfa8" "K2" "bug-investigation"),
    scene!("#f6e3a1" "I1" "pr-review"),
    scene!("#f7c6d0" "F1" "design-review"),
];

/// Rises into place, and is simply gone when it leaves.
pub fn arrive(from: f32) -> Transition {
    Transition::asymmetric(Transition::offset(0.0, from).combined(Transition::opacity()), Transition::none())
}

impl Scene {
    pub fn draw(&'static self, wide: f32, tall: f32) -> El {
        // In steps, so dragging the window's edge does not redraw the pattern each time.
        let side = (wide.max(tall) / 160.0).ceil() * 160.0;
        let pattern = made(format!("scene-{}-{side}", self.name), || {
            self.pattern.replacen("-1000 -2000 2000 2000", &format!("{} -{side} {side} {side}", -side / 2.0), 1)
        });
        let bot = (wide * 0.8).min(tall * 0.6).min(460.0);
        let image = MASCOTS.with_borrow_mut(|held| {
            if !held.contains_key(self.name) {
                held.insert(self.name, PICTURES.with(|cache| cache.get().map(|cache| cache.load(self.bot)))?);
            }
            held.get(self.name).cloned()
        });
        el().size(wide, tall)
            .clip_rounded(0.0)
            .fill(crate::view::hex(self.ground))
            .child(icon(pattern, side).absolute((wide - side) / 2.0, tall - side))
            .children(image.map(|image| {
                el().key(self.name)
                    .size(bot, bot)
                    .absolute((wide - bot) / 2.0, tall - bot)
                    .transition(arrive(bot * 0.5))
                    .pixels(image.pixels())
            }))
    }
}

/// A bot's own picture; one that was uploaded shows as its letter.
pub fn bot(avatar: &str, color: Option<&str>, name: &str, l: &Look) -> El {
    let tile = row().size(32.0, 32.0).radius(8.0).center();
    let found = avatar.strip_prefix("mascot:").and_then(|id| MASCOT_FILES.iter().find(|(known, _)| *known == id));
    let Some((id, bytes)) = found else {
        let short = avatar.is_empty() || avatar.contains(':');
        let words = if short { name.chars().take(1).collect::<String>().to_uppercase() } else { avatar.into() };
        return tile.fill(l.soft).child(text(words).font(crate::view::STRONG).color(l.text));
    };
    let tile = tile.fill(crate::view::hex(color.unwrap_or(SKY)));
    let image = MASCOTS.with_borrow_mut(|held| {
        if !held.contains_key(id) {
            held.insert(id, PICTURES.with(|cache| cache.get().map(|cache| cache.load(*bytes)))?);
        }
        held.get(id).cloned()
    });
    match image {
        Some(image) => tile.child(el().size(32.0, 32.0).radius(8.0).pixels(image.pixels())),
        None => tile,
    }
}

/// A small picture that comes with the window.
pub fn small(id: &'static str, bytes: &'static [u8], size: f32) -> Option<El> {
    let image = MASCOTS.with_borrow_mut(|held| {
        if !held.contains_key(id) {
            held.insert(id, PICTURES.with(|cache| cache.get().map(|cache| cache.load(bytes)))?);
        }
        held.get(id).cloned()
    })?;
    Some(el().size(size, size).radius(2.0).pixels(image.pixels()))
}

pub fn letter(name: &str, size: f32, l: &Look) -> El {
    col().size(size, size).center().radius(3.0).fill(l.soft).child(
        text(name.chars().take(1).collect::<String>().to_uppercase())
            .font(crate::view::style(size * 0.64, 600.0, size))
            .color(l.quiet),
    )
}

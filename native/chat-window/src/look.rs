//! Ceruden's themes, read from the same files the app reads.

use rune::Color;
use rune_highlights::Token;
use serde_json::Value;
use std::cell::{Cell, RefCell};
use std::sync::OnceLock;

pub struct Theme {
    pub id: &'static str,
    pub name: &'static str,
    pub dark: bool,
    side: &'static str,
    sheet: &'static str,
    shell: &'static str,
}

macro_rules! theme {
    ($file:literal) => {
        include_str!(concat!("../../../resources/plugins/launch/perient.perient-themes/themes/", $file, ".json"))
    };
}
macro_rules! shell {
    ($file:literal) => {
        include_str!(concat!("../../../resources/plugins/launch/perient.perient-themes/terminal/", $file, ".json"))
    };
}
const DAYLIGHT: &str = theme!("perient-daylight");
const NIGHT: &str = theme!("perient-night");

const fn plain(id: &'static str, name: &'static str, dark: bool, source: &'static str, shell: &'static str) -> Theme {
    Theme { id, name, dark, side: source, sheet: source, shell }
}

pub const THEMES: [Theme; 8] = [
    plain("daylight", "Daylight", false, DAYLIGHT, shell!("perient-daylight")),
    plain("night", "Night", true, NIGHT, shell!("perient-night")),
    Theme { id: "split", name: "Split", dark: true, side: NIGHT, sheet: DAYLIGHT, shell: shell!("perient-daylight") },
    plain("hazel", "Hazel", true, theme!("perient-hazel"), shell!("perient-hazel")),
    plain("north", "North", true, theme!("perient-north"), shell!("perient-north")),
    plain("wisteria", "Wisteria", true, theme!("perient-wisteria"), shell!("perient-wisteria")),
    plain("paper", "Paper", false, theme!("herdr-paper"), shell!("herdr-paper")),
    plain("moss", "Moss", true, theme!("herdr-moss"), shell!("herdr-moss")),
];
/// The three offered as swatches; the rest are in the menu beside them.
pub const QUICK: usize = 3;

#[derive(Clone, Copy)]
pub struct Look {
    pub dark: bool,
    pub canvas: Color,
    pub sheet: Color,
    pub raised: Color,
    pub text: Color,
    pub quiet: Color,
    pub hover: Color,
    pub picked: Color,
    pub soft: Color,
    pub line: Color,
    pub edge: Color,
    pub ring: Color,
    pub strong: Color,
    pub on_strong: Color,
    pub link: Color,
    pub said: Color,
    pub code: Color,
    pub inline: Color,
    pub added: Color,
    pub removed: Color,
    pub bad: Color,
    pub busy: Color,
    pub ask: Color,
}

fn read(source: &str, dark: bool) -> Look {
    let file: Value = serde_json::from_str(source).unwrap_or_default();
    let c = |name: &str| {
        let hex = file["tokens"][name].as_str().unwrap_or_default().trim_start_matches('#');
        Color::srgb(u32::from_str_radix(hex, 16).unwrap_or(0x808080))
    };
    let state = |light, night| Color::srgb(if dark { night } else { light });
    Look {
        dark,
        canvas: c("--worktree-sidebar"),
        sheet: c("--background"),
        raised: if dark { c("--card") } else { c("--background") },
        text: c("--foreground"),
        quiet: c("--muted-foreground"),
        hover: c("--worktree-sidebar-accent"),
        picked: c("--worktree-sidebar-active"),
        soft: c("--muted"),
        line: c("--border"),
        edge: c("--floating-border"),
        ring: c("--ring"),
        strong: c("--primary"),
        on_strong: c("--primary-foreground"),
        link: c("--text-link"),
        said: c("--chat-user-message"),
        code: c("--chat-code-block"),
        inline: c("--chat-inline-code"),
        added: c("--diff-added"),
        removed: c("--diff-removed"),
        bad: state(0xe40014, 0xff6568),
        busy: state(0x13683f, 0x67c6ff),
        ask: state(0xc25b1c, 0xf09e65),
    }
}

/// A terminal's colours, as the theme has them.
#[derive(Clone, Copy, Default, PartialEq)]
pub struct Inks {
    pub sixteen: [u32; 16],
    pub text: u32,
    pub ground: u32,
    pub cursor: u32,
    pub selected: u32,
}

fn read_inks(source: &str) -> Inks {
    const NAMES: [&str; 8] = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];
    const BRIGHT: [&str; 8] = [
        "brightBlack",
        "brightRed",
        "brightGreen",
        "brightYellow",
        "brightBlue",
        "brightMagenta",
        "brightCyan",
        "brightWhite",
    ];
    let file: Value = serde_json::from_str(source).unwrap_or_default();
    let c = |name: &str| {
        let hex = file["terminal"][name].as_str().unwrap_or_default().trim_start_matches('#');
        u32::from_str_radix(hex, 16).unwrap_or(0x808080)
    };
    Inks {
        sixteen: std::array::from_fn(|at| c(if at < 8 { NAMES[at] } else { BRIGHT[at - 8] })),
        text: c("foreground"),
        ground: c("background"),
        cursor: c("cursor"),
        selected: c("selectionBackground"),
    }
}

pub fn inks() -> Inks {
    INKS.get()
}

type Pair = (Look, Look);

fn pair(theme: usize) -> Pair {
    let Theme { side, sheet, dark, .. } = THEMES[theme];
    let first = read(side, dark);
    (first, if std::ptr::eq(side, sheet) { first } else { read(sheet, !dark) })
}

/// A theme's sidebar and sheet, to picture it without wearing it.
pub fn sample(theme: usize) -> Pair {
    static ALL: OnceLock<Vec<Pair>> = OnceLock::new();
    ALL.get_or_init(|| (0..THEMES.len()).map(pair).collect())[theme]
}

thread_local! {
    static NOW: Cell<Option<(usize, Pair)>> = const { Cell::new(None) };
    static INKS: Cell<Inks> = Cell::new(Inks::default());
    /// The sheet's colour for each kind of code.
    static TINTS: RefCell<Vec<Option<Color>>> = const { RefCell::new(Vec::new()) };
}

/// The theme files name kinds of code the way editors do, the lexers in a shorter way.
fn scope(token: &str) -> Option<&'static str> {
    let first = token.split('.').next().unwrap_or(token);
    Some(match token {
        "keyword.operator" => "keyword.operator",
        "string.regex" => "string.regexp",
        "string.escape" => "constant.character.escape",
        "variable.special" => "constant",
        _ => match first {
            "comment" => "comment",
            "keyword" | "preproc" => "keyword",
            "string" => "string",
            "number" | "boolean" | "constant" => "constant",
            "function" => "entity.name.function",
            "type" | "constructor" | "enum" | "namespace" | "variant" => "entity.name.type",
            "tag" => "entity.name.tag",
            "attribute" => "entity.other.attribute-name",
            "label" => "entity.name.label",
            "title" => "markup.heading",
            "link_text" | "link_uri" | "link" => "markup.underline.link",
            "operator" | "punctuation" => "keyword.operator",
            _ => return None,
        },
    })
}

fn tints(source: &str) -> Vec<Option<Color>> {
    let file: Value = serde_json::from_str(source).unwrap_or_default();
    let kinds = file["tokenColors"].as_array().cloned().unwrap_or_default();
    let color = |scope: &str| {
        let kind = kinds.iter().find(|kind| match &kind["scope"] {
            Value::Array(all) => all.iter().any(|one| one == scope),
            one => one == scope,
        })?;
        let hex = kind["settings"]["foreground"].as_str()?.trim_start_matches('#');
        u32::from_str_radix(hex, 16).ok().map(Color::srgb)
    };
    Token::all().map(|token| color(scope(token.name())?)).collect()
}

/// How code of this kind looks, unless it is plain.
pub fn tint(token: Token) -> Option<Color> {
    TINTS.with_borrow(|all| all.get(token.index()).copied().flatten())
}

/// Picks what everything drawn from here on wears.
pub fn wear(theme: usize) {
    if NOW.get().is_none_or(|(worn, _)| worn != theme) {
        let Theme { sheet, shell, .. } = THEMES[theme];
        INKS.set(read_inks(shell));
        TINTS.set(tints(sheet));
        NOW.set(Some((theme, sample(theme))))
    }
}

/// The sidebar and the strip along the bottom.
pub fn side() -> Look {
    NOW.get().map_or_else(|| read(DAYLIGHT, false), |(_, (side, _))| side)
}

/// The chat itself; list rows are built after the view returns, so it is kept here.
pub fn sheet() -> Look {
    NOW.get().map_or_else(|| read(DAYLIGHT, false), |(_, (_, sheet))| sheet)
}

/// A colour's shade in the app's own way: its hue, at another lightness and at most this strong.
pub fn shade(hex: &str, lightness: f32, chroma: f32, turn: f32) -> String {
    let n = u32::from_str_radix(hex.trim_start_matches('#'), 16).unwrap_or(0x737373);
    let part = |shift: u32| {
        let c = (n >> shift & 255) as f32 / 255.0;
        if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
    };
    let (r, g, b) = (part(16), part(8), part(0));
    let l = (0.412_221_46 * r + 0.536_332_55 * g + 0.051_445_995 * b).cbrt();
    let m = (0.211_903_5 * r + 0.680_699_5 * g + 0.107_396_96 * b).cbrt();
    let s = (0.088_302_46 * r + 0.281_718_85 * g + 0.629_978_7 * b).cbrt();
    let a = 1.977_998_5 * l - 2.428_592_2 * m + 0.450_593_7 * s;
    let b = 0.025_904_038 * l + 0.782_771_77 * m - 0.808_675_77 * s;
    let (own, hue) = (a.hypot(b), b.atan2(a) + turn.to_radians());
    let mut chroma = own.min(chroma);
    loop {
        let (a, b) = (chroma * hue.cos(), chroma * hue.sin());
        let l = (lightness + 0.396_337_78 * a + 0.215_803_76 * b).powi(3);
        let m = (lightness - 0.105_561_346 * a - 0.063_854_17 * b).powi(3);
        let s = (lightness - 0.089_484_18 * a - 1.291_485_5 * b).powi(3);
        let rgb = [
            4.076_741_7 * l - 3.307_711_6 * m + 0.230_969_94 * s,
            -1.268_438 * l + 2.609_757_4 * m - 0.341_319_4 * s,
            -0.004_196_086_3 * l - 0.703_418_6 * m + 1.707_614_7 * s,
        ];
        if chroma <= 0.001 || rgb.iter().all(|c| (-0.002..=1.002).contains(c)) {
            let [r, g, b] = rgb.map(|c| {
                let c = c.clamp(0.0, 1.0);
                let c = if c <= 0.003_130_8 { c * 12.92 } else { 1.055 * c.powf(1.0 / 2.4) - 0.055 };
                (c * 255.0).round() as u8
            });
            return format!("#{r:02x}{g:02x}{b:02x}");
        }
        chroma *= 0.96
    }
}

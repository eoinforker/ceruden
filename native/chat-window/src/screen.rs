//! What a terminal shows: the program's output kept as cells, and drawn row by row.

use crate::look::{Inks, inks};
use alacritty_terminal::event::{Event, EventListener};
use alacritty_terminal::grid::{Dimensions, Scroll};
use alacritty_terminal::index::{Column, Line, Point, Side};
use alacritty_terminal::selection::{Selection, SelectionType};
use alacritty_terminal::term::cell::{Cell, Flags};
use alacritty_terminal::term::{Config, Term, TermDamage, TermMode};
use alacritty_terminal::vte::ansi::{Color as Ink, CursorShape, NamedColor, Processor, Rgb};
use rune::text::{Span, advance};
use rune::tok::{Family, TextStyle};
use rune::{Color, GridRow, Shape};
use std::cell::RefCell;
use std::rc::Rc;

pub const TALL: f32 = 17.0;
const TYPE: TextStyle = TextStyle { family: Family::Mono, ..crate::view::style(12.5, 400.0, TALL) };
const HISTORY: usize = 10_000;

#[derive(Clone, Copy, PartialEq)]
pub struct Size {
    pub columns: usize,
    pub lines: usize,
}

impl Dimensions for Size {
    fn total_lines(&self) -> usize {
        self.lines
    }
    fn screen_lines(&self) -> usize {
        self.lines
    }
    fn columns(&self) -> usize {
        self.columns
    }
}

/// One cell's width on whole pixels, and the type that keeps to it.
pub fn cell(scale: f32) -> (f32, TextStyle) {
    let own = advance("0", TYPE);
    let wide = (own * scale).round() / scale;
    (wide, TextStyle { tracking: wide - own, ..TYPE })
}

/// What the program asked for, kept until it is answered.
#[derive(Clone, Default)]
struct Ears(Rc<RefCell<Vec<Event>>>);

impl EventListener for Ears {
    fn send_event(&self, event: Event) {
        self.0.borrow_mut().push(event)
    }
}

pub struct Screen {
    term: Term<Ears>,
    parser: Processor,
    ears: Ears,
    pub title: String,
    rows: Vec<Rc<GridRow>>,
    /// The colours and the scale the rows were drawn with.
    drawn: Option<(Inks, f32)>,
    all: bool,
    /// Part of a line the wheel has turned but not yet scrolled.
    turned: f32,
}

impl Screen {
    pub fn new(size: Size) -> Screen {
        let ears = Ears::default();
        let config = Config { scrolling_history: HISTORY, ..Config::default() };
        Screen {
            term: Term::new(config, &size, ears.clone()),
            parser: Processor::new(),
            ears,
            title: String::new(),
            rows: Vec::new(),
            drawn: None,
            all: true,
            turned: 0.0,
        }
    }

    /// Takes output in, and returns what the program is waiting to be told.
    pub fn take(&mut self, output: &str) -> String {
        self.parser.advance(&mut self.term, output.as_bytes());
        let mut told = String::new();
        for event in self.ears.0.take() {
            match event {
                Event::PtyWrite(words) => told.push_str(&words),
                Event::Title(words) => self.title = words,
                Event::ResetTitle => self.title.clear(),
                Event::ColorRequest(index, say) => {
                    let inks = inks();
                    let color = match index {
                        0..=255 => indexed(index as u8, &inks),
                        257 => inks.ground,
                        258 => inks.cursor,
                        _ => inks.text,
                    };
                    let [_, r, g, b] = color.to_be_bytes();
                    told.push_str(&say(Rgb { r, g, b }))
                }
                // Programs may not read or change the clipboard from here.
                _ => {}
            }
        }
        told
    }

    pub fn resize(&mut self, size: Size) {
        if (size.columns, size.lines) != (self.term.columns(), self.term.screen_lines()) {
            self.term.resize(size);
            self.all = true
        }
    }

    pub fn mode(&self) -> TermMode {
        *self.term.mode()
    }

    pub fn columns(&self) -> u16 {
        self.term.columns() as u16
    }

    /// Scrolls back through what has gone by; returns the lines a full-screen program should move instead.
    pub fn turn(&mut self, by: f32) -> i32 {
        self.turned += by / TALL;
        let lines = self.turned.trunc();
        self.turned -= lines;
        if self.mode().intersects(TermMode::ALT_SCREEN | TermMode::MOUSE_MODE) {
            return lines as i32;
        }
        self.term.scroll_display(Scroll::Delta(lines as i32));
        0
    }

    pub fn page(&mut self, up: bool) {
        self.term.scroll_display(if up { Scroll::PageUp } else { Scroll::PageDown })
    }

    pub fn latest(&mut self) {
        self.term.scroll_display(Scroll::Bottom)
    }

    fn point(&self, x: f32, y: f32, wide: f32) -> (Point, Side) {
        let column = (x / wide).clamp(0.0, self.term.columns() as f32 - 0.01);
        let line = (y / TALL).clamp(0.0, self.term.screen_lines() as f32 - 1.0) as i32;
        let side = if column.fract() < 0.5 { Side::Left } else { Side::Right };
        (Point::new(Line(line - self.term.grid().display_offset() as i32), Column(column as usize)), side)
    }

    /// Begins selecting at a press: by letter, by word on the second click, by line on the third.
    pub fn press(&mut self, x: f32, y: f32, wide: f32, clicks: u32) {
        let (at, side) = self.point(x, y, wide);
        let by =
            [SelectionType::Simple, SelectionType::Semantic, SelectionType::Lines][(clicks.clamp(1, 3) - 1) as usize];
        self.term.selection = Some(Selection::new(by, at, side));
        self.all = true
    }

    pub fn drag(&mut self, x: f32, y: f32, wide: f32) {
        let (at, side) = self.point(x, y, wide);
        if let Some(selection) = &mut self.term.selection {
            selection.update(at, side);
            self.all = true
        }
    }

    pub fn selected(&self) -> Option<String> {
        self.term.selection_to_string().filter(|words| !words.is_empty())
    }

    pub fn unselect(&mut self) {
        self.all |= self.term.selection.take().is_some()
    }

    /// The rows as they are now; one that did not change is the same row as before.
    pub fn rows(&mut self, scale: f32) -> Vec<Rc<GridRow>> {
        let inks = inks();
        let lines = self.term.screen_lines();
        let mut stale: Vec<usize> = Vec::new();
        let whole = self.all || self.drawn != Some((inks, scale)) || self.rows.len() != lines;
        match self.term.damage() {
            TermDamage::Partial(some) if !whole => stale.extend(some.map(|line| line.line).filter(|at| *at < lines)),
            _ => stale.extend(0..lines),
        }
        self.term.reset_damage();
        self.rows.truncate(lines);
        let (wide, style) = cell(scale);
        let selected = self.term.selection.as_ref().and_then(|selection| selection.to_range(&self.term));
        let offset = self.term.grid().display_offset() as i32;
        for at in stale {
            let line = Line(at as i32 - offset);
            let held =
                |column: usize| selected.as_ref().is_some_and(|range| range.contains(Point::new(line, Column(column))));
            let row = Rc::new(row(&self.term.grid()[line][..], held, style, wide, &inks));
            match self.rows.get_mut(at) {
                Some(old) => *old = row,
                None => self.rows.push(row),
            }
        }
        (self.all, self.drawn) = (false, Some((inks, scale)));
        self.rows.clone()
    }

    pub fn cursor(&self) -> Option<(u16, u16)> {
        let cursor = self.term.renderable_content().cursor;
        let line = cursor.point.line.0 + self.term.grid().display_offset() as i32;
        let seen = cursor.shape != CursorShape::Hidden && (0..self.term.screen_lines() as i32).contains(&line);
        seen.then_some((cursor.point.column.0 as u16, line as u16))
    }
}

fn row(cells: &[Cell], held: impl Fn(usize) -> bool, style: TextStyle, wide: f32, inks: &Inks) -> GridRow {
    let (mut words, mut spans, mut shape) = (String::with_capacity(cells.len()), Vec::<Span>::new(), Shape::new());
    let (mut fills, mut alone) = (Vec::<(u16, u16, Color)>::new(), Vec::new());
    for (at, cell) in cells.iter().enumerate() {
        let (mut ink, mut ground) =
            (color(cell.fg, inks), (cell.bg != Ink::Named(NamedColor::Background)).then(|| color(cell.bg, inks)));
        if cell.flags.contains(Flags::INVERSE) {
            (ink, ground) = (ground.unwrap_or(Color::srgb(inks.ground)), Some(ink))
        }
        if cell.flags.contains(Flags::DIM) {
            ink = ink.alpha(0.66)
        }
        if held(at) {
            ground = Some(Color::srgb(inks.selected))
        }
        if let Some(ground) = ground {
            match fills.last_mut() {
                Some((_, end, same)) if *end == at as u16 && *same == ground => *end += 1,
                _ => fills.push((at as u16, at as u16 + 1, ground)),
            }
        }
        let start = words.len();
        let letter = if cell.flags.intersects(Flags::HIDDEN | Flags::WIDE_CHAR_SPACER | Flags::LEADING_WIDE_CHAR_SPACER)
        {
            ' '
        } else {
            cell.c
        };
        if letter.is_ascii() || (letter as u32) < 0x250 && cell.zerowidth().is_none() {
            words.push(if letter.is_control() { ' ' } else { letter })
        } else {
            // Anything the type may draw at another width stands exactly on its own column.
            words.push(' ');
            let x = at as f32 * wide;
            match lines(letter, x, wide) {
                Some(parts) => {
                    for part in parts.into_iter().flatten() {
                        shape = shape.rect(part.0, ink.alpha(ink.a * part.1))
                    }
                }
                None => {
                    let mut whole = String::from(letter);
                    whole.extend(cell.zerowidth().into_iter().flatten());
                    let width = if cell.flags.contains(Flags::WIDE_CHAR) { 2 } else { 1 };
                    alone.push((at as u16, width, whole, ink))
                }
            }
        }
        let under = cell.flags.intersects(Flags::ALL_UNDERLINES).then_some(ink);
        let weight = cell.flags.contains(Flags::BOLD).then_some(700.0);
        let italic = cell.flags.contains(Flags::ITALIC);
        if cell.flags.contains(Flags::STRIKEOUT) {
            shape = shape.rect([at as f32 * wide, TALL * 0.53, wide, 1.0], ink)
        }
        let same = spans.last_mut().filter(|last| {
            (last.color, last.weight, last.italic, last.underline) == (Some(ink), weight, italic, under)
        });
        match same {
            Some(last) => last.end = words.len() as u32,
            None => {
                spans.push(Span { color: Some(ink), weight, italic, underline: under, ..Span::new(start, words.len()) })
            }
        }
    }
    let mut row = GridRow::new(words, spans, style).shape(shape);
    for (from, to, ground) in fills {
        row = row.fill(from, to, ground)
    }
    for (at, width, whole, ink) in alone {
        row = row.cell(at, width, whole, style, ink)
    }
    row
}

fn color(ink: Ink, inks: &Inks) -> Color {
    let plain = match ink {
        Ink::Spec(Rgb { r, g, b }) => u32::from_be_bytes([0, r, g, b]),
        Ink::Indexed(index) => indexed(index, inks),
        Ink::Named(name) => match name as usize {
            index @ 0..16 => inks.sixteen[index],
            257 => inks.ground,
            258 => inks.cursor,
            // The dim eight sit right after the cursor.
            index @ 259..267 => return Color::srgb(inks.sixteen[index - 259]).alpha(0.66),
            _ => inks.text,
        },
    };
    Color::srgb(plain)
}

/// The 256 colours every terminal shares, after the theme's own sixteen.
fn indexed(index: u8, inks: &Inks) -> u32 {
    let part = |step: u8| if step == 0 { 0u32 } else { 55 + 40 * u32::from(step) };
    match index {
        0..16 => inks.sixteen[usize::from(index)],
        16..232 => {
            let at = index - 16;
            part(at / 36) << 16 | part(at / 6 % 6) << 8 | part(at % 6)
        }
        _ => 0x010101 * (8 + 10 * u32::from(index - 232)),
    }
}

type Part = Option<([f32; 4], f32)>;

/// Frames and blocks, drawn to the cell's edges so they join from row to row.
fn lines(letter: char, x: f32, wide: f32) -> Option<[Part; 4]> {
    const LEFT: u8 = 1;
    const RIGHT: u8 = 2;
    const UP: u8 = 4;
    const DOWN: u8 = 8;
    let block = |rect: [f32; 4], strength: f32| Some([Some((rect, strength)), None, None, None]);
    let (thick, arms) = match letter {
        '─' | '╌' | '┄' | '┈' => (1.0, LEFT | RIGHT),
        '│' | '╎' | '┆' | '┊' => (1.0, UP | DOWN),
        '┌' | '╭' => (1.0, RIGHT | DOWN),
        '┐' | '╮' => (1.0, LEFT | DOWN),
        '└' | '╰' => (1.0, RIGHT | UP),
        '┘' | '╯' => (1.0, LEFT | UP),
        '├' => (1.0, UP | DOWN | RIGHT),
        '┤' => (1.0, UP | DOWN | LEFT),
        '┬' => (1.0, LEFT | RIGHT | DOWN),
        '┴' => (1.0, LEFT | RIGHT | UP),
        '┼' => (1.0, LEFT | RIGHT | UP | DOWN),
        '╴' => (1.0, LEFT),
        '╵' => (1.0, UP),
        '╶' => (1.0, RIGHT),
        '╷' => (1.0, DOWN),
        '━' => (2.0, LEFT | RIGHT),
        '┃' => (2.0, UP | DOWN),
        '┏' => (2.0, RIGHT | DOWN),
        '┓' => (2.0, LEFT | DOWN),
        '┗' => (2.0, RIGHT | UP),
        '┛' => (2.0, LEFT | UP),
        '█' => return block([x, 0.0, wide, TALL], 1.0),
        '▉'..='▏' => return block([x, 0.0, wide * (0x2590 - letter as u32) as f32 / 8.0, TALL], 1.0),
        '▁'..='▇' => {
            let tall = TALL * (letter as u32 - 0x2580) as f32 / 8.0;
            return block([x, TALL - tall, wide, tall], 1.0);
        }
        '▀' => return block([x, 0.0, wide, TALL / 2.0], 1.0),
        '▐' => return block([x + wide / 2.0, 0.0, wide / 2.0, TALL], 1.0),
        '░' => return block([x, 0.0, wide, TALL], 0.25),
        '▒' => return block([x, 0.0, wide, TALL], 0.5),
        '▓' => return block([x, 0.0, wide, TALL], 0.75),
        _ => return None,
    };
    let (across, down) = (x + ((wide - thick) / 2.0).floor(), ((TALL - thick) / 2.0).floor());
    let arm = |way: u8, rect: [f32; 4]| (arms & way != 0).then_some((rect, 1.0));
    Some([
        arm(LEFT, [x, down, across + thick - x, thick]),
        arm(RIGHT, [across, down, x + wide - across, thick]),
        arm(UP, [across, 0.0, thick, down + thick]),
        arm(DOWN, [across, down, thick, TALL - down]),
    ])
}

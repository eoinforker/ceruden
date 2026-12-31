//! The terminal below the chat.

use crate::art;
use crate::files::slashed;
use crate::look::{Look, inks};
use crate::screen::{TALL, cell};
use crate::shell::Shell;
use crate::state::State;
use crate::view::{NAME, middle, small_button};
use rune::{Color, Cursor, El, Phase, Tx, col, el, grid, row, text};

const HEAD: f32 = 36.0;
const EDGE: f32 = 12.0;
const USUAL: f32 = 280.0;
const SHORTEST: f32 = 190.0;

pub fn drawer(s: &State, whole: f32, l: &Look) -> El {
    let shells = &s.shells;
    let tall = if shells.tall > 0.0 { shells.tall } else { USUAL }.min(whole - 260.0).max(SHORTEST);
    let front = shells.front().map(|shell| shell.handle.as_str());
    let mut head = row().w_full().h(HEAD).px(8.0).gap(4.0).center_y();
    for (at, shell) in shells.here().enumerate() {
        head = head.child(tab(shell, at, front == Some(shell.handle.as_str()), l))
    }
    head = head
        .child(small_button("new-shell", "New terminal", &art::PLUS, l).on_press(|s: &mut State, tx: &mut Tx| {
            s.new_shell();
            tx.focus("terminal", false)
        }))
        .child(el().grow(1.0))
        .child(
            small_button("hide-shells", "Hide the terminal", &art::CROSS, l)
                .on_press(|s: &mut State, tx: &mut Tx| s.toggle_shells(tx)),
        );
    let ground = Color::srgb(inks().ground);
    col()
        .key("terminals")
        .role("region")
        .label("Terminal")
        .w_full()
        .h(tall)
        .fill(ground)
        .border_sides([1.0, 0.0, 0.0, 0.0], l.line)
        .transition(art::arrive(0.0))
        .child(edge(tall))
        .child(head)
        .children(shells.error.as_ref().map(|words| {
            row().px(16.0).pb(6.0).child(text(words.clone()).role("alert").font(NAME).color(l.bad).wrap())
        }))
        .child(inside(s, l))
}

/// Pulled up or down, it gives the terminal more or less room.
fn edge(tall: f32) -> El {
    el().key("terminal-edge").absolute(0.0, -3.0).w_full().h(7.0).cursor(Cursor::ResizeRow).on_drag(
        move |s: &mut State, drag, _| {
            if drag.phase == Phase::Down {
                drag.data = tall
            }
            s.shells.tall = drag.data - drag.dy
        },
    )
}

fn tab(shell: &Shell, at: usize, on: bool, l: &Look) -> El {
    let (show, close) = (shell.handle.clone(), shell.handle.clone());
    let title = shell.screen.borrow().title.clone();
    // Shells name themselves after the folder; its last part is enough.
    let title = slashed(&title)
        .rsplit('/')
        .next()
        .filter(|title| !title.trim().is_empty())
        .map_or("Terminal".into(), String::from);
    let one = row()
        .key(format!("shell-{at}"))
        .role("tab")
        .checked(on)
        .label(title.clone())
        .focusable(true)
        .h(26.0)
        .pl(10.0)
        .pr(if on { 2.0 } else { 10.0 })
        .gap(4.0)
        .max_w(180.0)
        .min_w(0.0)
        .shrink()
        .center_y()
        .radius(8.0)
        .focus_ring(2.0, 0.0, l.ring)
        .on_press(move |s: &mut State, tx: &mut Tx| {
            s.show_shell(&show);
            tx.focus("terminal", false)
        })
        .child(text(title).font(NAME).color(if on { l.text } else { l.quiet }).truncate().shrink().min_w(0.0));
    if on {
        one.fill(l.soft).child(
            small_button("close-shell", "Close this terminal", &art::CROSS, l)
                .on_press(move |s: &mut State| s.close_shell(&close)),
        )
    } else {
        one.hover_fill(l.soft.alpha(0.6))
    }
}

fn inside(s: &State, l: &Look) -> El {
    let area = col().key("terminal-room").w_full().grow(1.0).min_h(0.0).px(EDGE).pb(8.0);
    // It has the keyboard from the moment it opens, so nothing typed goes to the chat instead.
    let room = el()
        .key("terminal")
        .label("Terminal")
        .focusable(true)
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .clip_rounded(0.0)
        .cursor(Cursor::Text)
        .on_layout_tx(|s: &mut State, [_, _, wide, tall]: [f32; 4], tx: &mut Tx| s.fit_shells(wide, tall, tx.scale()))
        .on_key(|s: &mut State, event, tx| s.shell_key(event, tx))
        .on_focus_change(|s: &mut State, on, _: &mut Tx| s.shells.focused = on);
    let Some(shell) = s.shells.front() else {
        let words = if s.shells.starting { "Starting a terminal…" } else { "" };
        return area.child(room.child(middle(words, l)));
    };
    let mut screen = shell.screen.borrow_mut();
    let (wide, _) = cell(s.shells.scale);
    let rows = screen.rows(s.shells.scale);
    let mut shown = grid(screen.columns(), wide, TALL, rows)
        .key("terminal-words")
        .on_drag(|s: &mut State, drag, _| s.shell_drag(drag))
        .on_wheel(|s: &mut State, event, _| {
            s.shell_wheel(event);
            true
        });
    if let Some((column, line)) = screen.cursor() {
        let ink = Color::srgb(inks().cursor);
        shown = shown.grid_caret(column, line).grid_caret_color(ink.alpha(if s.shells.focused { 0.55 } else { 0.2 }))
    }
    area.child(room.child(shown))
}

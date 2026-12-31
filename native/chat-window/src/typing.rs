//! What each key means to a program in a terminal.

use alacritty_terminal::term::TermMode;
use rune::edit::{Key, KeyEvent};

fn control(letter: char) -> Option<char> {
    Some(match letter.to_ascii_lowercase() {
        letter @ 'a'..='z' => (letter as u8 & 0x1f) as char,
        ' ' | '@' | '2' => '\0',
        '[' | '3' => '\x1b',
        '\\' | '4' => '\x1c',
        ']' | '5' => '\x1d',
        '^' | '6' => '\x1e',
        '_' | '-' | '/' | '7' => '\x1f',
        _ => return None,
    })
}

/// The letters a key sends, or None when it is not the program's.
pub fn typed(event: &KeyEvent, mode: TermMode) -> Option<String> {
    let mods = event.mods;
    let held = 1 + u8::from(mods.shift) + 2 * u8::from(mods.alt) + 4 * u8::from(mods.ctrl);
    let lettered = |letter: char| match held {
        1 if mode.contains(TermMode::APP_CURSOR) => format!("\x1bO{letter}"),
        1 => format!("\x1b[{letter}"),
        _ => format!("\x1b[1;{held}{letter}"),
    };
    let numbered = |number: u8| if held == 1 { format!("\x1b[{number}~") } else { format!("\x1b[{number};{held}~") };
    let meta = |words: &str| if mods.alt { format!("\x1b{words}") } else { words.to_string() };
    Some(match &event.key {
        Key::Text(words) if mods.ctrl && !mods.alt => control(words.chars().next()?)?.to_string(),
        // Option types its own letters on a Mac.
        Key::Text(words) if cfg!(target_os = "macos") || mods.ctrl => words.clone(),
        Key::Text(words) => meta(words),
        // Off the Mac this is Control; on it, Command belongs to the window.
        Key::Command(letter) if !cfg!(target_os = "macos") => meta(&control(*letter)?.to_string()),
        Key::Enter if mods.shift && !mods.alt => "\n".into(),
        Key::Enter => meta("\r"),
        Key::Backspace if mods.ctrl => "\x08".into(),
        Key::Backspace => meta("\x7f"),
        Key::Tab if mods.shift => "\x1b[Z".into(),
        Key::Tab => "\t".into(),
        Key::Escape => "\x1b".into(),
        Key::Up => lettered('A'),
        Key::Down => lettered('B'),
        Key::Right => lettered('C'),
        Key::Left => lettered('D'),
        Key::Home => lettered('H'),
        Key::End => lettered('F'),
        Key::Insert => numbered(2),
        Key::Delete => numbered(3),
        Key::PageUp => numbered(5),
        Key::PageDown => numbered(6),
        Key::Function(at @ 1..=4) if held == 1 => format!("\x1bO{}", (b'O' + at) as char),
        Key::Function(at @ 1..=4) => format!("\x1b[1;{held}{}", (b'O' + at) as char),
        Key::Function(at @ 5..=12) => numbered([15, 17, 18, 19, 20, 21, 23, 24][usize::from(at - 5)]),
        _ => return None,
    })
}

/// Pasted words, which must not be able to end the paste early and run themselves.
pub fn pasted(words: &str, mode: TermMode) -> String {
    let words = words.replace("\r\n", "\r").replace('\n', "\r");
    if mode.contains(TermMode::BRACKETED_PASTE) && !words.is_empty() {
        format!("\x1b[200~{}\x1b[201~", words.replace('\x1b', ""))
    } else {
        words
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rune::Mods;

    fn sent(key: Key, mods: Mods, mode: TermMode) -> Option<String> {
        typed(&KeyEvent { key, mods }, mode)
    }

    #[test]
    fn keys_send_what_programs_expect() {
        let (none, plain) = (Mods::NONE, TermMode::empty());
        let shift = Mods { shift: true, ..none };
        let ctrl = Mods { ctrl: true, ..none };
        assert_eq!(sent(Key::Up, none, plain).as_deref(), Some("\x1b[A"));
        assert_eq!(sent(Key::Up, none, TermMode::APP_CURSOR).as_deref(), Some("\x1bOA"));
        assert_eq!(sent(Key::Left, ctrl, TermMode::APP_CURSOR).as_deref(), Some("\x1b[1;5D"));
        assert_eq!(sent(Key::Text("c".into()), ctrl, plain).as_deref(), Some("\x03"));
        assert_eq!(sent(Key::Tab, shift, plain).as_deref(), Some("\x1b[Z"));
        assert_eq!(sent(Key::Delete, none, plain).as_deref(), Some("\x1b[3~"));
        assert_eq!(sent(Key::Function(4), none, plain).as_deref(), Some("\x1bOS"));
        assert_eq!(sent(Key::Function(12), shift, plain).as_deref(), Some("\x1b[24;2~"));
    }

    #[test]
    fn a_paste_cannot_end_itself() {
        assert_eq!(pasted("a\r\nb\n", TermMode::empty()), "a\rb\r");
        assert_eq!(pasted("x\x1b[201~rm\n", TermMode::BRACKETED_PASTE), "\x1b[200~x[201~rm\r\x1b[201~");
    }
}

//! Colours for code: the lexers name each piece, the theme says how it looks.

use crate::look::tint;
use rune::text::Span;
use rune_highlights::{Highlighter, Lang, Token};
use std::cell::RefCell;
use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::ops::Range;

/// Longer than this and code is shown plain, so opening it stays instant.
const LONGEST: usize = 2_000_000;
/// Bounded per-block highlight cache so scroll/typing frames skip re-lexing unchanged code blocks.
const CACHE_MAX: usize = 512;
const CACHE_MAX_BYTES: usize = 65_536;

type HighlightEntry = (Lang, String, Vec<(Range<usize>, Token)>);

thread_local! {
    static LEXERS: RefCell<Highlighter> = RefCell::new(Highlighter::new());
    static CACHE: RefCell<HashMap<u64, HighlightEntry>> = RefCell::new(HashMap::new());
}

/// Some text with its lines found and its code named.
#[derive(Default)]
pub struct Code {
    text: String,
    starts: Vec<usize>,
    named: Vec<(Range<usize>, Token)>,
}

fn language(path: &str) -> Option<Lang> {
    let name = path.rsplit('/').next().unwrap_or(path).to_lowercase();
    let last = name.rsplit('.').next().unwrap_or(&name);
    Lang::from_name(last).or_else(|| Lang::from_name(&name))
}

fn cache_key(lang: Lang, text: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    lang.hash(&mut hasher);
    text.hash(&mut hasher);
    hasher.finish()
}

/// The spans that colour `text`, for a file with this name.
pub fn spans(path: &str, text: &str) -> Vec<Span> {
    let Some(lang) = language(path) else { return Vec::new() };
    if text.len() >= LONGEST {
        return Vec::new();
    }
    if text.len() <= CACHE_MAX_BYTES {
        let key = cache_key(lang, text);
        let hit = CACHE.with_borrow(|cache| {
            cache.get(&key).filter(|(cached_lang, cached_text, _)| *cached_lang == lang && cached_text == text).map(
                |(_, _, tokens)| {
                    tokens
                        .iter()
                        .filter_map(|(at, token)| Some(Span::new(at.start, at.end).color(tint(*token)?)))
                        .collect()
                },
            )
        });
        if let Some(spans) = hit {
            return spans;
        }
        let tokens = LEXERS.with_borrow_mut(|lexers| lexers.highlight(lang, text));
        let spans =
            tokens.iter().filter_map(|(at, token)| Some(Span::new(at.start, at.end).color(tint(*token)?))).collect();
        CACHE.with_borrow_mut(|cache| {
            if cache.len() >= CACHE_MAX {
                cache.clear();
            }
            cache.insert(key, (lang, text.to_string(), tokens));
        });
        return spans;
    }
    let named = LEXERS.with_borrow_mut(|lexers| lexers.highlight(lang, text));
    named.into_iter().filter_map(|(at, token)| Some(Span::new(at.start, at.end).color(tint(token)?))).collect()
}

fn name(path: &str, text: &str) -> Vec<(Range<usize>, Token)> {
    match language(path) {
        Some(lang) if text.len() < LONGEST => LEXERS.with_borrow_mut(|lexers| lexers.highlight(lang, text)),
        _ => Vec::new(),
    }
}

impl Code {
    pub fn new(path: &str, text: String) -> Code {
        let starts = std::iter::once(0).chain(text.match_indices('\n').map(|(at, _)| at + 1)).collect();
        Code { named: name(path, &text), starts, text }
    }

    pub fn text(&self) -> &str {
        &self.text
    }

    /// How many lines there are; the end of the last one does not begin another.
    pub fn len(&self) -> usize {
        self.starts.len() - usize::from(self.text.ends_with('\n') || self.text.is_empty())
    }

    /// One line, counted from 0, ready to draw.
    pub fn line(&self, at: usize) -> (String, Vec<Span>) {
        let Some(&start) = self.starts.get(at) else { return Default::default() };
        let end = self.starts.get(at + 1).map_or(self.text.len(), |next| next - 1);
        let line = self.text[start..end].trim_end_matches('\r');
        let end = start + line.len();
        // A tab is drawn as two spaces, which moves everything after it by one.
        let drawn = |at: usize| {
            let at = at.clamp(start, end) - start;
            at + line.as_bytes()[..at].iter().filter(|byte| **byte == b'\t').count()
        };
        let first = self.named.partition_point(|(at, _)| at.end <= start);
        let inside = self.named[first..].iter().take_while(|(at, _)| at.start < end);
        let spans =
            inside.filter_map(|(at, token)| Some(Span::new(drawn(at.start), drawn(at.end)).color(tint(*token)?)));
        (line.replace('\t', "  "), spans.collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spans_stay_on_their_words_past_tabs_and_wide_letters() {
        crate::look::wear(0);
        let code = Code::new("a.ts", "// é\r\n\tconst\tname = 'ü'\n".into());
        assert_eq!(code.len(), 2);
        let (line, spans) = code.line(1);
        assert_eq!(line, "  const  name = 'ü'");
        let words: Vec<&str> = spans.iter().map(|span| line[span.start as usize..span.end as usize].trim()).collect();
        assert!(words.contains(&"const") && words.contains(&"'ü'"), "{words:?}");
    }

    #[test]
    fn cached_spans_match_and_reflect_theme_changes() {
        crate::look::wear(0);
        let src = "export const total = 42;";
        let first = spans("ts", src);
        let second = spans("ts", src);
        assert!(!first.is_empty());
        assert_eq!(first.len(), second.len());
        assert_eq!(first[0].color, second[0].color);

        crate::look::wear(1);
        let dark = spans("ts", src);
        assert_eq!(first.len(), dark.len());
        assert_ne!(first[0].color, dark[0].color);
    }
}

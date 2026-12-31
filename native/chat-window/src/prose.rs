//! A reply's Markdown, cut into the pieces the list draws one by one.

use rune_markdown::{CodeBlockKind, Event, Options, Parser, Tag, TagEnd};

#[derive(Clone, Debug, PartialEq)]
pub enum Mark {
    Bold,
    Italic,
    Code,
    Link(String),
}

#[derive(Clone, Debug, PartialEq)]
pub enum Piece {
    Words {
        text: String,
        marks: Vec<(usize, usize, Mark)>,
        heading: bool,
        depth: usize,
        marker: String,
        quote: bool,
    },
    /// Its language, when the writer said, and the code.
    Code(String, String),
    Rule,
}

#[derive(Default)]
struct Maker {
    pieces: Vec<Piece>,
    text: String,
    marks: Vec<(usize, usize, Mark)>,
    open: Vec<(usize, Mark)>,
    lists: Vec<Option<u64>>,
    marker: String,
    heading: bool,
    quote: usize,
}

impl Maker {
    fn flush(&mut self) {
        let text = std::mem::take(&mut self.text);
        let marks = std::mem::take(&mut self.marks);
        if text.trim().is_empty() {
            return;
        }
        self.pieces.push(Piece::Words {
            text,
            marks,
            heading: self.heading,
            depth: self.lists.len(),
            marker: std::mem::take(&mut self.marker),
            quote: self.quote > 0,
        });
    }
    fn close(&mut self) {
        if let Some((from, mark)) = self.open.pop() {
            self.marks.push((from, self.text.len(), mark))
        }
    }
}

pub fn pieces(source: &str) -> Vec<Piece> {
    let options = Options::ENABLE_TABLES.union(Options::ENABLE_TASKLISTS).union(Options::ENABLE_AUTOLINKS);
    let mut m = Maker::default();
    let (mut code, mut language) = (false, String::new());
    let mut table: Option<Vec<Vec<String>>> = None;
    for event in Parser::new_ext(source, options) {
        match event {
            Event::Start(tag) => match tag {
                Tag::Paragraph if !m.marker.is_empty() && m.text.is_empty() => {}
                Tag::Paragraph => m.flush(),
                Tag::Heading { .. } => {
                    m.flush();
                    m.heading = true
                }
                Tag::BlockQuote(_) => {
                    m.flush();
                    m.quote += 1
                }
                Tag::CodeBlock(kind) => {
                    m.flush();
                    language = match kind {
                        CodeBlockKind::Fenced(words) => words.split([' ', ',', '{']).next().unwrap_or_default().into(),
                        CodeBlockKind::Indented => String::new(),
                    };
                    code = true
                }
                Tag::List(start) => {
                    m.flush();
                    m.lists.push(start)
                }
                Tag::Item => {
                    m.flush();
                    m.marker = match m.lists.last_mut() {
                        Some(Some(n)) => {
                            let now = format!("{n}.");
                            *n += 1;
                            now
                        }
                        _ => "•".into(),
                    };
                }
                Tag::Table(_) => {
                    m.flush();
                    table = Some(Vec::new())
                }
                Tag::TableHead | Tag::TableRow => {
                    if let Some(rows) = &mut table {
                        rows.push(Vec::new())
                    }
                }
                Tag::Emphasis => m.open.push((m.text.len(), Mark::Italic)),
                Tag::Strong => m.open.push((m.text.len(), Mark::Bold)),
                Tag::Link { dest_url, .. } => m.open.push((m.text.len(), Mark::Link(dest_url.into_owned()))),
                _ => {}
            },
            Event::End(tag) => match tag {
                TagEnd::Heading(_) => {
                    m.flush();
                    m.heading = false
                }
                TagEnd::Paragraph | TagEnd::Item => m.flush(),
                TagEnd::BlockQuote(_) => {
                    m.flush();
                    m.quote -= 1
                }
                TagEnd::CodeBlock => {
                    code = false;
                    let text = std::mem::take(&mut m.text);
                    m.pieces.push(Piece::Code(std::mem::take(&mut language), text.trim_end_matches('\n').to_string()));
                }
                TagEnd::List(_) => {
                    m.flush();
                    m.lists.pop();
                }
                TagEnd::TableCell => {
                    m.marks.clear();
                    let cell = std::mem::take(&mut m.text);
                    if let Some(row) = table.as_mut().and_then(|rows| rows.last_mut()) {
                        row.push(cell)
                    }
                }
                TagEnd::Table => {
                    if let Some(rows) = table.take() {
                        m.pieces.push(Piece::Code(String::new(), columns(&rows)))
                    }
                }
                TagEnd::Emphasis | TagEnd::Strong | TagEnd::Link => m.close(),
                _ => {}
            },
            Event::Code(words) => {
                let from = m.text.len();
                m.text.push_str(&words);
                m.marks.push((from, m.text.len(), Mark::Code));
            }
            Event::Text(words) | Event::Html(words) | Event::InlineHtml(words) => m.text.push_str(&words),
            Event::SoftBreak => m.text.push(if code { '\n' } else { ' ' }),
            Event::HardBreak => m.text.push('\n'),
            Event::TaskListMarker(done) => m.marker = if done { "☑" } else { "☐" }.into(),
            Event::Rule => {
                m.flush();
                m.pieces.push(Piece::Rule)
            }
            _ => {}
        }
    }
    m.flush();
    m.pieces
}

fn columns(rows: &[Vec<String>]) -> String {
    let count = rows.iter().map(Vec::len).max().unwrap_or(0);
    let width =
        |at: usize| rows.iter().filter_map(|row| row.get(at)).map(|cell| cell.chars().count()).max().unwrap_or(0);
    let widths: Vec<usize> = (0..count).map(width).collect();
    let mut lines: Vec<String> = rows
        .iter()
        .map(|row| {
            let line: String = row.iter().zip(&widths).map(|(cell, width)| format!("{cell:<width$}  ")).collect();
            line.trim_end().to_string()
        })
        .collect();
    if lines.len() >= 2 && !widths.is_empty() {
        let rule: String = widths.iter().map(|width| format!("{}  ", "─".repeat((*width).max(1)))).collect();
        lines.insert(1, rule.trim_end().to_string());
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_tables_with_aligned_header_divider() {
        let got = pieces("| A | Value |\n| - | ----- |\n| x | 123 |\n");
        assert_eq!(got, vec![Piece::Code(String::new(), "A  Value\n─  ─────\nx  123".into())]);
    }
}

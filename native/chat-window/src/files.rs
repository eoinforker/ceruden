//! The open work's files: the folders, finding one, reading it and changing it.

use crate::state::{Asked, Doing, Panel, State};
use crate::tint::Code;
use rune::{TextEdit, Tx};
use serde_json::{Value, json};
use std::borrow::Cow;
use std::collections::{HashMap, HashSet};

/// A longer file is only read here.
const EDITABLE: usize = 400_000;
const FOUND: usize = 60;
/// The most file names the engine gives.
const NAMED: usize = 32;
/// Rows of a file before anything wraps.
pub const LINE: f32 = 19.0;

pub enum Leaf {
    Entry { path: String, folder: bool, depth: usize },
    Heading(&'static str),
    Said { path: String, line: usize, words: String },
}

pub struct Opened {
    pub path: String,
    pub code: Code,
    /// What the text box holds while it is being changed.
    pub edit: Option<TextEdit>,
    whole: bool,
    pub loading: bool,
    /// Why there is nothing to read.
    pub note: Option<&'static str>,
    pub error: Option<String>,
    pub saving: bool,
    /// Something else wrote the file after it was read here.
    pub clash: bool,
    /// A line to bring into view once the file has arrived.
    line: Option<usize>,
}

/// The words typed, with every line ended the way the file ended its lines.
fn as_ended(was: &str, text: &str) -> String {
    let (all, windows) = (was.matches('\n').count(), was.matches("\r\n").count());
    if windows > 0 && windows == all { text.replace("\r\n", "\n").replace('\n', "\r\n") } else { text.into() }
}

impl Opened {
    pub fn changed(&self) -> bool {
        self.edit.as_ref().is_some_and(|edit| as_ended(self.code.text(), &edit.text) != self.code.text())
    }

    pub fn editable(&self) -> bool {
        self.whole && self.note.is_none() && !self.loading && self.code.text().len() <= EDITABLE
    }
}

#[derive(Default)]
pub struct Files {
    pub place: String,
    folders: HashMap<String, Vec<(String, bool)>>,
    pub open: HashSet<String>,
    pub rows: Vec<Leaf>,
    pub version: u64,
    pub wanted: TextEdit,
    /// What was last looked for.
    looked_for: String,
    named: Option<Vec<String>>,
    said: Option<Vec<(String, usize, String)>>,
    pub file: Option<Opened>,
    /// Changes not saved when another file was opened: what was read, then what it became.
    unsaved: HashMap<(String, String), (String, String)>,
    pub missing: bool,
    /// Return was pressed before the files had been found.
    go: bool,
    /// Answers still to come about earlier words; one search runs at a time.
    finding: u8,
}

/// The mark the engine compares with the disk before it writes over a file.
fn signature(text: &str) -> String {
    let (mut a, mut b, mut length) = (2_166_136_261u32, 84_696_351u32, 0usize);
    for unit in text.encode_utf16() {
        a = (a ^ u32::from(unit)).wrapping_mul(16_777_619);
        b = (b ^ u32::from(unit)).wrapping_mul(1_099_511_627);
        length += 1;
    }
    format!("{a:x}-{b:x}-{length:x}")
}

/// A Windows path with the slashes git gives its names. Elsewhere a name can hold a `\`.
pub fn slashed(path: &str) -> Cow<'_, str> {
    let drive = path.as_bytes().get(1..3).is_some_and(|mark| mark == br":\" || mark == b":/");
    if cfg!(windows) || drive || path.starts_with(r"\\") {
        Cow::Owned(path.replace('\\', "/"))
    } else {
        Cow::Borrowed(path)
    }
}

/// The words without the folder that every path in them starts with.
pub fn within<'a>(folder: &str, words: &'a str) -> Cow<'a, str> {
    let folder = format!("{}/", slashed(folder).trim_end_matches('/'));
    let windows = folder.get(1..3) == Some(":/") || folder.starts_with("//");
    let backward = windows.then(|| folder.replace('/', "\\"));
    match std::iter::once(folder).chain(backward).find(|folder| words.contains(folder.as_str())) {
        Some(folder) => Cow::Owned(words.replace(&folder, "")),
        None => Cow::Borrowed(words),
    }
}

fn joined(folder: &str, name: &str) -> String {
    if folder.is_empty() { name.into() } else { format!("{folder}/{name}") }
}

impl Files {
    fn lay(&mut self) {
        let mut rows = Vec::new();
        if self.looked_for.is_empty() {
            self.branch("", 0, &mut rows)
        } else {
            let named = self.named.iter().flatten();
            rows.extend(named.map(|path| Leaf::Entry { path: path.clone(), folder: false, depth: 0 }));
            let said = self.said.as_deref().unwrap_or_default();
            if !said.is_empty() {
                rows.push(Leaf::Heading("In files"))
            }
            rows.extend(said.iter().map(|(path, line, words)| Leaf::Said {
                path: path.clone(),
                line: *line,
                words: words.clone(),
            }))
        }
        self.rows = rows;
        self.version += 1;
    }

    fn branch(&self, folder: &str, depth: usize, rows: &mut Vec<Leaf>) {
        for (name, inner) in self.folders.get(folder).into_iter().flatten() {
            let path = joined(folder, name);
            rows.push(Leaf::Entry { path: path.clone(), folder: *inner, depth });
            if *inner && self.open.contains(&path) {
                self.branch(&path, depth + 1, rows)
            }
        }
    }

    pub fn searching(&self) -> bool {
        !self.looked_for.is_empty()
    }

    pub fn waiting(&self) -> bool {
        if self.searching() { self.named.is_none() || self.said.is_none() } else { !self.folders.contains_key("") }
    }

    /// Answers still on their way will not come.
    pub fn offline(&mut self) {
        if let Some(file) = &mut self.file {
            file.saving = false
        }
        self.finding = 0
    }

    fn put_away(&mut self) {
        if let Some(file) = self.file.take().filter(Opened::changed) {
            let now = file.edit.as_ref().map(|edit| edit.text.clone()).unwrap_or_default();
            self.unsaved.insert((self.place.clone(), file.path), (file.code.text().into(), now));
        }
    }

    pub fn any_unsaved(&self) -> bool {
        !self.unsaved.is_empty() || self.file.as_ref().is_some_and(Opened::changed)
    }

    pub fn is_unsaved(&self, path: &str) -> bool {
        self.unsaved.contains_key(&(self.place.clone(), path.to_string()))
    }
}

impl State {
    /// Keeps the files on the work that is open, and the search on what is typed.
    pub fn mind_files(&mut self) -> bool {
        if self.panel != Some(Panel::Files) {
            return false;
        }
        let here = self.here().unwrap_or_default().to_string();
        if !here.is_empty() && self.files.place != here {
            self.files.put_away();
            let left = std::mem::take(&mut self.files);
            // Words typed before the first work was known are still wanted.
            let wanted = if left.place.is_empty() { left.wanted } else { TextEdit::default() };
            self.files =
                Files { place: here, unsaved: left.unsaved, version: left.version + 1, wanted, ..Files::default() };
            self.read_folder("");
            return true;
        }
        let wanted = self.files.wanted.text.trim();
        if wanted == self.files.looked_for {
            return false;
        }
        self.files.looked_for = wanted.into();
        self.files.go = false;
        (self.files.named, self.files.said) = (None, None);
        self.look_for();
        self.files.lay();
        true
    }

    fn look_for(&mut self) {
        if self.files.finding > 0 || self.files.looked_for.is_empty() {
            return;
        }
        let (place, words) = (self.files.place.clone(), self.files.looked_for.clone());
        let mut params = json!({ "worktree": format!("id:{place}"), "query": words, "limit": NAMED });
        params["mode"] = json!("quick-open");
        self.files.finding =
            u8::from(self.ask("files.searchPaths", params, Asked::Named(place.clone(), words.clone())));
        let params = json!({ "worktree": format!("id:{place}"), "query": words, "maxResults": FOUND });
        self.files.finding += u8::from(self.ask("files.search", params, Asked::Mentioned(place, words)));
    }

    /// Whether an answer is about what is being looked for now; if not, asks about that instead.
    fn still_wanted(&mut self, place: &str, words: &str) -> bool {
        if place != self.files.place {
            return false;
        }
        self.files.finding = self.files.finding.saturating_sub(1);
        if words != self.files.looked_for {
            self.look_for();
            return false;
        }
        true
    }

    pub fn take_named(&mut self, place: &str, words: &str, answer: Result<Value, String>) {
        if !self.still_wanted(place, words) {
            return;
        }
        let found = answer.unwrap_or_default();
        let all = found["files"].as_array().into_iter().flatten();
        self.files.named = Some(all.filter_map(|one| one["relativePath"].as_str().map(String::from)).collect());
        self.files.lay();
        if std::mem::take(&mut self.files.go) {
            self.open_first()
        }
    }

    /// Opens the best thing found.
    pub fn open_first(&mut self) {
        if self.files.searching() && self.files.named.is_none() {
            self.files.go = true;
            return;
        }
        let first = self.files.rows.iter().find_map(|leaf| match leaf {
            Leaf::Entry { path, folder: false, .. } => Some((path.clone(), None)),
            Leaf::Said { path, line, .. } => Some((path.clone(), Some(*line))),
            _ => None,
        });
        if let Some((path, line)) = first.filter(|_| self.files.searching()) {
            self.read_file(&path, line)
        }
    }

    pub fn take_mentioned(&mut self, place: &str, words: &str, answer: Result<Value, String>) {
        if !self.still_wanted(place, words) {
            return;
        }
        let found = answer.unwrap_or_default();
        let mut said = Vec::new();
        for file in found["files"].as_array().into_iter().flatten() {
            let path = file["relativePath"].as_str().unwrap_or_default();
            for one in file["matches"].as_array().into_iter().flatten() {
                let line = one["line"].as_u64().unwrap_or(1) as usize;
                // Two matches on one line are one place to go.
                if said.last().is_some_and(|(last, at, _)| last == path && *at == line) {
                    continue;
                }
                let words = one["lineContent"].as_str().unwrap_or_default().trim().chars().take(200).collect();
                said.push((path.to_string(), line, words))
            }
        }
        self.files.said = Some(said);
        self.files.lay()
    }

    fn read_folder(&mut self, folder: &str) {
        let place = self.files.place.clone();
        let params = json!({ "worktree": format!("id:{place}"), "relativePath": folder });
        self.ask("files.readDir", params, Asked::Folder(place, folder.into()));
    }

    pub fn take_folder(&mut self, place: &str, folder: String, answer: Result<Value, String>) {
        if place != self.files.place {
            return;
        }
        self.files.missing = folder.is_empty() && answer.is_err();
        let found = answer.unwrap_or_default();
        let all = found.as_array().into_iter().flatten();
        let mut names: Vec<(String, bool)> = all
            .filter_map(|one| Some((one["name"].as_str()?.to_string(), one["isDirectory"] == true)))
            .filter(|(name, _)| name != ".git" && name != ".DS_Store")
            .collect();
        names.sort_by_cached_key(|(name, inner)| (!inner, name.to_lowercase()));
        self.files.folders.insert(folder, names);
        self.files.lay()
    }

    pub fn open_folder(&mut self, path: &str) {
        if !self.files.open.remove(path) {
            self.files.open.insert(path.into());
            self.read_folder(path)
        }
        self.files.lay()
    }

    /// An agent may have added, moved or changed something.
    pub fn look_at_files(&mut self) {
        if self.panel != Some(Panel::Files) || self.files.place.is_empty() {
            return;
        }
        self.read_folder("");
        for folder in self.files.open.clone() {
            self.read_folder(&folder)
        }
        if self.files.file.as_ref().is_some_and(|file| file.edit.is_none()) {
            self.fetch_file()
        }
    }

    pub fn files_stopped_working(&mut self, place: &str, before: Doing, now: Doing) {
        if before == Doing::Working && now != Doing::Working && place == self.files.place {
            self.look_at_files()
        }
    }

    pub fn read_file(&mut self, path: &str, line: Option<usize>) {
        self.files.put_away();
        self.files.file = Some(Opened {
            path: path.into(),
            code: Code::new(path, String::new()),
            edit: None,
            whole: false,
            loading: true,
            note: None,
            error: None,
            saving: false,
            clash: false,
            line,
        });
        self.fetch_file()
    }

    fn fetch_file(&mut self) {
        let Some(file) = &self.files.file else { return };
        let (place, path) = (self.files.place.clone(), file.path.clone());
        let params = json!({ "worktree": format!("id:{place}"), "relativePath": path });
        self.ask("files.read", params, Asked::Read(place, path));
    }

    pub fn take_file(&mut self, place: &str, path: String, answer: Result<Value, String>, tx: &mut Tx) {
        if place != self.files.place {
            return;
        }
        let kept = self.files.unsaved.get(&(place.to_string(), path.clone())).cloned();
        let Some(file) = self.files.file.as_mut().filter(|file| file.path == path && file.edit.is_none()) else {
            return;
        };
        file.loading = false;
        match answer {
            Ok(found) => {
                file.whole = found["truncated"] == false;
                let text = found["content"].as_str().unwrap_or_default();
                if let Some((was, now)) = kept {
                    // Saving still checks against what these changes were made to.
                    file.clash = was != text;
                    file.code = Code::new(&path, was);
                    file.edit = Some(TextEdit::new(now));
                    self.files.unsaved.remove(&(place.to_string(), path));
                } else {
                    file.note = None;
                    file.code = Code::new(&path, text.into())
                }
            }
            Err(words) if words.contains("binary") => file.note = Some("Not a text file."),
            Err(_) => file.note = Some("Ceruden could not read this file."),
        }
        if let Some(line) = file.line.take() {
            tx.scroll_to_instant("file-lines", 0.0, (line as f32 - 6.0).max(0.0) * LINE)
        }
        self.files.version += 1;
    }

    pub fn close_file(&mut self) {
        self.files.put_away()
    }

    pub fn edit_file(&mut self, tx: &mut Tx) {
        if let Some(file) = self.files.file.as_mut().filter(|file| file.editable() && file.edit.is_none()) {
            let mut edit = TextEdit::new(file.code.text());
            edit.set_caret(0);
            file.edit = Some(edit);
            tx.focus("file-text", false)
        }
    }

    /// Drops what was typed and reads the file again.
    pub fn reread_file(&mut self) {
        if let Some(file) = &mut self.files.file {
            (file.edit, file.clash, file.error) = (None, false, None);
            self.fetch_file()
        }
    }

    pub fn save_file(&mut self, over: bool) {
        let place = self.files.place.clone();
        let Some(file) = self.files.file.as_mut().filter(|file| !file.saving) else { return };
        let Some(edit) = &file.edit else { return };
        let (path, text) = (file.path.clone(), as_ended(file.code.text(), &edit.text));
        let mut params = json!({ "worktree": format!("id:{place}"), "relativePath": path, "content": text, "expectedExecutionHostId": "local" });
        let method = if over { "files.write" } else { "files.writeIfUnchanged" };
        if !over {
            params["diskPrecondition"] =
                json!({ "expectedSignature": signature(file.code.text()), "requireLosslessUtf8": true })
        }
        (file.saving, file.error) = (true, None);
        let asked = Asked::Saved(place, path, text);
        if !self.ask(method, params, asked)
            && let Some(file) = &mut self.files.file
        {
            file.saving = false
        }
    }

    pub fn take_saved(&mut self, place: &str, path: &str, text: String, answer: Result<Value, String>) {
        let here = place == self.files.place;
        if let Some(file) = self.files.file.as_mut().filter(|file| here && file.path == path) {
            file.saving = false;
            match answer {
                Ok(done) if done["ok"] == false => match done["diskConflict"].as_str() {
                    Some("not-utf8") => file.error = Some("This file has characters that can't be saved here.".into()),
                    _ => file.clash = true,
                },
                Ok(_) => {
                    file.clash = false;
                    file.code = Code::new(path, text);
                    if !file.changed() {
                        file.edit = None
                    }
                }
                Err(words) => file.error = Some(words),
            }
            self.files.version += 1;
        } else if answer.is_ok_and(|done| done["ok"] != false) {
            let key = (place.to_string(), path.to_string());
            if self.files.unsaved.get(&key).is_some_and(|(_, now)| *now == text) {
                self.files.unsaved.remove(&key);
            }
        }
        self.look()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Taken from the engine's own `getDiskBaselineSignature`.
    #[test]
    fn signs_text_as_the_engine_does() {
        assert_eq!(signature(""), "811c9dc5-50c5d1f-0");
        assert_eq!(signature("héllo 🦊\n"), "ce6a0a69-e453050f-9");
    }

    #[test]
    fn a_file_keeps_its_own_line_endings() {
        assert_eq!(as_ended("a\r\nb\r\n", "a\nc\r\nb\r\n"), "a\r\nc\r\nb\r\n");
        assert_eq!(as_ended("a\nb\n", "a\nc\nb\n"), "a\nc\nb\n");
        assert_eq!(as_ended("a\r\nb\n", "a\r\nc\nb\n"), "a\r\nc\nb\n");
    }

    #[test]
    fn windows_paths_are_told_from_names() {
        assert_eq!(slashed(r"C:\shop\a b.ts"), "C:/shop/a b.ts");
        assert_eq!(slashed(r"\\server\shop\a.ts"), "//server/shop/a.ts");
        assert_eq!(within("C:/shop", r"C:\shop\src\a.ts"), r"src\a.ts");
        assert_eq!(within(r"C:\shop\", "cat C:/shop/a.ts"), "cat a.ts");
        assert_eq!(within("/home/me/shop", "/home/me/shop/a.ts /home/me/b.ts"), "a.ts /home/me/b.ts");
        assert_eq!(within("/home/me/shop", "/home/me/shopping"), "/home/me/shopping");
    }
}

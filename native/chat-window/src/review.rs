//! What the agents changed in the open work: which files, which lines, and committing them.

use crate::diff::{self, Line};
use crate::files::slashed;
use crate::state::{Asked, Doing, Panel, State};
use crate::tint::Code;
use rune::TextEdit;
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::path::Path;

/// Longer than this and the file is better read in an editor.
const LONGEST: usize = 2_000_000;

pub struct File {
    pub path: String,
    was: Option<String>,
    pub status: String,
    pub added: usize,
    pub removed: usize,
    /// All of it goes into the next commit.
    pub ticked: bool,
    /// Some of it does.
    staged: bool,
}

pub enum Shown {
    Loading,
    /// The lines, and the file before and after, which know their colours.
    Lines(Vec<Line>, [Code; 2]),
    Note(&'static str),
}

/// One line of the panel's list: a file, or something inside the open ones.
#[derive(Clone, Copy)]
pub enum Row {
    File(usize),
    Line(usize, usize),
    Note(usize),
}

#[derive(Default)]
pub struct Review {
    pub place: String,
    /// None until the engine has looked.
    pub files: Option<Vec<File>>,
    pub open: HashSet<String>,
    pub shown: HashMap<String, Shown>,
    pub rows: Vec<Row>,
    pub version: u64,
    pub message: TextEdit,
    /// Messages begun for other work.
    unsent: HashMap<String, String>,
    /// What went wrong in other work after it was left.
    failed: HashMap<String, String>,
    pub busy: Option<&'static str>,
    pub error: Option<String>,
    pub ahead: u64,
    pub behind: u64,
    pub tracked: bool,
    pub dirty: bool,
    pub remote: bool,
    looking: bool,
    again: bool,
    /// Shows all that this branch adds, committed, instead of what is not committed yet.
    pub whole: bool,
    pub base: String,
    /// What the engine compared: the commits, and how many are new.
    pub compared: Value,
    /// Files whose changes go once the person says so.
    pub undoing: Vec<String>,
}

/// What a commit waits for.
pub enum Then {
    Nothing,
    Commit(String),
    Write,
    Undo(Vec<String>),
}

impl File {
    pub fn is_new(&self) -> bool {
        matches!(self.status.as_str(), "untracked" | "added" | "copied")
    }

    /// A conflict is settled, not undone.
    pub fn can_undo(&self) -> bool {
        self.status != "conflict"
    }
}

impl Review {
    /// Answers still on their way will not come.
    pub fn offline(&mut self) {
        self.busy = None;
        self.looking = false
    }

    fn lay(&mut self) {
        self.rows.clear();
        for (at, file) in self.files.iter().flatten().enumerate() {
            self.rows.push(Row::File(at));
            if self.open.contains(&file.path) {
                match self.shown.get(&file.path) {
                    Some(Shown::Lines(lines, _)) => self.rows.extend((0..lines.len()).map(|line| Row::Line(at, line))),
                    Some(Shown::Note(_)) => self.rows.push(Row::Note(at)),
                    Some(Shown::Loading) | None => {}
                }
            }
        }
        self.version += 1;
    }

    pub fn file(&self, at: usize) -> Option<&File> {
        self.files.as_ref()?.get(at)
    }

    fn paths(&self, ticked: Option<bool>) -> Vec<String> {
        let all = self.files.iter().flatten();
        all.filter(|file| ticked.is_none_or(|ticked| file.ticked == ticked)).map(|file| file.path.clone()).collect()
    }

    pub fn ticked(&self) -> usize {
        self.files.iter().flatten().filter(|file| file.ticked).count()
    }
}

pub fn selector(place: &str) -> String {
    format!("id:{place}")
}

impl State {
    /// Keeps the review on the work that is open.
    pub fn mind_review(&mut self) -> bool {
        let here = self.here().unwrap_or_default().to_string();
        if here.is_empty() || self.review.place == here {
            return false;
        }
        let mut left = std::mem::take(&mut self.review);
        left.unsent.insert(left.place, std::mem::take(&mut left.message.text));
        let message = TextEdit::new(left.unsent.remove(&here).unwrap_or_default());
        let error = left.failed.remove(&here);
        let (version, unsent, failed) = (left.version + 1, left.unsent, left.failed);
        self.review = Review { place: here, version, unsent, failed, message, error, ..Review::default() };
        self.look();
        true
    }

    /// Asks what changed; asks once more if something happened while looking.
    pub fn look(&mut self) {
        if self.review.looking {
            self.review.again = true;
            return;
        }
        let place = self.review.place.clone();
        if place.is_empty() {
            return;
        }
        let at = selector(&place);
        // The whole branch wants it too: whether it can be opened for review hangs on it.
        let asked = json!({ "worktree": at, "includeLineStats": !self.review.whole });
        let sent = self.ask("git.status", asked, Asked::Changes(place.clone()));
        self.review.looking = if !self.review.whole {
            sent
        } else if self.review.base.is_empty() {
            let project = self.places.iter().find(|one| one.id == place).map(|one| one.project.clone());
            let params = json!({ "repo": selector(&project.unwrap_or_default()) });
            self.ask("repo.baseRefDefault", params, Asked::Base(place))
        } else {
            let params = json!({ "worktree": at, "baseRef": self.review.base });
            self.ask("git.branchCompare", params, Asked::Compared(place))
        };
    }

    /// All of the branch, or what is not committed yet.
    pub fn view_whole(&mut self, whole: bool) {
        if self.review.whole == whole {
            return;
        }
        let review = &mut self.review;
        (review.whole, review.files, review.looking, review.again) = (whole, None, false, false);
        (review.open, review.shown, review.undoing) = Default::default();
        review.error = None;
        review.lay();
        self.look()
    }

    pub fn take_base(&mut self, place: &str, answer: Result<Value, String>) {
        if place != self.review.place || !self.review.whole {
            return;
        }
        self.review.looking = false;
        match answer.ok().and_then(|found| found["defaultBaseRef"].as_str().map(String::from)) {
            Some(base) => {
                self.review.base = base;
                self.look()
            }
            None => (self.review.files, self.review.compared) = (Some(Vec::new()), Value::Null),
        }
    }

    pub fn take_compared(&mut self, place: &str, answer: Result<Value, String>) {
        if place != self.review.place || !self.review.whole {
            return;
        }
        self.review.looking = false;
        let found = answer.unwrap_or_default();
        self.review.compared = found["summary"].clone();
        self.take_files(&found);
        if std::mem::take(&mut self.review.again) {
            self.look()
        }
    }

    pub fn stopped_working(&mut self, place: &str, before: Doing, now: Doing) {
        if before == Doing::Working && now != Doing::Working && place == self.review.place {
            self.look()
        }
    }

    pub fn take_changes(&mut self, place: &str, answer: Result<Value, String>) {
        if place != self.review.place {
            return;
        }
        if let Ok(found) = &answer {
            let remote = self.has_remote();
            let review = &mut self.review;
            review.ahead = found["upstreamStatus"]["ahead"].as_u64().unwrap_or(0);
            review.behind = found["upstreamStatus"]["behind"].as_u64().unwrap_or(0);
            review.tracked = found["upstreamStatus"]["hasUpstream"] == true;
            review.dirty = found["entries"].as_array().is_some_and(|all| !all.is_empty());
            review.remote = remote
        }
        if self.review.whole {
            return self.look_for_pull();
        }
        self.review.looking = false;
        match answer {
            Ok(found) => self.take_files(&found),
            // A plain folder has no changes to show.
            Err(_) => self.review.files = Some(Vec::new()),
        }
        if std::mem::take(&mut self.review.again) {
            self.look()
        }
    }

    fn take_files(&mut self, found: &Value) {
        let mut files: Vec<File> = Vec::new();
        for entry in found["entries"].as_array().into_iter().flatten() {
            let Some(path) = entry["path"].as_str() else { continue };
            let (added, removed) =
                (entry["added"].as_u64().unwrap_or(0) as usize, entry["removed"].as_u64().unwrap_or(0) as usize);
            let staged = entry["area"] == "staged";
            if let Some(file) = files.iter_mut().find(|file| file.path == path) {
                file.ticked = file.ticked && staged;
                file.staged = file.staged || staged;
                (file.added, file.removed) = (file.added + added, file.removed + removed);
                continue;
            }
            files.push(File {
                path: path.into(),
                was: entry["oldPath"].as_str().map(String::from),
                status: if entry["conflictKind"].is_string() {
                    "conflict"
                } else {
                    entry["status"].as_str().unwrap_or_default()
                }
                .into(),
                added,
                removed,
                ticked: staged,
                staged,
            });
        }
        files.sort_by(|a, b| a.path.cmp(&b.path));
        self.review.undoing.retain(|path| files.iter().any(|file| file.path == *path));
        self.review.open.retain(|path| files.iter().any(|file| file.path == *path));
        self.review.shown.retain(|path, _| self.review.open.contains(path));
        self.review.files = Some(files);
        for path in self.review.open.clone() {
            self.read(&path)
        }
        self.review.lay();
    }

    fn read(&mut self, path: &str) {
        let Some(file) = self.review.files.iter().flatten().find(|file| file.path == path) else { return };
        let at = selector(&self.review.place);
        let (method, mut params) = if self.review.whole {
            let ends = &self.review.compared;
            let compare =
                json!({ "baseOid": ends["baseOid"], "headOid": ends["headOid"], "mergeBase": ends["mergeBase"] });
            ("git.branchDiff", json!({ "worktree": at, "filePath": path, "compare": compare }))
        } else {
            let params = json!({ "worktree": at, "filePath": path, "staged": false, "compareAgainstHead": true });
            ("git.diff", params)
        };
        if let Some(was) = &file.was {
            params["oldPath"] = json!(was)
        }
        let asked = Asked::Diff(self.review.place.clone(), path.into());
        if self.ask(method, params, asked) {
            self.review.shown.entry(path.into()).or_insert(Shown::Loading);
        }
    }

    pub fn take_diff(&mut self, place: &str, path: String, answer: Result<Value, String>) {
        if place != self.review.place || !self.review.open.contains(&path) {
            return;
        }
        let side = |found: &Value, name: &str| found[name].as_str().unwrap_or_default().to_string();
        let shown = match answer {
            Ok(found) if found["kind"] == "text" => {
                let (before, after) = (side(&found, "originalContent"), side(&found, "modifiedContent"));
                match diff::lines(&before, &after) {
                    _ if before.len() + after.len() > LONGEST => Shown::Note("Too long to show here."),
                    lines if lines.is_empty() => Shown::Note("No lines changed."),
                    lines => Shown::Lines(lines, [Code::new(&path, before), Code::new(&path, after)]),
                }
            }
            Ok(_) => Shown::Note("Not a text file."),
            Err(_) => Shown::Note("Ceruden could not read this file."),
        };
        self.review.shown.insert(path, shown);
        self.review.lay();
    }

    pub fn open_file(&mut self, path: &str) {
        if !self.review.open.remove(path) {
            self.review.open.insert(path.into());
            self.read(path)
        }
        self.review.lay();
    }

    /// Opens the panel on a file named in a chat, which may be written as a whole path.
    pub fn review_file(&mut self, named: &str) {
        self.panel = Some(Panel::Changes);
        self.view_whole(false);
        let named = slashed(named);
        let found = self.review.files.iter().flatten().find(|file| {
            named.strip_suffix(file.path.as_str()).is_some_and(|rest| rest.is_empty() || rest.ends_with('/'))
        });
        if let Some(path) = found.map(|file| file.path.clone()).filter(|path| !self.review.open.contains(path)) {
            self.open_file(&path)
        }
    }

    fn change_index(&mut self, method: &str, paths: Vec<String>, then: Then) {
        let place = self.review.place.clone();
        let params = json!({ "worktree": selector(&place), "filePaths": paths });
        self.review.error = None;
        if !self.ask(method, params, Asked::Ticked(place, then)) {
            self.review.busy = None
        }
    }

    pub fn tick(&mut self, path: &str) {
        let Some(file) = self.review.files.iter_mut().flatten().find(|file| file.path == path) else { return };
        file.ticked = !file.ticked;
        let method = if file.ticked { "git.bulkStage" } else { "git.bulkUnstage" };
        self.review.version += 1;
        self.change_index(method, vec![path.into()], Then::Nothing)
    }

    /// With nothing ticked, everything is meant.
    fn after_ticking(&mut self, then: Then) {
        if self.review.ticked() == 0 {
            let all = self.review.paths(None);
            self.change_index("git.bulkStage", all, then)
        } else {
            let place = self.review.place.clone();
            self.ticked(place, then)
        }
    }

    pub fn commit(&mut self) {
        if self.review.busy.is_none() && !self.review.message.text.trim().is_empty() {
            self.review.busy = Some("Committing…");
            self.review.error = None;
            let message = self.review.message.text.trim().to_string();
            self.after_ticking(Then::Commit(message))
        }
    }

    pub fn write_message(&mut self) {
        if self.review.busy.is_none() {
            self.review.busy = Some("Writing a message…");
            self.review.error = None;
            self.after_ticking(Then::Write)
        }
    }

    fn ticked(&mut self, place: String, then: Then) {
        let here = place == self.review.place;
        let mut params = json!({ "worktree": selector(&place) });
        let sent = match then {
            Then::Nothing => true,
            Then::Commit(message) => {
                params["message"] = json!(message);
                self.ask("git.commit", params, Asked::Committed(place))
            }
            Then::Undo(paths) => {
                params["filePaths"] = json!(paths);
                self.ask("git.bulkDiscard", params, Asked::Undone(place))
            }
            Then::Write => self.ask("git.generateCommitMessage", params, Asked::Written(place)),
        };
        if !sent && here {
            self.review.busy = None
        }
    }

    pub fn take_ticked(&mut self, place: &str, then: Then, answer: Result<Value, String>) {
        if place != self.review.place {
            // Left meanwhile; what was asked for still happens there.
            match answer {
                Ok(_) => self.ticked(place.into(), then),
                Err(words) => drop(self.review.failed.insert(place.into(), words)),
            }
            return;
        }
        match answer {
            Ok(_) => self.ticked(place.into(), then),
            Err(words) => (self.review.busy, self.review.error) = (None, Some(words)),
        }
        self.look()
    }

    /// Asks before anything goes; with no file named, all of them are meant.
    pub fn may_undo(&mut self, path: Option<&str>) {
        if self.review.busy.is_none() {
            let files = self.review.files.iter().flatten().filter(|file| file.can_undo());
            let meant = files.filter(|file| path.is_none_or(|path| file.path == path));
            self.review.undoing = meant.map(|file| file.path.clone()).collect();
        }
    }

    pub fn undo(&mut self) {
        let meant = std::mem::take(&mut self.review.undoing);
        let files = self.review.files.iter().flatten().filter(|file| meant.contains(&file.path));
        let (mut all, mut staged) = (Vec::new(), Vec::new());
        for file in files {
            // A moved file goes back to where it was.
            let was = file.was.clone().filter(|_| file.status == "renamed");
            let paths = was.into_iter().chain([file.path.clone()]);
            if file.staged {
                staged.extend(paths.clone())
            }
            all.extend(paths)
        }
        if all.is_empty() || self.review.busy.is_some() {
            return;
        }
        self.review.busy = Some("Undoing…");
        self.review.error = None;
        if staged.is_empty() {
            let place = self.review.place.clone();
            self.ticked(place, Then::Undo(all))
        } else {
            self.change_index("git.bulkUnstage", staged, Then::Undo(all))
        }
    }

    pub fn push(&mut self) {
        let place = self.review.place.clone();
        let params = json!({ "worktree": selector(&place), "publish": !self.review.tracked });
        self.review.error = None;
        if self.review.busy.is_none() && self.ask("git.push", params, Asked::Pushed(place)) {
            self.review.busy = Some("Pushing…")
        }
    }

    /// A commit, a push or a written message came back.
    pub fn take_done(&mut self, place: &str, asked: Finished, answer: Result<Value, String>) {
        let answer = answer.and_then(|done| {
            let why = done["error"].as_str().map(str::trim).filter(|why| !why.is_empty());
            if done["success"] == false { Err(why.unwrap_or("That did not work.").into()) } else { Ok(done) }
        });
        if place != self.review.place {
            match (asked, answer) {
                (Finished::Commit, Ok(_)) => drop(self.review.unsent.remove(place)),
                (_, Err(words)) => drop(self.review.failed.insert(place.into(), words)),
                _ => {}
            }
            return;
        }
        self.review.busy = None;
        match answer {
            Ok(done) => match asked {
                Finished::Commit => self.review.message = TextEdit::default(),
                Finished::Message => self.review.message = TextEdit::new(done["message"].as_str().unwrap_or_default()),
                Finished::Push | Finished::Undo => {}
            },
            Err(words) => self.review.error = Some(words),
        }
        self.look()
    }

    /// The engine notes a remote when a project is added; one added since is in the project's own git settings.
    fn has_remote(&self) -> bool {
        let place = self.places.iter().find(|place| place.id == self.review.place);
        let project = place.and_then(|place| self.projects.iter().find(|one| one.id == place.project));
        project.is_some_and(|project| {
            let kept = Path::new(&project.path).join(".git/config");
            project.remote || std::fs::read_to_string(kept).is_ok_and(|kept| kept.contains("[remote "))
        })
    }

    pub fn can_push(&self) -> bool {
        self.review.remote && (self.review.ahead > 0 || !self.review.tracked)
    }
}

pub enum Finished {
    Commit,
    Push,
    Message,
    Undo,
}

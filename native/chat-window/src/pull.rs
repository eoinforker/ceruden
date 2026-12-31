//! The open branch's pull request: where it stands, or what is missing before one can be opened.

use crate::art;
use crate::look::Look;
use crate::review::selector;
use crate::state::{Asked, State};
use crate::view::{NAME, SMALL, STRONG, spinner};
use crate::welcome::{button, field};
use rune::{El, TextEdit, Tx, col, el, icon, row, text};
use serde_json::{Value, json};

/// Kept for each piece of work, so words begun for one are there on the way back.
#[derive(Default)]
pub struct Pull {
    /// What the engine says can be done.
    can: Value,
    title: TextEdit,
    about: TextEdit,
    /// The engine's own suggestions, which a newer one may replace.
    offered: (String, String),
    draft: bool,
    busy: Option<&'static str>,
    error: Option<String>,
}

pub enum Step {
    Look,
    /// The open one in full: its title, its state, its checks.
    Read,
    Write,
    Open,
}

impl Pull {
    pub fn focused(&self) -> bool {
        self.title.focused || self.about.focused
    }

    fn offer(&mut self, title: &str, about: &str) {
        for (edit, last, new) in
            [(&mut self.title, &mut self.offered.0, title), (&mut self.about, &mut self.offered.1, about)]
        {
            if edit.text == *last && edit.text != new {
                *edit = TextEdit::new(new)
            }
            *last = new.into()
        }
    }

    /// GitLab has its own name for them.
    fn name(&self) -> &'static str {
        if self.can["provider"] == "gitlab" { "merge request" } else { "pull request" }
    }
}

impl State {
    fn pull(&mut self) -> &mut Pull {
        self.pulls.entry(self.review.place.clone()).or_default()
    }

    /// Asks once the engine has said how the branch stands against its remote.
    pub fn look_for_pull(&mut self) {
        let Some(place) = self.places.iter().find(|place| place.id == self.review.place) else { return };
        if !self.review.remote || place.branch.is_empty() {
            return;
        }
        let (id, review) = (place.id.clone(), &self.review);
        let params = json!({
            "repo": selector(&place.project), "worktree": selector(&id), "branch": place.branch,
            "hasUncommittedChanges": review.dirty, "hasUpstream": review.tracked,
            "ahead": review.ahead, "behind": review.behind
        });
        self.ask("hostedReview.getCreationEligibility", params, Asked::Pull(id, Step::Look));
    }

    fn write_pull(&mut self) {
        let id = self.review.place.clone();
        let pull = self.pull();
        if pull.busy.is_some() {
            return;
        }
        let params = json!({
            "worktree": selector(&id), "base": pull.can["defaultBaseRef"], "provider": pull.can["provider"],
            "title": pull.title.text, "body": pull.about.text, "draft": pull.draft
        });
        (pull.busy, pull.error) = (Some("Writing it…"), None);
        if !self.ask("git.generatePullRequestFields", params, Asked::Pull(id, Step::Write)) {
            self.pull().busy = None
        }
    }

    fn open_pull(&mut self) {
        let id = self.review.place.clone();
        let project = self.places.iter().find(|place| place.id == id).map(|place| selector(&place.project));
        let pull = self.pull();
        let title = pull.title.text.trim();
        if pull.busy.is_some() || title.is_empty() {
            return;
        }
        let mut params = json!({
            "repo": project, "worktree": selector(&id), "provider": pull.can["provider"],
            "base": pull.can["defaultBaseRef"], "title": title, "body": pull.about.text, "draft": pull.draft
        });
        if let Some(head) = pull.can["head"].as_str() {
            params["head"] = json!(head)
        }
        (pull.busy, pull.error) = (Some("Opening it…"), None);
        if !self.ask("hostedReview.create", params, Asked::Pull(id, Step::Open)) {
            self.pull().busy = None
        }
    }

    fn read_pull(&mut self, id: &str) {
        let Some(place) = self.places.iter().find(|place| place.id == id) else { return };
        let params = json!({ "repo": selector(&place.project), "branch": place.branch, "active": true });
        self.ask("hostedReview.forBranch", params, Asked::Pull(id.into(), Step::Read));
    }

    pub fn take_pull(&mut self, place: String, step: Step, answer: Result<Value, String>) {
        let unasked = matches!(step, Step::Look | Step::Read);
        let id = place.clone();
        let pull = self.pulls.entry(place).or_default();
        if !unasked {
            pull.busy = None
        }
        let found = match answer {
            Ok(found) => found,
            Err(words) => {
                if !unasked {
                    pull.error = Some(words)
                }
                return;
            }
        };
        let words = |of: &Value, name: &str| of[name].as_str().unwrap_or_default().to_string();
        match step {
            Step::Look => {
                pull.offer(&words(&found, "title"), &words(&found, "body"));
                let known = pull.can["review"].clone();
                pull.can = found;
                if pull.can["review"].is_object() {
                    if known["number"] == pull.can["review"]["number"] {
                        pull.can["review"] = known
                    }
                    self.read_pull(&id)
                }
            }
            Step::Read if found["number"].is_u64() => pull.can["review"] = found,
            Step::Read => {}
            Step::Write if found["success"] == true => {
                pull.title = TextEdit::new(words(&found["fields"], "title"));
                pull.about = TextEdit::new(words(&found["fields"], "body"))
            }
            Step::Open if found["ok"] == true => {
                pull.can = json!({ "provider": pull.can["provider"], "review": {
                    "number": found["number"], "url": found["url"], "title": pull.title.text.trim(),
                    "state": if pull.draft { "draft" } else { "open" }
                }});
                (pull.title, pull.about) = Default::default();
                pull.offered = Default::default();
                self.read_pull(&id)
            }
            Step::Write | Step::Open => {
                let why = words(&found, "error");
                pull.error = Some(if why.trim().is_empty() { "That did not work.".into() } else { why })
            }
        }
    }

    pub fn pulls_offline(&mut self) {
        self.pulls.values_mut().for_each(|pull| pull.busy = None)
    }
}

fn typed(s: &mut State) -> &mut TextEdit {
    &mut s.pull().title
}

fn told(s: &mut State) -> &mut TextEdit {
    &mut s.pull().about
}

pub fn pull(s: &State, l: &Look) -> Option<El> {
    let pull = s.pulls.get(&s.review.place)?;
    let whole = col().key("pull").w_full().px(12.0).py(12.0).gap(10.0).border_sides([1.0, 0.0, 0.0, 0.0], l.line);
    if pull.can["review"].is_object() {
        return Some(whole.child(stands(&pull.can["review"], l)));
    }
    if s.review.compared["commitsAhead"].as_u64().is_none_or(|new| new == 0) {
        return None;
    }
    if pull.can["canCreate"] == true {
        return Some(form(s, pull, whole, l));
    }
    let name = pull.name();
    let base = pull.can["defaultBaseRef"].as_str().unwrap_or("The base branch");
    let (words, next) = match pull.can["blockedReason"].as_str()? {
        "dirty" => (format!("Commit your changes to open a {name}."), Some(("commit-first", "See them"))),
        "no_upstream" => (format!("Publish the branch to open a {name}."), Some(("push", "Publish branch"))),
        "needs_push" => (format!("Push your commits to open a {name}."), Some(("push", "Push"))),
        "needs_sync" => (format!("The branch is behind its remote. Pull first, then open a {name}."), None),
        "auth_required" => (format!("Sign in to your git host in the main app to open a {name}."), None),
        "base_not_on_remote" => (format!("{base} is not on the remote yet, so there is nothing to join."), None),
        _ => return None,
    };
    let busy = s.review.busy;
    let mut line = row()
        .w_full()
        .gap(10.0)
        .center_y()
        .child(text(busy.map_or(words, String::from)).font(NAME).color(l.quiet).wrap().grow(1.0).min_w(0.0));
    line = match next {
        _ if busy.is_some() => line.child(spinner(14.0, l.quiet)),
        Some((key, words)) => line.child(button(key, words, None, true, l).disabled(s.trouble.is_some()).on_press(
            move |s: &mut State| {
                if key == "push" { s.push() } else { s.view_whole(false) }
            },
        )),
        None => line,
    };
    let error = s.review.error.as_ref();
    Some(whole.children(error.map(|words| trouble(words, l))).child(line))
}

fn trouble(words: &str, l: &Look) -> El {
    text(words.to_string()).key("error").role("alert").font(NAME).color(l.bad).wrap().w_full()
}

/// The one that is open already; pressing it goes there.
fn stands(review: &Value, l: &Look) -> El {
    let (word, ink) = match review["state"].as_str().unwrap_or_default() {
        "open" => ("Open", l.added),
        "merged" => ("Merged", l.strong),
        "closed" => ("Closed", l.removed),
        "draft" => ("Draft", l.quiet),
        _ => ("", l.quiet),
    };
    let open = matches!(word, "Open" | "Draft");
    let checks = match review["status"].as_str().filter(|_| open) {
        Some("success") => Some(("Checks passed", l.quiet)),
        Some("failure") => Some(("Checks failed", l.bad)),
        Some("pending") => Some(("Checks running", l.quiet)),
        _ => None,
    };
    let url = review["url"].as_str().unwrap_or_default().to_string();
    let title = review["title"].as_str().unwrap_or("Pull request").to_string();
    let number = review["number"].as_u64().map(|number| format!("#{number}")).unwrap_or_default();
    row()
        .key("stands")
        .role("link")
        .label(format!("Open {number} {title} in the browser"))
        .focusable(true)
        .w_full()
        .h(36.0)
        .px(10.0)
        .gap(8.0)
        .center_y()
        .radius(9.0)
        .hover_fill(l.soft)
        .focus_ring(2.0, 0.0, l.ring)
        .on_press(move |_: &mut State, tx: &mut Tx| {
            if url.starts_with("https://") || url.starts_with("http://") {
                tx.open_url(&url).ok();
            }
        })
        .child(icon(&art::BRANCH, 15.0).color(ink))
        .child(text(title).font(STRONG).color(l.text).truncate().shrink().min_w(0.0))
        .child(text(number).font(SMALL).color(l.quiet))
        .child(el().grow(1.0))
        .children(checks.map(|(words, ink)| text(words).font(SMALL).color(ink)))
        .child(text(word).font(SMALL).color(ink))
}

fn form(s: &State, pull: &Pull, whole: El, l: &Look) -> El {
    let free = pull.busy.is_none() && s.trouble.is_none();
    let name = pull.name();
    let into = pull.can["defaultBaseRef"].as_str().unwrap_or_default();
    let mut buttons = row().w_full().gap(8.0).center_y();
    if let Some(words) = pull.busy {
        buttons = buttons.child(spinner(14.0, l.quiet)).child(text(words).font(NAME).color(l.quiet))
    } else {
        buttons = buttons.child(
            button("write-pull", "Write it for me", None, false, l)
                .disabled(!free)
                .on_press(|s: &mut State| s.write_pull()),
        )
    }
    let on = pull.draft;
    // Bitbucket has no drafts: asking for one would open it for everyone.
    let draft = (pull.can["provider"] != "bitbucket").then(|| {
        row()
            .key("draft")
            .role("checkbox")
            .label("Draft")
            .checked(on)
            .focusable(true)
            .h(34.0)
            .px(8.0)
            .gap(7.0)
            .center_y()
            .radius(9.0)
            .hover_fill(l.soft)
            .focus_ring(2.0, 0.0, l.ring)
            .on_press(|s: &mut State| {
                let pull = s.pull();
                pull.draft = !pull.draft
            })
            .child(crate::changes::ticked(on, l))
            .child(text("Draft").font(NAME).color(l.text))
    });
    buttons = buttons.child(el().grow(1.0)).children(draft).child(
        button(
            "open-pull",
            if name == "merge request" { "Open merge request" } else { "Open pull request" },
            None,
            true,
            l,
        )
        .disabled(!free || pull.title.text.trim().is_empty())
        .on_press(|s: &mut State| s.open_pull()),
    );
    whole
        .child(text(format!("New {name} into {into}")).font(SMALL).color(l.quiet))
        .children(pull.error.as_ref().map(|words| trouble(words, l)))
        .child(field(&pull.title, "pull-title", "Title", "Title", l).on_edit(typed))
        .child(field(&pull.about, "pull-about", "Description", "What it does and why", l).max_h(160.0).on_edit(told))
        .child(buttons)
}

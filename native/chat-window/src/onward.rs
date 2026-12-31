//! Carrying a chat on in a workspace of its own, with everything said so far.

use crate::request::{change, uuid};
use crate::state::{Asked, CREATE, State, plainly};
use rune::Tx;
use serde_json::{Value, json};

/// A chat on its way: which one, and what its copy is made from.
pub struct Leaving {
    session: String,
    through: String,
    agent: String,
}

impl State {
    /// The open chat's last finished reply, where its project is a git one.
    fn may_leave(&self) -> Option<(Leaving, &str, &str, &str)> {
        let chat = self.chat.as_ref().filter(|chat| chat.loaded && !chat.working)?;
        let thread = self.thread(&chat.session)?;
        let place = self.places.iter().find(|place| place.id == thread.place)?;
        if place.branch.is_empty() || place.bot_home {
            return None;
        }
        let leaving =
            Leaving { session: chat.session.clone(), through: chat.last_reply()?.into(), agent: thread.agent.clone() };
        Some((leaving, &place.project, &place.branch, &thread.name))
    }

    pub fn can_leave(&self) -> bool {
        self.moving || self.may_leave().is_some()
    }

    pub fn leave_for_own_place(&mut self) {
        if self.moving {
            return;
        }
        let Some((leaving, project, branch, name)) = self.may_leave() else { return };
        let title: String = name.trim().chars().take(120).collect();
        let mut params = json!({
            "repo": format!("id:{project}"), "name": folder_name(&title), "baseBranch": branch, "activate": false,
        });
        if !title.is_empty() {
            params["displayName"] = json!(title)
        }
        self.error = None;
        self.moving = self.ask("worktree.create", params, Asked::Left(leaving));
    }

    pub fn take_left(&mut self, leaving: Leaving, answer: Result<Value, String>) {
        let place = answer.and_then(|made| {
            made["worktree"]["id"].as_str().map(String::from).ok_or_else(|| "The workspace was not made.".into())
        });
        let place = match place {
            Ok(place) => place,
            Err(words) => return self.stay(words),
        };
        let session = uuid();
        let fields = json!({ "worktree": format!("id:{place}"), "agent": leaving.agent,
            "forkFrom": { "sessionId": leaving.session, "throughItemId": leaving.through } });
        let params = change(CREATE, &session, None, fields);
        self.moving = self.ask(CREATE, params, Asked::Arrived(leaving.session, session));
    }

    pub fn take_arrived(&mut self, from: &str, session: String, answer: Result<Value, String>, tx: &mut Tx) {
        let answer = answer.and_then(|made| match &made["ok"] {
            Value::Bool(false) => {
                Err(made["refusal"]["message"].as_str().unwrap_or("The chat could not come along.").into())
            }
            _ => Ok(()),
        });
        // Its workspace is new, so it is listed either way.
        self.list();
        if let Err(words) = answer {
            return self.stay(words);
        }
        self.moving = false;
        // Another chat opened meanwhile is not taken away.
        if self.chat.as_ref().is_some_and(|chat| chat.session == from) {
            self.open(session);
            tx.focus("draft", false)
        }
    }

    fn stay(&mut self, words: String) {
        self.moving = false;
        self.error = Some(plainly(words))
    }
}

/// A title as a folder and branch name.
fn folder_name(title: &str) -> String {
    let plain: String =
        title.to_lowercase().chars().map(|letter| if letter.is_ascii_alphanumeric() { letter } else { ' ' }).collect();
    let mut name = String::new();
    for word in plain.split_whitespace() {
        if name.len() + word.len() > 48 {
            break;
        }
        if !name.is_empty() {
            name.push('-')
        }
        name.push_str(word)
    }
    if name.is_empty() { "chat".into() } else { name }
}

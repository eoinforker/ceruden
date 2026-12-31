//! First-run setup, and adding a project later: what to work on, who helps, and a first task.

use crate::engine::News;
use crate::files::slashed;
use crate::state::{Asked, State};
use rune::edit::{Key, KeyEvent};
use rune::{FileDialogOptions, TextEdit, Tx};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// The agents this window can chat with, the first one found being the first choice.
const LOOK_AT: usize = 150;
const PLAYGROUND: &str = "playground";
pub const FREE_STARTER_AGENT: &str = "opencode";

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum FreeStarter {
    Idle,
    SettingUp,
    Failed(String),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Step {
    Project,
    Helper,
    Task,
}

/// A project that agents on this computer already worked in.
pub struct Found {
    pub path: String,
    pub name: String,
    pub last: Option<String>,
    pub at: f64,
    pub agents: Vec<String>,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Naming {
    Link,
    Folder,
}

#[derive(Clone, Copy, PartialEq)]
enum Want {
    Later,
    Nothing,
    Typed,
    FreeStarter,
}

pub struct Setup {
    pub step: Step,
    /// Only a project is wanted: everything else is set up already.
    pub adding: bool,
    /// None while still looking.
    pub found: Option<Vec<Found>>,
    pub naming: Option<Naming>,
    pub typed: TextEdit,
    pub task: TextEdit,
    pub busy: bool,
    pub free_starter: FreeStarter,
    /// The project picked, by id, and its newest chat's title.
    project: Option<(String, Option<String>)>,
    parent: Option<String>,
    /// Waiting on `parent` before running the action the user already pressed.
    want: Option<Want>,
    /// Start was pressed before the engine had listed the project.
    go: bool,
}

impl Setup {
    pub fn steps(&self, agents: usize) -> &'static [Step] {
        match (self.adding, agents) {
            (true, _) => &[Step::Project],
            (_, 1) => &[Step::Project, Step::Task],
            _ => &[Step::Project, Step::Helper, Step::Task],
        }
    }

    pub fn ideas(&self) -> Vec<String> {
        let Some((_, last)) = &self.project else { return Vec::new() };
        let mut ideas: Vec<String> = Vec::new();
        if let Some(chat) = last {
            ideas.push(format!("I was last working on “{chat}”. Check what’s done and tell me what’s left."))
        }
        let usual = [
            "Explain what this project does and where I should start reading.",
            "Run the tests and fix the first thing that fails.",
            "Suggest three small improvements, then wait for me to pick one.",
        ];
        let new = [
            "Ask me what I want to build, then write a short plan.",
            "Build a one-page site that says hello, so I can see how this works.",
            "Make a small game I can play in a browser.",
        ];
        ideas.extend(if self.fresh() { new } else { usual }.map(String::from));
        ideas
    }

    /// First-run setup that nobody has answered yet.
    pub fn untouched(&self) -> bool {
        !self.adding
            && !self.busy
            && !matches!(self.free_starter, FreeStarter::SettingUp)
            && self.project.is_none()
            && self.want.is_none()
    }

    fn fresh(&self) -> bool {
        self.naming == Some(Naming::Folder)
    }
}

impl State {
    pub fn set_up(&mut self, adding: bool) {
        self.setup = Some(Setup {
            step: Step::Project,
            adding,
            found: None,
            naming: None,
            typed: TextEdit::default(),
            task: TextEdit::default(),
            busy: false,
            free_starter: FreeStarter::Idle,
            project: None,
            parent: None,
            want: None,
            go: false,
        });
        self.error = None;
        self.look_around()
    }

    /// Asked again after a reconnect, which forgets what was still unanswered.
    pub fn look_around(&mut self) {
        let Some(setup) = &mut self.setup else { return };
        if matches!(setup.free_starter, FreeStarter::SettingUp) {
            setup.free_starter = FreeStarter::Idle;
        }
        if setup.want.is_none() {
            setup.busy = false;
        }
        let need_history = setup.found.is_none();
        self.look_for_agents(false);
        self.ask("repo.defaultCreateParent", json!({}), Asked::Parent);
        if need_history {
            self.ask("aiVault.listSessions", json!({ "limit": LOOK_AT }), Asked::History);
        }
    }

    pub fn look_for_agents(&mut self, again: bool) {
        self.agents = None;
        self.ask(if again { "preflight.refreshAgents" } else { "preflight.detectAgents" }, json!({}), Asked::Agents);
        self.ask("settings.getAgentLaunch", Value::Null, Asked::Access);
    }

    pub fn take_agents(&mut self, answer: &Value) {
        let listed = answer.as_array().or(answer["agents"].as_array());
        let has = |name: &&str| listed.is_some_and(|all| all.iter().any(|one| one == name));
        let agents: Vec<String> = crate::agents::all().filter(has).map(String::from).collect();
        if !agents.contains(&self.helper) {
            self.helper = agents.first().cloned().unwrap_or_default()
        }
        // Only one agent is installed, so skip straight from the waiting Helper step to Task.
        if agents.len() == 1
            && let Some(setup) = &mut self.setup
            && setup.step == Step::Helper
        {
            setup.step = Step::Task
        }
        self.agents = Some(agents);
    }

    /// Finding the projects behind old chats reads folders, so it happens off to the side.
    pub fn take_history(&mut self, answer: Result<Value, String>) {
        let (inbox, wake) = (self.inbox.clone(), self.wake.clone());
        std::thread::spawn(move || {
            let found = answer.map(|chats| projects_of(&chats, home().as_deref())).unwrap_or_default();
            inbox.lock().unwrap().push(News::Found(found));
            if let Some(wake) = wake {
                wake()
            }
        });
    }

    pub fn take_found(&mut self, found: Vec<Found>) {
        let known: Vec<&str> = self.projects.iter().map(|project| project.path.as_str()).collect();
        let found =
            found.into_iter().filter(|one| !known.iter().any(|path| same_path(path, &one.path))).take(4).collect();
        if let Some(setup) = &mut self.setup {
            setup.found = Some(found)
        }
    }

    pub fn take_parent(&mut self, answer: &Value) {
        let parent = answer["parentPath"]
            .as_str()
            .filter(|path| !path.is_empty())
            .map(String::from)
            .or_else(|| home().map(|path| path.to_string_lossy().into_owned()));
        let want = if let Some(setup) = &mut self.setup {
            setup.parent = parent;
            let want = setup.want.take();
            if want.is_some() {
                setup.busy = false;
            }
            want
        } else {
            return;
        };
        match want {
            Some(Want::Later) => self.set_up_later(),
            Some(Want::Nothing) => self.start_from_nothing(),
            Some(Want::Typed) => self.add_typed(),
            Some(Want::FreeStarter) => self.land_free_starter(),
            None => {}
        }
    }

    fn parent_or_wait(&mut self, want: Want) -> Option<String> {
        let parent = self.setup.as_ref()?.parent.clone();
        if parent.is_some() {
            return parent;
        }
        let asking = self.asked.values().any(|asked| matches!(asked, Asked::Parent));
        if self.line.is_none() || asking {
            if let Some(setup) = &mut self.setup {
                setup.want = Some(want);
                setup.busy = true;
            }
            return None;
        }
        let fallback = home().map(|path| path.to_string_lossy().into_owned());
        if fallback.is_none() {
            self.error = Some("Ceruden could not find a folder to put this project in.".into());
        }
        fallback
    }

    pub fn pick_folder(&mut self, tx: &mut Tx) {
        tx.open_folder(FileDialogOptions::default(), |s: &mut State, answer, _| match answer {
            Ok(Some(path)) => s.add(path.to_string_lossy().into(), None),
            Ok(None) => {}
            Err(_) => s.error = Some("Your computer could not show a folder picker.".into()),
        })
    }

    pub fn add(&mut self, path: String, last: Option<String>) {
        self.adding("repo.add", json!({ "path": path }), last)
    }

    fn adding(&mut self, method: &str, params: Value, last: Option<String>) {
        if self.setup.as_ref().is_none_or(|setup| setup.busy) {
            return;
        }
        self.error = None;
        let asked = self.ask(method, params, Asked::Added(last));
        if let Some(setup) = &mut self.setup {
            setup.busy = asked
        }
    }

    /// Clones the link, or makes the folder, that was just typed.
    pub fn add_typed(&mut self) {
        let Some(setup) = &self.setup else { return };
        let (typed, naming) = (setup.typed.text.trim().to_string(), setup.naming);
        if typed.is_empty() {
            return;
        }
        let Some(parent) = self.parent_or_wait(Want::Typed) else { return };
        match naming {
            Some(Naming::Link) => self.adding("repo.clone", json!({ "url": typed, "destination": parent }), None),
            _ => self.make_folder(&parent, &typed),
        }
    }

    pub fn start_from_nothing(&mut self) {
        self.error = None;
        let Some(setup) = &mut self.setup else { return };
        setup.naming = Some(Naming::Folder);
        if setup.adding {
            setup.typed = TextEdit::default();
            return;
        }
        if let Some(parent) = self.parent_or_wait(Want::Nothing) {
            self.make_folder(&parent, PLAYGROUND)
        }
    }

    fn make_folder(&mut self, parent: &str, name: &str) {
        let already = Path::new(parent).join(name);
        if name == PLAYGROUND && already.is_dir() {
            self.adding("repo.add", json!({ "path": already.to_string_lossy() }), None)
        } else {
            // A plain folder needs no git name, which someone new may not have set.
            let kind = if name == PLAYGROUND { "folder" } else { "git" };
            self.adding("repo.create", json!({ "parentPath": parent, "name": name, "kind": kind }), None)
        }
    }

    pub fn take_added(&mut self, last: Option<String>, answer: Result<Value, String>) {
        let Some(setup) = &mut self.setup else { return };
        setup.busy = false;
        setup.want = None;
        match answer.and_then(refused) {
            Ok(added) => {
                setup.project = Some((added["repo"]["id"].as_str().unwrap_or_default().into(), last));
                // "Set up later" asks for nothing more.
                let done = setup.go || setup.adding;
                setup.go = done;
                if !done {
                    setup.task = TextEdit::new(setup.ideas().into_iter().next().unwrap_or_default());
                    self.onward()
                }
                self.list()
            }
            Err(words) => {
                setup.go = false;
                self.error = Some(words)
            }
        }
    }

    pub fn next_step(&self) -> Option<Step> {
        let setup = self.setup.as_ref()?;
        match setup.step {
            Step::Project if setup.adding => None,
            Step::Project if self.agents.as_ref().is_some_and(|all| all.len() == 1) => Some(Step::Task),
            Step::Project => Some(Step::Helper),
            Step::Helper => Some(Step::Task),
            Step::Task => None,
        }
    }

    pub fn onward(&mut self) {
        let next = self.next_step();
        let Some(setup) = &mut self.setup else { return };
        match next {
            Some(step) => setup.step = step,
            None => {
                setup.go = true;
                self.finish_setup()
            }
        }
    }

    pub fn set_up_later(&mut self) {
        let Some(setup) = &mut self.setup else { return };
        setup.task = TextEdit::default();
        if setup.adding {
            self.setup = None;
        } else if setup.project.is_some() {
            setup.go = true;
            self.finish_setup()
        } else if !self.starting() {
            self.setup = None;
        } else if let Some(parent) = self.parent_or_wait(Want::Later) {
            if let Some(setup) = &mut self.setup {
                setup.naming = Some(Naming::Folder);
            }
            self.make_folder(&parent, PLAYGROUND);
            if let Some(setup) = &mut self.setup {
                setup.go = setup.busy
            }
        }
    }

    pub fn setup_key(&mut self, event: &KeyEvent, tx: &mut Tx) -> bool {
        let Some(setup) = &mut self.setup else { return false };
        if event.key == Key::Escape && setup.naming.is_some() && !setup.busy {
            setup.naming = None;
            setup.want = None;
            self.error = None
        } else if event.key == Key::Escape && setup.adding {
            self.setup = None;
            self.settle();
            tx.focus("draft", false)
        } else {
            return false;
        }
        true
    }

    /// User-triggered 1-click free starter bootstrap (never called automatically on startup).
    pub fn start_free_starter(&mut self) {
        let Some(setup) = &mut self.setup else { return };
        if setup.busy || matches!(setup.free_starter, FreeStarter::SettingUp) {
            return;
        }
        self.error = None;
        setup.free_starter = FreeStarter::SettingUp;
        let asked = self.ask("onboarding.setupFreeStarter", json!({}), Asked::FreeStarter);
        if let Some(setup) = &mut self.setup {
            if asked {
                setup.busy = true;
            } else {
                setup.free_starter =
                    FreeStarter::Failed("Ceruden is still starting up. Wait a moment and try again.".into());
            }
        }
    }

    /// Applies the free starter bootstrap reply. Returns true when it landed straight in the fast composer.
    pub fn take_free_starter(&mut self, answer: Result<Value, String>) -> bool {
        let Some(setup) = &mut self.setup else { return false };
        setup.busy = false;
        let parsed = match answer {
            Ok(value) if value["ok"].as_bool() == Some(true) => Ok(value),
            Ok(value) => Err(value["message"]
                .as_str()
                .filter(|words| !words.trim().is_empty())
                .unwrap_or(
                    "Could not set up the free starter right now. Check your connection and try again, or sign in to Claude Code, Codex, or Gemini instead.",
                )
                .to_string()),
            Err(words) => Err(words),
        };
        match parsed {
            Ok(ready) => {
                let agent =
                    ready["agent"].as_str().filter(|name| !name.is_empty()).unwrap_or(FREE_STARTER_AGENT).to_string();
                let model = ready["model"].as_str().filter(|name| !name.is_empty()).map(String::from);
                let listed = ready["agents"].as_array();
                let mut agents: Vec<String> = crate::agents::all()
                    .filter(|known| listed.is_some_and(|all| all.iter().any(|one| one == known)))
                    .map(String::from)
                    .collect();
                if !agents.contains(&agent) {
                    agents.push(agent.clone());
                }
                self.agents = Some(agents);
                self.helper = agent;
                self.starter_model = model;
                self.error = None;
                if let Some(setup) = &mut self.setup {
                    setup.free_starter = FreeStarter::Idle;
                    setup.task = TextEdit::default();
                }
                self.land_free_starter();
                self.setup.is_none()
            }
            Err(words) => {
                if let Some(setup) = &mut self.setup {
                    setup.free_starter = FreeStarter::Failed(words);
                }
                false
            }
        }
    }

    fn land_free_starter(&mut self) {
        let has_project = self.setup.as_ref().is_some_and(|setup| setup.project.is_some());
        if has_project {
            if let Some(setup) = &mut self.setup {
                setup.go = true;
            }
            self.finish_setup();
            if self.setup.is_some() {
                self.list();
            }
        } else if let Some(parent) = self.parent_or_wait(Want::FreeStarter) {
            if let Some(setup) = &mut self.setup {
                setup.naming = Some(Naming::Folder);
            }
            self.make_folder(&parent, PLAYGROUND);
            if let Some(setup) = &mut self.setup {
                setup.go = setup.busy;
            }
        }
    }

    /// Opens the picked project once the engine has listed it, with the first task already sent.
    pub fn finish_setup(&mut self) {
        let Some(setup) = self.setup.as_ref().filter(|setup| setup.go) else { return };
        let Some((project, _)) = &setup.project else { return };
        let Some(place) = self.places.iter().find(|place| place.project == *project).map(|place| place.id.clone())
        else {
            return;
        };
        let task = setup.task.text.trim().to_string();
        self.start(place);
        self.focused = false;
        if !task.is_empty() {
            self.send_new(task.into())
        }
    }
}

/// Compares folder paths across platforms, ignoring slash direction, trailing slashes, and Windows case.
pub fn same_path(a: &str, b: &str) -> bool {
    let norm = |path: &str| {
        let s = slashed(path);
        let trimmed = s.trim_end_matches('/');
        if trimmed.is_empty() && s.starts_with('/') { "/".to_string() } else { trimmed.to_string() }
    };
    let (a, b) = (norm(a), norm(b));
    let windows = cfg!(windows) || a.as_bytes().get(1) == Some(&b':') || b.as_bytes().get(1) == Some(&b':');
    if windows { a.eq_ignore_ascii_case(&b) } else { a == b }
}

pub fn home() -> Option<PathBuf> {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from)
}

fn projects_of(chats: &Value, home: Option<&Path>) -> Vec<Found> {
    let mut roots: HashMap<String, Option<String>> = HashMap::new();
    let mut found: Vec<Found> = Vec::new();
    for chat in chats["sessions"].as_array().into_iter().flatten().filter(|chat| chat["subagent"].is_null()) {
        let Some(cwd) = chat["cwd"].as_str() else { continue };
        let root = roots.entry(cwd.into()).or_insert_with(|| main_checkout(Path::new(cwd), home));
        let Some(root) = root.clone() else { continue };
        let at = chat["updatedAt"].as_str().or(chat["modifiedAt"].as_str()).and_then(time).unwrap_or(0.0);
        let agent = chat["agent"].as_str().unwrap_or_default().to_string();
        let title = title(chat);
        let one = match found.iter().position(|one| one.path == root) {
            Some(at) => &mut found[at],
            None => {
                let name = Path::new(&root).file_name().map_or(root.clone(), |name| name.to_string_lossy().into());
                found.push(Found { path: root, name, last: None, at: 0.0, agents: Vec::new() });
                found.last_mut().unwrap()
            }
        };
        if !one.agents.contains(&agent) {
            one.agents.push(agent)
        }
        if title.is_some() && (one.last.is_none() || at > one.at) {
            one.last = title
        }
        one.at = one.at.max(at);
    }
    found.sort_by(|a, b| b.at.total_cmp(&a.at));
    found
}

/// None for a chat with no words of its own, listed as its agent and id.
pub fn title(chat: &Value) -> Option<String> {
    let line = chat["title"].as_str()?.split_whitespace().collect::<Vec<_>>().join(" ");
    let id: String = chat["sessionId"].as_str().unwrap_or_default().chars().take(8).collect();
    if line.is_empty() || (!id.is_empty() && line.ends_with(&id)) {
        return None;
    }
    Some(if line.chars().count() > 80 { line.chars().take(79).collect::<String>() + "…" } else { line })
}

/// The repository a folder belongs to; for a worktree, the one it was made from.
fn main_checkout(folder: &Path, home: Option<&Path>) -> Option<String> {
    // Reading a network share can hang.
    let shared = slashed(&folder.to_string_lossy()).starts_with("//");
    if !folder.is_absolute() || shared {
        return None;
    }
    for up in folder.ancestors().take_while(|up| Some(*up) != home) {
        let git = up.join(".git");
        if git.is_dir() {
            return Some(up.to_string_lossy().into());
        }
        if let Ok(link) = std::fs::read_to_string(&git) {
            let to = PathBuf::from(link.trim().strip_prefix("gitdir:")?.trim());
            let main = to.ancestors().find(|part| part.file_name().is_some_and(|name| name == ".git"))?.parent()?;
            // Git writes `/` on Windows too; put together again, a path has the computer's own.
            let main: PathBuf = main.components().collect();
            return (main.is_absolute() && main.is_dir() && Some(&*main) != home)
                .then(|| main.to_string_lossy().into());
        }
    }
    None
}

/// Milliseconds since 1970 for the engine's `2026-01-31T09:30:00.000Z`.
pub fn time(iso: &str) -> Option<f64> {
    let part = |from: usize, to: usize| iso.get(from..to)?.parse::<i64>().ok();
    let (year, month, day) = (part(0, 4)?, part(5, 7)?, part(8, 10)?);
    let shifted = if month > 2 { year } else { year - 1 };
    let days = 365 * shifted + shifted / 4 - shifted / 100
        + shifted / 400
        + (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5
        + day
        - 719_469;
    Some((((days * 24 + part(11, 13)?) * 60 + part(14, 16)?) * 60 + part(17, 19)?) as f64 * 1000.0)
}

/// Adding a project can be answered, and the answer be that it was not done.
fn refused(answer: Value) -> Result<Value, String> {
    match answer["error"].as_str() {
        Some(why) => Err(why.into()),
        None => Ok(answer),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_engines_times() {
        assert_eq!(time("2026-12-27T20:29:13.170Z"), Some(1_798_403_353_000.0));
        assert_eq!(time("2024-02-29T00:00:00.000Z"), Some(1_709_164_800_000.0));
    }

    #[test]
    fn a_worktree_belongs_to_the_checkout_it_was_made_from() {
        let base = std::env::temp_dir().join(format!("ceruden-setup-{}", std::process::id()));
        let (main, tree) = (base.join("shop"), base.join("trees/fix"));
        std::fs::create_dir_all(main.join(".git/worktrees/fix")).unwrap();
        std::fs::create_dir_all(tree.join("src")).unwrap();
        std::fs::write(tree.join(".git"), format!("gitdir: {}\n", main.join(".git/worktrees/fix").display())).unwrap();
        let wanted = Some(main.to_string_lossy().into_owned());
        assert_eq!(main_checkout(&tree.join("src"), None), wanted);
        assert_eq!(main_checkout(&main, None), wanted);
        assert_eq!(main_checkout(&base, Some(&base)), None);
        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn compares_paths_across_slashes_and_windows_case() {
        assert!(same_path(r"C:\Users\Me\Shop\", "c:/users/me/shop"));
        assert!(same_path("/home/me/shop/", "/home/me/shop"));
        assert!(!same_path("/home/me/shop", "/home/me/shopping"));
    }

    #[test]
    fn single_agent_arrival_never_skips_task_step() {
        let mut state = State::default();
        state.set_up(false);
        state.setup.as_mut().unwrap().step = Step::Helper;
        state.agents = Some(vec!["claude".into()]);
        assert_eq!(state.next_step(), Some(Step::Task));

        state.agents = None;
        state.take_agents(&json!({ "agents": ["claude"] }));
        assert_eq!(state.setup.as_ref().unwrap().step, Step::Task);
        assert_eq!(state.next_step(), None);
    }

    #[test]
    fn free_starter_never_auto_runs_on_setup_and_lands_in_composer_on_success() {
        let mut state = State::default();
        state.line = Some(crate::engine::Line::fake());
        state.set_up(false);
        assert!(!state.asked.values().any(|asked| matches!(asked, Asked::FreeStarter)));
        assert_eq!(state.setup.as_ref().unwrap().free_starter, FreeStarter::Idle);

        state.places.push(crate::people::Place {
            id: "place-1".into(),
            project: "proj-1".into(),
            name: "playground".into(),
            branch: "main".into(),
            glyph: 0,
            bot_home: false,
        });
        state.setup.as_mut().unwrap().project = Some(("proj-1".into(), None));
        state.setup.as_mut().unwrap().step = Step::Helper;

        state.start_free_starter();
        assert_eq!(state.setup.as_ref().unwrap().free_starter, FreeStarter::SettingUp);
        assert!(state.setup.as_ref().unwrap().busy);
        assert!(state.asked.values().any(|asked| matches!(asked, Asked::FreeStarter)));

        let landed = state.take_free_starter(Ok(json!({
            "ok": true,
            "agent": "opencode",
            "model": "opencode/big-pickle",
            "agents": ["opencode"]
        })));
        assert!(landed);
        assert!(state.setup.is_none());
        let fresh = state.fresh.as_ref().expect("lands directly in composer");
        assert_eq!(fresh.place, "place-1");
        assert_eq!(fresh.agent, "opencode");
        assert_eq!(fresh.model.as_deref(), Some("opencode/big-pickle"));
    }

    #[test]
    fn free_starter_handles_offline_failure_cleanly_and_allows_retry() {
        let mut state = State::default();
        state.line = Some(crate::engine::Line::fake());
        state.set_up(false);
        state.agents = Some(Vec::new());
        state.start_free_starter();

        let landed = state.take_free_starter(Ok(json!({
            "ok": false,
            "code": "offline",
            "message": "You appear to be offline.",
            "retryable": true
        })));
        assert!(!landed);
        let setup = state.setup.as_ref().unwrap();
        assert!(!setup.busy);
        assert_eq!(setup.free_starter, FreeStarter::Failed("You appear to be offline.".into()));

        state.start_free_starter();
        assert_eq!(state.setup.as_ref().unwrap().free_starter, FreeStarter::SettingUp);
        assert!(state.setup.as_ref().unwrap().busy);
    }
}

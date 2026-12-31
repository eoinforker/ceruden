//! Who and what the sidebar lists: projects, the work in them, bots, and what is left of each plan.

use crate::art::{COLORS, Front, PLAIN, glyph_count};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

fn words(from: &Value, name: &str) -> String {
    from[name].as_str().unwrap_or_default().into()
}

fn each<'a>(from: &'a Value, name: &str) -> impl Iterator<Item = &'a Value> {
    from[name].as_array().into_iter().flatten()
}

pub struct Project {
    pub id: String,
    pub name: String,
    pub path: String,
    pub front: Front,
    pub color: String,
    /// It can be pushed somewhere.
    pub remote: bool,
    /// Its files are on another computer.
    pub away: bool,
}

impl Project {
    /// Oldest first, so a new project never changes the letters or colour of one already known.
    pub fn read(found: &Value) -> Vec<Project> {
        let mut repos: Vec<&Value> = each(found, "repos").collect();
        repos.sort_by(|a, b| {
            let at = |repo: &Value| repo["addedAt"].as_f64().unwrap_or(0.0);
            at(a).total_cmp(&at(b)).then_with(|| a["id"].as_str().cmp(&b["id"].as_str()))
        });
        let set = |repo: &Value| {
            let color = repo["badgeColor"].as_str().unwrap_or(PLAIN).to_lowercase();
            (color.len() == 7 && color.starts_with('#') && color != PLAIN).then_some(color)
        };
        let mut letters: HashSet<String> = repos
            .iter()
            .filter(|repo| repo["repoIcon"]["type"] == "letters")
            .map(|repo| words(&repo["repoIcon"], "text").to_uppercase())
            .collect();
        let used: HashSet<String> = repos.iter().filter_map(|repo| set(repo)).collect();
        let free: Vec<&str> = COLORS.into_iter().filter(|color| !used.contains(*color)).collect();
        let (mut next, mut homes) = (0, 0);
        let mut projects = Vec::new();
        for repo in repos {
            let (name, picture) = (words(repo, "displayName"), &repo["repoIcon"]);
            let front = match (picture["type"].as_str(), picture["name"].as_str()) {
                (Some("letters"), _) => Front::Letters(words(picture, "text").chars().take(2).collect()),
                (Some("emoji"), _) => Front::Emoji(words(picture, "emoji")),
                (Some("lucide"), Some("House")) => Front::House,
                _ if name.trim() == "~" => Front::House,
                _ => {
                    let made = initials(&name, &letters);
                    letters.insert(made.clone());
                    Front::Letters(made)
                }
            };
            let color = set(repo).unwrap_or_else(|| {
                let count = if front == Front::House { &mut homes } else { &mut next };
                *count += 1;
                let nth = *count - 1;
                match (front == Front::House, free.len()) {
                    (true, _) if nth == 0 => PLAIN,
                    (_, 0) => PLAIN,
                    (home, many) => free[(nth - usize::from(home)) % many],
                }
                .into()
            });
            projects.push(Project {
                id: words(repo, "id"),
                path: words(repo, "path"),
                name,
                front,
                color,
                away: repo["connectionId"].as_str().is_some_and(|id| !id.is_empty()),
                remote: repo["gitRemoteIdentity"].is_object() || repo["upstream"].is_object(),
            })
        }
        projects
    }
}

const FILLER: [&str; 18] = [
    "the", "a", "an", "of", "and", "js", "ts", "jsx", "tsx", "py", "rb", "rs", "io", "com", "org", "net", "dev", "git",
];

/// Two letters from a project's name that no other project shows yet.
fn initials(name: &str, taken: &HashSet<String>) -> String {
    let mut split = String::new();
    let mut before = ' ';
    for letter in name.chars() {
        if (before.is_lowercase() && letter.is_uppercase()) || (before.is_alphabetic() && letter.is_numeric()) {
            split.push(' ')
        }
        split.push(if letter.is_alphanumeric() { letter } else { ' ' });
        before = letter;
    }
    let all: Vec<&str> = split.split_whitespace().collect();
    let useful: Vec<&str> =
        all.iter().copied().filter(|word| !FILLER.contains(&word.to_lowercase().as_str())).collect();
    let parts: Vec<Vec<char>> = if useful.is_empty() { all } else { useful }
        .into_iter()
        .map(|word| word.to_uppercase().chars().collect())
        .collect();
    let Some(first) = parts.first() else { return "?".into() };
    let pair = |second: Option<&char>| first.iter().take(1).chain(second).collect::<String>();
    let mut picks: Vec<String> = parts[1..].iter().map(|word| pair(word.first())).collect();
    picks.push(pair(first.get(1)));
    picks.extend(first.iter().skip(2).filter(|letter| !"AEIOUY".contains(**letter)).map(|letter| pair(Some(letter))));
    picks.extend(first.iter().skip(2).map(|letter| pair(Some(letter))));
    picks.iter().find(|pick| !taken.contains(*pick)).unwrap_or(&picks[0]).clone()
}

pub struct Place {
    pub id: String,
    pub name: String,
    pub project: String,
    pub branch: String,
    pub glyph: usize,
    pub bot_home: bool,
}

impl Place {
    /// Where it is on disk, which its id ends with.
    pub fn folder(&self) -> &str {
        self.id.split_once("::").map_or("", |(_, folder)| folder)
    }

    pub fn read(found: &Value) -> Vec<Place> {
        let mut all: Vec<&Value> = each(found, "worktrees").filter(|one| one["isArchived"] != true).collect();
        let made = |one: &Value| one["createdAt"].as_f64().unwrap_or(0.0);
        all.sort_by(|a, b| {
            made(a).total_cmp(&made(b)).then_with(|| a["worktreeId"].as_str().cmp(&b["worktreeId"].as_str()))
        });
        let count = glyph_count().max(1);
        let mut taken: HashMap<String, HashSet<usize>> = HashMap::new();
        all.into_iter()
            .map(|one| {
                let (id, project) = (words(one, "worktreeId"), words(one, "repoId"));
                let taken = taken.entry(project.clone()).or_default();
                if taken.len() == count {
                    taken.clear()
                }
                let mut glyph = steady(&format!("{}|{id}", one["hostId"].as_str().unwrap_or("local")), count);
                while !taken.insert(glyph) {
                    glyph = (glyph + 1) % count
                }
                Place {
                    name: words(one, "displayName"),
                    branch: words(one, "branch").trim_start_matches("refs/heads/").into(),
                    bot_home: one["botHome"] == true,
                    id,
                    project,
                    glyph,
                }
            })
            .collect()
    }
}

/// The app's own choice of mark for a piece of work, so both windows show the same one.
fn steady(identity: &str, count: usize) -> usize {
    let hash =
        identity.encode_utf16().fold(2_166_136_261_u32, |hash, unit| (hash ^ u32::from(unit)).wrapping_mul(16_777_619));
    (hash ^ hash >> 15) as usize % count
}

pub struct Bot {
    pub id: String,
    pub name: String,
    pub agent: String,
    /// The place its chats are in.
    pub home: String,
    pub paused: bool,
    /// Hands code work to worker agents instead of doing it directly.
    pub use_helpers: bool,
    /// Keeps a list of tasks and questions instead of only answering in chat.
    pub track_items: bool,
    /// Something it is on waits for an answer.
    pub needs: bool,
    pub avatar: String,
    pub color: Option<String>,
    pub session: String,
}

impl Bot {
    pub fn read(found: &Value) -> Vec<Bot> {
        each(found, "bots")
            .map(|bot| Bot {
                id: words(bot, "id"),
                name: words(bot, "name"),
                avatar: words(bot, "avatar"),
                agent: words(bot, "agent"),
                home: format!("folder:{}", words(bot, "folderWorkspaceId")),
                paused: bot["paused"] == true,
                use_helpers: bot["useHelpers"] != false,
                track_items: bot["trackItems"] != false,
                needs: found["needsYou"][words(bot, "id")].as_u64().is_some_and(|count| count > 0),
                color: bot["avatarColor"].as_str().map(String::from),
                session: words(bot, "chatSessionId"),
            })
            .collect()
    }
}

/// How much of one plan is used: each window's percentage and when it starts again.
#[derive(PartialEq)]
pub struct Meter {
    pub agent: String,
    pub windows: Vec<(f64, Option<f64>)>,
}

impl Meter {
    pub fn take(meters: &mut Vec<Meter>, event: &Value) -> bool {
        let limits = &event["snapshot"]["rateLimits"];
        if !limits.is_object() {
            return false;
        }
        let next: Vec<Meter> = ["claude", "codex", "gemini", "grok", "cursor", "copilot", "kimi"]
            .iter()
            .filter_map(|name| {
                let one = &limits[*name];
                let windows: Vec<_> = ["session", "weekly", "monthly"]
                    .iter()
                    .filter_map(|window| {
                        Some((one[*window]["usedPercent"].as_f64()?, one[*window]["resetsAt"].as_f64()))
                    })
                    .take(2)
                    .collect();
                (!windows.is_empty()).then(|| Meter { agent: (*name).into(), windows })
            })
            .collect();
        if next == *meters {
            return false;
        }
        *meters = next;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // Hardcoded from the app: a different answer would show another mark or letters in each window.
    #[test]
    fn picks_what_the_app_picks() {
        assert_eq!(glyph_count(), 24);
        let repo = |id: &str, name: &str, at: u64| json!({ "id": id, "displayName": name, "badgeColor": "#737373", "addedAt": at });
        let found = json!({ "repos": [repo("b", "ceruden", 2), repo("a", "speed-practice-project", 1), repo("c", "ceramics", 3)] });
        let shown: Vec<_> = Project::read(&found)
            .into_iter()
            .map(|project| match project.front {
                Front::Letters(letters) => (letters, project.color),
                _ => panic!("no letters"),
            })
            .collect();
        let want =
            [("SP", "#8b5cf6"), ("CE", "#ec4899"), ("CR", "#ef4444")].map(|(a, b)| (a.to_string(), b.to_string()));
        assert_eq!(shown, want);
        assert_eq!((steady("local|repo::/work/login", 24), steady("local|repo::/work/checkout", 24)), (22, 2));

        let bots = Bot::read(&json!({
            "bots": [
                { "id": "b1", "name": "Ops", "agent": "claude", "folderWorkspaceId": "f1", "chatSessionId": "s1" },
                { "id": "b2", "name": "Direct", "agent": "codex", "folderWorkspaceId": "f2", "chatSessionId": "s2", "useHelpers": false, "trackItems": false, "paused": true }
            ]
        }));
        assert_eq!((bots[0].use_helpers, bots[0].track_items, bots[0].paused), (true, true, false));
        assert_eq!((bots[1].use_helpers, bots[1].track_items, bots[1].paused), (false, false, true));
    }
}

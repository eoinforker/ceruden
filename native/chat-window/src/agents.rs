//! The coding agents a chat can run: their names and logos, in the order they are offered.

use crate::art;
use crate::look::Look;
use rune::{El, Icon, icon};

pub enum Logo {
    /// Drawn in the colour of the words beside it.
    Ink(Icon),
    Own(Icon),
    Picture(&'static [u8]),
}

struct Agent {
    id: &'static str,
    name: &'static str,
    logo: Logo,
}

macro_rules! drawn {
    ($kind:ident $file:literal) => {
        Logo::$kind(Icon::svg($file, include_str!(concat!("../art/", $file, ".svg"))))
    };
}
macro_rules! picture {
    ($file:literal) => {
        Logo::Picture(include_bytes!(concat!("../../../src/shared/agent-icons/", $file, ".png")))
    };
}
macro_rules! agents { ($($id:literal $name:literal $logo:expr;)*) => { [$(Agent { id: $id, name: $name, logo: $logo }),*] } }

static AGENTS: [Agent; 25] = agents! {
    "claude" "Claude" drawn!(Own "claude");
    "codex" "Codex" drawn!(Ink "codex");
    "grok" "Grok" drawn!(Ink "grok");
    "opencode" "OpenCode" drawn!(Ink "opencode");
    "opencode2" "OpenCode 2" drawn!(Ink "opencode");
    "omp" "OMP" drawn!(Own "omp");
    "copilot" "GitHub Copilot" drawn!(Ink "copilot");
    "cursor" "Cursor" picture!("cursor");
    "kimi" "Kimi" picture!("kimi");
    "kiro" "Kiro" picture!("kiro");
    "pi" "Pi" drawn!(Ink "pi");
    "antigravity" "Antigravity" picture!("antigravity");
    "hermes" "Hermes" picture!("hermes");
    "goose" "Goose" picture!("goose");
    "aug" "Auggie" picture!("aug");
    "kilo" "Kilocode" drawn!(Own "kilo");
    "mimo-code" "MiMo Code" picture!("mimo-code");
    "gemini" "Gemini" picture!("gemini");
    "droid" "Droid" drawn!(Own "droid");
    "qwen-code" "Qwen Code" picture!("qwen-code");
    "cline" "Cline" picture!("cline");
    "devin" "Devin" picture!("devin");
    "codebuddy" "CodeBuddy" picture!("codebuddy");
    "dsh" "DeepSeek Harness" picture!("dsh");
    "qoder-cn" "Qoder CLI China" picture!("qoder-cn");
};

pub fn all() -> impl Iterator<Item = &'static str> {
    AGENTS.iter().map(|agent| agent.id)
}

fn find(id: &str) -> Option<&'static Agent> {
    let id = if id == "claude-agent-teams" { "claude" } else { id };
    AGENTS.iter().find(|agent| agent.id == id)
}

pub fn known(id: &str) -> bool {
    find(id).is_some()
}

pub fn name(id: &str) -> String {
    find(id).map_or_else(|| crate::composer::capital(id), |agent| agent.name.into())
}

/// The engine's stand-in until a chat has a title of its own, such as "Claude Chat".
pub fn untitled(title: &str) -> bool {
    title.is_empty()
        || title.strip_suffix(" Chat").is_some_and(|agent| {
            AGENTS.iter().any(|known| known.id.eq_ignore_ascii_case(agent) || known.name.eq_ignore_ascii_case(agent))
        })
}

pub fn logo(id: &str, size: f32, l: &Look) -> El {
    match find(id).map(|agent| (agent.id, &agent.logo)) {
        Some((_, Logo::Ink(drawing))) => icon(drawing, size).color(l.text),
        Some((_, Logo::Own(drawing))) => icon(drawing, size),
        Some((id, Logo::Picture(bytes))) => art::small(id, bytes, size).unwrap_or_else(|| art::letter(id, size, l)),
        None => art::letter(id, size, l),
    }
}

=== index | Overview
Ceruden runs your coding agents side by side. Each one gets its own copy of the project, and you see all of them in one window.

You bring the agents you already pay for: Claude Code, Codex, Cursor, Gemini and many more. Ceruden starts them, shows you which ones are working and which are waiting for you, and gives you one place to read what they changed.

![A finished chat next to the changes it made](app-agents)

## Start here

@cards
- [Why Ceruden](why-ceruden) Vendor-neutral speed, progressive UX for whole teams, and role-based sharing.
- [FAQ](faq) Common questions on pricing, privacy, team sharing and cloud computers.
- [Install Ceruden](install) Get it on your computer and open it for the first time.
- [Run your first agents](first-session) Three agents, one bug, one pull request.
- [Bring your agents](agents) Which ones work, and how to sign them in.
- [Make a bot](bots) An agent with a job, a memory and a schedule.
@end

## What you can do with it

- **Run many agents at once.** Every task gets its own [workspace](workspaces), so agents never edit the same files.
- **Read every change.** See the [diff](review), leave comments on lines, and send them all back in one go.
- **Point at your app.** Open it in the built-in [browser](browser), click what looks wrong and say what should change.
- **Hand off routine work.** [Bots](bots) do jobs when you ask or on a schedule.
- **Work from anywhere.** Run agents on [another computer](remote), or check on them from your [phone](phone).

## How it fits together

| Word | What it means |
| --- | --- |
| Project | A git repository or a plain folder you added to Ceruden. |
| Workspace | One task's own copy of the project, with its own branch, files and tabs. |
| Agent | A coding tool such as Claude Code or Codex, running in a workspace. |
| Bot | An agent with a name, a job and a memory that stays around between tasks. |
| Host | The computer the work runs on: this one, or another you connected. |

=== why-ceruden | Why Ceruden
One fast, vendor-neutral workspace where technical and non-technical teammates work with any coding agent — on your machine or in the cloud.

Most AI coding tools force a choice: stay locked inside one model vendor's app, live in a heavy desktop wrapper that slows down after a few chats, or hand non-technical teammates a terminal full of git jargon. Ceruden is built so you don't have to pick.

## What makes it different

- **Any agent, your own plans, zero token markup.** Run Claude Code, Codex, Grok, Gemini CLI, OpenCode, Pi, Cursor CLI and more than thirty other [supported agents](agents) side by side. You keep your existing logins and API keys, with no middleman markup and no vendor lock-in. In short chats, Ceruden [uses no more of your plan](usage#uses-no-more-of-your-plan) than running the agent alone.
- **Native Rust speed.** A pure-Node engine runs behind Ceruden's [native fast window](fast-window): about 160 MB idle RAM, roughly 0.2% idle CPU, and instant scrolling through 2,000-message chats.
- **Zero telemetry by default.** Your repos, chats, terminals and bot memory stay on your machine or your chosen server. Crash diagnostics are scrubbed locally and strictly opt-in under **Settings → Privacy**. See [Privacy and data](privacy).
- **Turnkey, account-free mobile relay.** Scan one code to reach your agents from your [phone](phone) over Wi-Fi, Tailscale, or an end-to-end encrypted relay (`relay.ceruden.com`) that requires no account and cannot read your code or prompts.
- **Optional cloud computers.** Start locally for free, add a machine over [SSH](ssh) or [self-hosted server](server), or bring your own **InstaBox** ($0 free tier), **Boat**, **exe.dev** or **Cloudflare Sandbox** account so work carries on when your laptop is shut. See [Cloud computers](cloud-computers).

## Simple on top, zero ceiling underneath {#two-layer-design}

Team tools usually fail in one of two ways: either they are stripped down so engineers hit a wall on day two, or they expose git branches, ports and terminals up front so PMs, designers and founders bounce off them.

Ceruden splits the surface into two layers on top of the same engine.

### Layer 1: Fast window and browser link

Open Ceruden and you land in the [fast window](fast-window) — no git setup required before you type.

- **Instant composer:** start a thread before picking a repository, then move it into a project whenever you're ready.
- **Threads sorted by what needs you:** **Needs you** sits at the top, active runs stay visible, and finished work folds into **Done**.
- **Plain-English model and effort picker:** see the model and effort level right under the box instead of cryptic flags.
- **Live previews and 1-click approvals:** review what an agent built, approve or deny risky steps in one click, and never touch a git command unless you want to.

### Layer 2: Full Studio workbench (one click away)

When you need deeper control, one click opens the full workbench while your agents keep running uninterrupted:

- **Isolated [git worktrees](workspaces)** so parallel agents never overwrite each other's files.
- **Real PTY [terminals](terminal)** alongside structured chat views for the same agent.
- **Built-in [browser](browser) and iPhone/Android emulators** with click-to-annotate, visual Studio edits saved back to React/Tailwind code, and responsive viewport comparison.
- **Inline [diff review](review)** with line comments, turn-level undo (files included), and pull requests.
- **Autonomous [bots](bots)** with persistent memory, [schedules](schedules), goals, webhooks and connectors.
- **Shared [MCP servers](mcp)**, [GitHub, GitLab, Linear and Jira](issues), and [cloud VMs](cloud-computers).

## Role-based team sharing {#role-based-team-sharing}

You don't need separate tools for product, design and engineering. Share a bot or workspace with a scoped invite link and pick the surface each teammate gets:

| Role | What they see and do | Best for |
| --- | --- | --- |
| **Viewer** | Strictly read-only access to chats, diffs, live previews and terminals — prompts, approvals, file edits and binary PTY input/resize are blocked on the host. | Stakeholders, leadership and observers |
| **Chats** | Clean chat, live preview and 1-click approval surface confined to the shared bot's home folder, without raw terminals or git worktrees. | PMs, designers and founders |
| **Collaborator** | Shared workspaces, git worktrees, diffs and live terminals on the host for trusted teammates. | Trusted engineers building alongside you |

Role rules are enforced on the host, not just hidden in the interface:

- **Enforced role boundaries:** `Viewer` is strictly read-only (with binary PTY input and resize dropped), `Chats` is confined to the shared bot's home folder, and `Collaborator` is for trusted teammates working on the host with shared workspaces and terminals.
- **Real approval gates:** actions that need confirmation stop until an authorized teammate approves them.
- **Host-window focus isolation:** shared teammates cannot steer your desktop window or steal your local window focus.
- **Instant revocation:** revoking an invite or member cuts off access immediately.

See [Keep bots safe](bot-safety) for practical permission defaults when sharing bots with a team, or read the [FAQ](faq) for common questions.

=== faq | FAQ
Straight, factual answers on how Ceruden works, pricing, privacy, team sharing and cloud computers.

## Common questions {#faq}

### Does Ceruden mark up AI tokens or require an account?

No. You bring your existing Claude, ChatGPT/Codex, Grok, Gemini, Cursor or API key plans and pay those providers directly. Local use, self-hosted servers, bring-your-own cloud VMs and the encrypted mobile relay require no Ceruden account.

### How does Ceruden stay fast and lightweight?

Ceruden pairs a native Rust [fast window](fast-window) with a pure-Node headless engine (~160 MB idle RAM, ~0.2% idle CPU, instant 2,000-message chats). The full Studio workbench — with isolated git worktrees, PTY terminals, embedded browser and emulators — opens on demand one click away.

### Can non-technical teammates use Ceruden alongside engineers?

Yes. That is what the [two-layer interface](why-ceruden#two-layer-design) and [role-based team sharing](why-ceruden#role-based-team-sharing) are built for. PMs, designers and founders get an instant composer, **Needs you** threads, live previews and 1-click approvals (`Viewer` or `Chats` role), while engineers open the full workbench (`Collaborator`) with isolated git worktrees, PTY terminals, diffs and MCP servers.

### Does Ceruden send telemetry or crash reports automatically?

No. Ceruden sends zero usage telemetry by default. Crash diagnostics are strictly opt-in under **Settings → Privacy** and scrub local paths, keys and personal details on your device before anything is copied or uploaded. See [Privacy and data](privacy).

### Can I start on my laptop and add cloud computers later?

Yes. Everything in the desktop app is free and MIT licensed on your own hardware. Whenever you want agents to run overnight with your laptop shut, you can add an SSH host, run `ceru serve`, or connect your own InstaBox ($0 free tier), Boat, exe.dev or Cloudflare Sandbox account — or join the [Ceruden Cloud founding list](/pricing).

### What happens if I stop using Ceruden?

Nothing is locked in. Every workspace is a standard git worktree on an ordinary branch, bot memories are plain markdown files on disk, and your agents keep their own native session histories. Ceruden itself is MIT licensed.

=== install | Install
@released
Ceruden runs on macOS, Windows and Linux. Start free — no account or API key needed to try. Install in one line below, or grab a direct package from the [download page](/download).

@tabs
-- macOS / Linux
```bash
curl -fsSL https://ceruden.com/install.sh | bash
```
-- Windows
```bash
irm https://ceruden.com/install.ps1 | iex
```
-- Homebrew
```bash
brew tap eoinforker/ceruden https://github.com/eoinforker/ceruden && brew install --cask ceruden
```
@end

> There is no App Store or Google Play listing yet. The official Homebrew Cask formula lives at [Casks/ceruden.rb](https://github.com/eoinforker/ceruden/blob/main/Casks/ceruden.rb).
@source
Ceruden is open source and runs on macOS, Windows and Linux. There are no ready-made installers yet, so today you build it from source. It takes a few commands.

> There is no App Store or Google Play listing yet. If you see one, it isn't ours.
@done

@released
## Install an agent

You can open Ceruden and try it right away without an account or API key. When you're ready to run your own coding agents, bring Claude Code, Codex, Grok, Gemini or 30+ more harnesses. See [Supported agents](agents).

## Build it yourself
@source
## Before you start
@done

You need **git**, **Node 24** and **pnpm 12**. Your system also needs a compiler for a few native parts.

@tabs
-- macOS
macOS 13.4 or later, with the Xcode command line tools:
```bash
xcode-select --install
```
-- Windows
Install [Python 3](https://www.python.org/downloads/) and the [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the **Desktop development with C++** workload.
-- Linux
On Ubuntu or Debian:
```bash
sudo apt install build-essential python3 libgtk-3-0 libnss3 libgbm1 libasound2t64
```
@end

If you don't have pnpm, Node can fetch it for you:

```bash
corepack enable
```

## Get the code and run it

```bash
git clone https://github.com/eoinforker/ceruden.git
```

```bash
cd ceruden
```

```bash
pnpm install
```

```bash
pnpm dev
```

The first start takes a few minutes while everything builds. After that it's quick.

@released
@source
## Install an agent

Ceruden runs agents, it doesn't include one. If you have Claude Code or Codex on this computer and you're signed in, you're ready. If not, install one now. See [Supported agents](agents).

@done
## Update a copy you built

Pull the latest code, install, and start it again:

```bash
git pull && pnpm install && pnpm dev
```

Your projects, workspaces and settings stay where they are.

=== first-session | Your first agents
Go from an empty window to three agents working on the same bug, then keep the best answer.

## 1. Add your project

Select **Add project** and pick a folder with a git repository in it. Ceruden notices your main branch and uses it as the starting point for new work.

## 2. Create a workspace

Press the **+** next to your project and give the task a name, such as `login-timeout`. Pick an agent, then select **Create**.

Ceruden makes a separate copy of your project on its own branch. Your own checkout stays as you left it.

## 3. Tell the agent what to do

Write it as you would to a colleague. Say what's wrong, how to see it, and what done looks like.

```text
Login hangs on slow networks. Give up after 8 seconds, retry twice,
and don't retry when the code is wrong. Add a test.
```

## 4. Start two more

Create two more workspaces with the same prompt and different agents. All three now run at once, each on its own branch.

The sidebar shows how each one is doing. A turning ring means it's working. A bell means it's done and you haven't looked yet. An agent that's stuck on a question says so.

![The sidebar shows which agents are working and which are done](app-agents)

## 5. Read the changes

Open **Source Control** in the right sidebar and select a file to see its diff. Hover a line and press **+** to leave a comment. When you've finished, select **Send to agent** and all your comments go back at once.

![A diff in Ceruden](app-diff)

## 6. Keep the best one

Commit, push and open the pull request from the same panel. Delete the other two workspaces. Their branches go with them.

## Next

- [Workspaces](workspaces): share dependencies and secrets between copies.
- [Chat and terminal](chat): two ways to use the same agent.
- [Keyboard shortcuts](shortcuts): the ten worth learning first.

=== workspaces | Workspaces
A workspace is one task's own copy of your project. It has its own branch, files, terminals and browser tabs, so agents can't get in each other's way.

Under the hood it's a [git worktree](https://git-scm.com/docs/git-worktree): a second checkout that shares history with the first. You can open one in any other tool.

## Create one

Press {Mod+N}, choose the project, name the task and pick an agent. You can also start from a GitHub, GitLab, Linear or Jira issue, and the name and link are filled in for you.

**Branch from** decides where the work starts. It's your main branch unless you pick another branch, a remote branch or a commit.

Creating runs in the background. Keep working while it checks out.

## Carry over files git ignores

A new copy has no `node_modules` and no `.env`. There are two ways to bring them along.

**Copy** small files, such as secrets, by listing them in `.worktreeinclude` at the root of your repository:

```text
.env
.env.local
```

**Share** big folders by listing them in `ceruden.yaml`:

```yaml
worktree:
  sharedDirectories:
    - node_modules
    - .cache
```

Both only work for paths that git ignores. See [ceruden.yaml](ceruden-yaml) for the rest.

## Run something in every new workspace

```yaml
scripts:
  setup: |
    pnpm install
```

The setup script runs in its own tab as soon as the workspace is ready.

## Clean up

Delete a workspace from its menu in the sidebar. That removes the folder and its branch. If there are changes you haven't committed, Ceruden asks first.

## Folders that aren't git

You can add a plain folder too. Agents work directly in it, so there are no separate copies and no diffs against a branch.

=== agents | Supported agents
If it runs in a terminal, it runs in Ceruden. The agents below are already set up: pick one and it starts.

Ceruden doesn't sell you a model. Each agent uses the account or key you already have with it, and its usage counts against your own plan.

@agents

## Add your own

Any other command works too: open a terminal tab and run it. If an agent on the list isn't found, open its row in **Settings → Agents** and put the full path in **Command**.

## Decide what agents may do alone

New agents use their own permission settings, so most of them ask before they run a command or edit a file. You can let them work without asking, but a workspace is only a separate copy. **It isn't a sandbox.** An agent can still reach other files and the network.

To change it, open **Settings → Agents → Agent Permissions**:

| Mode | What happens |
| --- | --- |
| Manual | The agent asks before it runs commands or edits. |
| Auto | The agent approves routine steps and asks about the rest, if it supports that. |
| Yolo | The agent never asks. |

Use **Manual** when you don't fully trust the task or the code it will read.

## Instructions and hooks

Your `CLAUDE.md`, `AGENTS.md` and agent hooks work as they do outside Ceruden. They belong to the agent and Ceruden leaves them alone.

=== chat | Chat and terminal
Most agents can run two ways: as a chat, or in their own terminal. The agent is the same. Choose the one you like to read.

![The Threads list beside an open terminal](app-terminal)

## Chat

A chat gives you a clean conversation with collapsible steps, file links, images and a proper box to write in. It works with Claude, Codex, Grok, OpenCode, Gemini, Cursor, Copilot, Pi, Goose and others.

- Type `/` for the agent's commands.
- Type `@` to mention a file, another project or a connected integration, or to bring a [bot](bots) into the conversation.
- Change the model, effort level or permission mode under the message box. The button shows the full model and effort, such as **Opus 5.6 Medium**.

## Terminal

The terminal shows the agent exactly as its makers built it. Use it for agents without chat, or when you want a feature the chat doesn't have yet.

## Start another thread

You don't need a project first. Open a new chat and start typing; a small chooser under the message box moves the thread and its draft into a project whenever you're ready.

Select **+** beside a project or a chat to start a new thread there. It opens at once, and what you were doing stays put. In **Threads**, what needs your answer comes first, followed by failed and running threads, and finished threads fold into one **Done** row.

When a thread grows into something bigger, open its menu and choose **Continue in its own workspace** or **Turn into a bot**. What was said so far comes along.

## Put pictures where you mean them

Drop, paste or pick pictures and files, and they land in your message right where the cursor is. Drag one to move it. The agent gets your words and pictures in that order.

## Carry on with another agent

Change the agent or the model under the message box at any time. The new one starts from everything that was said.

To have this happen by itself, open **Settings → Chat & voice → Carry on with another agent at a usage limit** and pick who takes over. It's off until you turn it on, and it uses that agent's own plan.

## Choose a default

Open **Settings → Agents**. Each installed agent has a **Chat | CLI** switch. Existing sessions keep the form they started in.

## Arrange what you see

- Drag a tab to the edge of a pane to split it.
- Right-click a tab and choose **Move to New Window** to give it its own window.
- Press {Mod+Shift+Enter} to fill the window with one pane, and again to go back.

- Hide **Threads**, **Projects** or **Bots** from the list if you don't use them.

## Make it yours

![A new chat with the faces drawn as marks](app-faces)

Open **Settings → Appearance**.

- **Faces** draws your bots as animals, marks in the style of our logo, or simple shapes. Each one keeps who it is when you switch. Projects are folders with their initials on the front, and each workspace has its own mark in its project's color. To change a folder's letters, icon or color, open the project's menu and pick **Change Project Icon**.
- **App icon** comes in Sky, Deep and Night. Choose **Custom** to use your own picture.
- **Theme** follows your computer, or stays light or dark.
- **Background** puts a picture or video of yours behind chats and terminals. You choose how much shows through.

## Dictate

Press {Mod+E} and talk. The words land where your cursor is. You choose which speech model to use in Settings.

=== sessions | Sessions and restore
Close Ceruden and your agents keep working. Open it again and everything is where you left it.

## Stay awake while agents work

By default, Ceruden keeps your laptop awake while any agent is actively running, then lets it sleep normally as soon as your agents are idle. You can change this under **Settings → General → Keep computer awake**.

## What comes back

- Your workspaces, tabs and splits.
- What each terminal printed, including while Ceruden was closed.
- Agents that were running. A small background process keeps them alive when the window closes.

## Surviving a computer restart

Turn on **Launch at login** (or install the headless service with `ceru serve --install-service` on macOS, Linux or Windows) and Ceruden saves an atomic restart manifest before shutdown. When your machine comes back up, Ceruden launches automatically, resumes the agents that were active, and sends a summary notification to your paired phone.

Without auto-start enabled, your layout and last terminal output still come back when you open Ceruden, and most agents can pick up the conversation again.

## Find an old conversation

Open **Agent Session History** to search past sessions across agents. Resume one in a new tab, or read it without starting anything.

## Unfinished work

In **Threads**, **Unfinished work** lists the chats that stopped partway, hit a limit or are waiting for your answer, and the workspaces with files not committed or commits not pushed. Open one to carry on, or dismiss it.

## Let idle agents sleep

Dozens of finished agents use a lot of memory. Turn on **Settings → Experimental → Put idle agents to sleep** and Ceruden stops agents that finished and have been idle for 30 minutes. They resume when you open their tab. It's off until you turn it on.

=== memory | Project memory
Tell one agent something about a project and every agent on it knows.

Open **Project memory** from the icons at the top of the right sidebar.

- **Good to know** holds notes, such as how to run the tests.
- **Decided** holds choices with a topic, such as "API errors", and agents keep to them.
- **Being edited now** shows which files agents are working on, so two of them don't change the same one.

Agents add to it as they work. You can change or remove anything, and it's shared with your paired computers that have the project.

=== queue | Heavy commands
Three agents running a build at the same moment can slow a computer to a crawl. Ceruden can make them take turns.

Turn on **Settings → Chat & voice → Take turns with heavy commands**. New chats then run builds and test suites through one queue. See what's running and what's waiting under **Resources** in the status bar, stop one, or take one out of the queue.

It's off until you turn it on, and it works for agents on this computer.

=== mcp | MCP servers
MCP servers give agents extra tools, such as your issue tracker, a database or current documentation. Add one once and every agent gets it.

## Add a server

Open **Settings → MCP servers → Add a server** and pick one from the list, or choose **Custom server** and paste any of these:

- a web address, such as `https://mcp.example.com/mcp`
- a command, such as `npx -y @modelcontextprotocol/server-postgres`
- an `mcpServers` block copied from another tool
- a `claude mcp add` or `codex mcp add` line

If the server needs you to sign in, your browser opens. You sign in once for all your agents.

## Choose who gets it

Open a server to switch it off for some agents or some projects. New chats get your changes on their next turn. Agents already running in a terminal get them after a restart.

## Move servers you already have

**In your agents** lists servers you set up inside Claude Code, Codex and others. **Move to Ceruden** puts them in one list and keeps a backup of each file it changes.

## Good to know

- Each computer has its own list. When you launch a [cloud computer](cloud-computers), Ceruden automatically hands off your local MCP servers and custom skills (`~/.claude/skills`, `~/.agents/skills`) to the cloud workspace.
- Keys you enter are stored by Ceruden and are not written into an agent's settings file.
- Bots don't get your servers unless you turn on **Your MCP servers** in the bot's **Tools**.

=== usage | Usage and accounts
See how much of each plan you've used before an agent stops halfway through.

## In the status bar

The bottom bar shows your usage for each agent and when it resets. A warning appears when you pass 80% of a limit. Select it for the details.

It works for Claude Code, Codex, Gemini, Cursor, Copilot, Grok, OpenCode, Kimi and several more.

It also says when a plan will run out at the pace you're going, so you can slow down or switch before it does.

## Uses no more of your plan

In short chats, Ceruden uses no more of your plan than running the agent on its own. We sent the same three messages in the same small project, with and without Ceruden, and measured everything sent to the model:

| Agent | On its own | In Ceruden |
| --- | --- | --- |
| Claude Code | 437 KB | 174 KB |
| Codex | 144 KB | 116 KB |

Claude Code sends less because Ceruden leaves off a few extras, such as its suggested next message. Codex sends one extra request at the start of a chat on its own. After that, the two are about the same.

These are amounts sent, not a share of your plan. Much of each message repeats the one before, and providers count repeats for less, so your plan won't stretch by the same amount. We haven't measured long chats or bots yet. If you change agents partway through a chat, the new one has to read the conversation so far.

Measured in December 2026 with Claude Code 2.1.358, Codex 0.180.0 and the newest build of Ceruden, using a stand-in for the model.

## More than one account

Have two Claude or Codex plans? Add both under **Settings → Accounts** and switch between them when one runs out.

On a server without a screen, use the command line:

```bash
ceru account add --agent claude
```

## Where the numbers come from

Ceruden asks each provider directly, using the sign-in that agent already has on your computer. You can turn off Claude's checks under **Settings → Accounts → Claude**.

=== commands | Command line
Everything in Ceruden can be driven from a terminal. Your agents use the same commands.

## Set it up

Turn it on in **Settings → General → Ceruden CLI**. Then check that it can reach the app:

```bash
ceru status
```

> If you run Ceruden from source with `pnpm dev`, the command is `ceruden-dev`. Everything after that is the same.

Add `--json` to any command to get output a script can read, and `--help` to see its options.

## The ones you'll use most

```bash
ceru worktree create --name login-timeout --agent claude
```

```bash
ceru worktree ps
```

```bash
ceru terminal read
```

```bash
ceru file open src/app.ts
```

## All commands

@commands

=== ceruden-yaml | ceruden.yaml
Put a `ceruden.yaml` at the root of your repository to give every new workspace the same start. It's optional.

```yaml
scripts:
  setup: |
    pnpm install
  archive: |
    docker compose down
setupAgentStartupPolicy: wait-for-setup
defaultTabs:
  - title: Agent
  - title: Dev server
    command: pnpm dev
worktree:
  sharedDirectories:
    - .cache
```

## Keys

| Key | What it does |
| --- | --- |
| `scripts.setup` | Runs in each new workspace. |
| `scripts.archive` | Runs before a workspace is removed. |
| `setupAgentStartupPolicy` | `wait-for-setup` holds the agent until setup is done. `start-immediately` is the default. |
| `defaultTabs` | Tabs to open, each with an optional `title`, `command` and `color`. |
| `worktree.sharedDirectories` | Ignored folders to share with your main copy instead of making them again. |
| `issueCommand` | A command template used when you start from an issue. |
| `secrets` | Names of the [secrets](secrets) this project needs. Never the values. |

## Inside a script

| Variable | Value |
| --- | --- |
| `CERUDEN_ROOT_PATH` | Your main copy of the project |
| `CERUDEN_WORKTREE_PATH` | The new workspace |
| `CERUDEN_WORKSPACE_NAME` | The workspace's folder name |

## Good to know

- Setup and tabs are read from the new workspace's branch. Shared folders and the archive script are read from your main copy.
- A mistake in the YAML, such as the same key twice, makes Ceruden skip the whole file.
- Your own scripts in **Settings → Repository** can replace these or run after them.

=== secrets | Secrets and environment
Give agents and terminals the variables they need, without committing them or leaving them in a file.

Open **Project Settings → Secrets & environment**.

## Plain variables

Add things like `APP_ENV=development`, or paste a whole `.env` block. They're set in every terminal and agent for that project.

## Secrets

A secret has a name everyone shares and a value that belongs to one computer. The value can come from:

| Source | Where it lives |
| --- | --- |
| This device | Encrypted on your computer |
| 1Password | Read with the `op` command when needed |
| AWS Secrets Manager | Read with the `aws` command when needed |

Select **Check** to see whether each one can be read right now.

You can list the names your project needs in [ceruden.yaml](ceruden-yaml), so a new teammate sees what's missing.

## What agents can see

An agent running in the project can read these values, the same as any program you start there. Use test keys where you can.

=== shortcuts | Keyboard shortcuts
The ones worth learning first. You can change all of them in **Settings → Shortcuts**.

@keys

=== plugins | Plugins
Plugins add themes, panels, icons and language support. We make a small set ourselves and keep it short on purpose.

See them all in the [plugin directory](/plugins/).

## Already in the app

Dracula, Moth, Ember Icons, Material Icons and Catppuccin Icons come with Ceruden. Choose them in **Settings → Appearance**.

## Install one

1. Open **Settings → Plugins**.
2. Find the one you want and select **Install**. Plugins that can do more say **Review & install**, and show what they can access first.

For anyone else's plugin, choose **Add plugin**, then **From a Git URL**, and paste the link.

Themes then appear in **Settings → Appearance**. Panels appear in the right sidebar.

## Check before you trust

Themes, icons and grammars are only data. Panels run in a sandbox. A plugin marked as a **worker** runs code on your computer with your access, so install those only from people you trust. Ceruden asks you first and shows what it wants.

## Make your own

```bash
ceru plugin create ./my-theme --template theme --name "My theme"
```

```bash
ceru plugin validate ./my-theme
```

Load it while you work with **⋯ → Development folders** in the Plugins page. Changes show up right away. Our own plugins are in the [repository](https://github.com/eoinforker/ceruden/tree/main/resources/plugins/directory) and make good starting points.

=== terminal | Terminal
A full terminal, with a few additions for working next to agents.

- {Mod+T} opens one in the current workspace. Drag its tab to an edge to split.
- {Mod+F} searches what it printed.
- Select a file path or link to open it in Ceruden.
- Drop an image or file onto it to paste the path.
- Right-click and choose **Copy Context** to copy recent output for another agent.

## Quick Commands

Save commands you run often and start them with one click. They work from your phone too.

## Slow connections

On a distant server, turn on predictive echo under **Settings → Terminal** so typing feels instant.

## When something gets stuck

If a program crashed and the keyboard acts strangely, right-click and choose **Reset Terminal**.

## Windows administrator mode

Terminals have the same rights as the app. **Settings → Terminal → Administrator mode** shows which rights Ceruden has now. Choose **Restart as administrator** there to change it, which ends the terminals and agents that are running.

Agents you start then have administrator rights as well, so do this only when you need it.

=== switching | Bring existing worktrees
Ceruden uses ordinary git worktrees, so work you started elsewhere can come along.

## Copies you already have

Add your repository to Ceruden. Existing git worktrees are discovered automatically and kept hidden until you choose to show them from the project's menu.

Your agents keep their own history, so past sessions show up under **Agent Session History**.

## Go back any time

Nothing is locked in. Your branches are plain git branches, and each workspace is a normal folder. See the [FAQ](faq) for common questions.

=== privacy | Privacy and data
Ceruden runs on your computer with zero telemetry by default. You don't need an account for local use, self-hosted servers, bring-your-own-cloud providers or the encrypted mobile relay.

## What stays with you

Your projects, chats, terminal output, bot memory and settings are files on your computer, or on the server you chose.

## What goes to others

- **Agents** send your prompts and the code they read to the company that makes them, under your account with it.
- **Services you connect**, such as GitHub, Linear or Google, are contacted directly from your computer.
- **Usage checks** ask each provider how much of your plan is left.
- **Mobile relay** forwards end-to-end encrypted traffic through `relay.ceruden.com` only when your phone and computer aren't on the same network. The relay can't read your code, prompts or terminal output and needs no account.
- **Ceruden Cloud** isn't open yet. If you join its founding list, we keep your email address, the plan you picked and the date you joined.

## Telemetry and crash diagnostics

Ceruden sends **zero usage telemetry by default**, whether you download a release or build it from source.

Crash diagnostics are **strictly opt-in** under **Settings → Privacy**. When enabled (or when you click **Copy diagnostics** to attach to a bug report), Ceruden scrubs local file paths, tokens, keys and personal details on your device before anything is copied or sent.

You can also disable any future optional telemetry via environment variables:

```bash
export DO_NOT_TRACK=1
```

```bash
export CERUDEN_TELEMETRY_DISABLED=1
```

The full policy is on the [privacy page](/privacy). The [terms](/terms) are short too.

## Report a security problem

Please [report it privately on GitHub](https://github.com/eoinforker/ceruden/security/advisories/new), not in a public issue.

=== troubleshooting | Troubleshooting
The problems people hit most, and what fixes them.

## The build fails

- Check your Node version with `node --version`. It should start with `v24`.
- An error that mentions `node-gyp` or a compiler means the tools in [Install](install) are missing.
- After pulling new code, run `pnpm install` again.

## An agent won't start

Run it in an ordinary terminal first. If it fails there, reinstall it or sign in again. If it only fails in Ceruden, put its full path in **Settings → Agents → Command**.

## A workspace can't be created

Run `git fetch origin` in the project. If git says the branch is already in use, another workspace has it. Pick a new name.

## The diff looks out of date

Select refresh on the diff's toolbar. This can happen just after a rebase in another tool.

## GitHub shows an error

```bash
gh auth status
```

If that's not signed in, run `gh auth login`. If it is, you may have hit GitHub's hourly limit, which clears by itself.

## The command isn't found

Register it again in **Settings → General → Ceruden CLI**, then open a new terminal. On macOS, `~/.local/bin` has to be on your `PATH`.

## A server won't connect

- Can you reach it with plain `ssh`? Fix that first.
- Is the computer awake and is Ceruden running on it?
- Are both on the same network or Tailscale, or is the encrypted mobile relay enabled for phone access?

## Ceruden feels heavy

Delete workspaces you've finished with, close browser tabs, and [let idle agents sleep](sessions#let-idle-agents-sleep).

## Still stuck

[Open an issue](https://github.com/eoinforker/ceruden/issues) and say what you did, what you expected and what happened. Take out any keys before you paste a log.

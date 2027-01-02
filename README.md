<h1 align="center">
  <a href="https://github.com/eoinforker/ceruden"><img src="resources/build/icon.png" alt="Ceruden" width="72" valign="middle" /></a> Ceruden
</h1>

<p align="center">
  <a href="https://github.com/eoinforker/ceruden"><img src="https://img.shields.io/github/stars/eoinforker/ceruden?style=flat&amp;label=%E2%98%85&amp;color=17A0DF" alt="GitHub stars" /></a>
  <a href="https://github.com/eoinforker/ceruden/releases"><img src="https://img.shields.io/github/v/release/eoinforker/ceruden?include_prereleases&amp;style=flat&amp;color=17A0DF&amp;label=release" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/license-MIT-17A0DF?style=flat" alt="License: MIT" />
  <img src="https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-0A547C?style=flat" alt="Supported platforms: macOS, Windows and Linux" />
</p>

<h2 align="center">Every coding agent. One fast app.</h2>

<p align="center">
  Run Claude Code, Codex and 45 more side by side, on the plans you already pay for. Pick up on your phone when you leave your desk.
</p>

<p align="center">
  <a href="https://ceruden.com/download"><b>Download</b></a>
  &nbsp;·&nbsp;
  <a href="https://ceruden.com/#demo"><b>Live demo</b></a>
  &nbsp;·&nbsp;
  <a href="https://ceruden.com/docs/why-ceruden"><b>Why Ceruden</b></a>
  &nbsp;·&nbsp;
  <a href="https://ceruden.com/docs/"><b>Docs</b></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/fast-window-dark.webp" />
    <img src="docs/assets/readme/fast-window.webp" alt="Ceruden native fast window with a finished Claude Code chat, inline diff, model and effort picker, and plan usage" width="100%" />
  </picture>
</p>

## Install in one line

```bash
# macOS & Linux
curl -fsSL https://ceruden.com/install.sh | bash
```

```powershell
# Windows (PowerShell)
irm https://ceruden.com/install.ps1 | iex
```

```bash
# macOS (Homebrew)
brew tap eoinforker/ceruden https://github.com/eoinforker/ceruden && brew install --cask ceruden
```

No plan yet? Pick **Start free (no account)** the first time you open it.

## Run agents side by side

Every task gets its own git worktree, so agents never overwrite each other. Give one bug to three agents and keep the best fix. Add SSH machines or a cloud computer and work carries on while your laptop sleeps.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/studio-cloud-dark.webp" />
    <img src="docs/assets/readme/studio-cloud.webp" alt="Parallel worktrees, a diff, a terminal and a cloud computer in Ceruden" width="100%" />
  </picture>
</p>

## Read every line

Comment on any line of a diff, send it back to the agent, then commit or open the pull request. Works with GitHub, GitLab, Linear and Jira. Every turn that edits files has an **Undo** button.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/review-dark.webp" />
    <img src="docs/assets/readme/review.webp" alt="A diff in Ceruden with changed lines highlighted and source control on the right" width="100%" />
  </picture>
</p>

## Point at it

Open your app in the built-in browser, click what looks wrong and say what should change. The agent gets the exact component, file and line.

<p align="center">
  <img src="docs/assets/readme/annotate.webp" alt="A checkout page in the Ceruden browser with a button selected and a note asking for it to be green" width="100%" />
</p>

## Carry on from your phone

Approve a step, read a diff or answer a question at home or away. Messages are encrypted end to end. The iPhone and Android app is [built from source](https://ceruden.com/docs/phone) for now.

<p align="center">
  <img src="docs/assets/readme/phone.webp" alt="Three phone screens: bots and a paired computer, a finished fix with the files it changed, and a bot reporting three new bugs" width="820" />
</p>

## Bots that work while you don't

Give a bot a name, a memory and a schedule. Message it from the app, your phone or Telegram.

<p align="center">
  <img src="docs/assets/readme/bots.webp" alt="A bot called Bug triage reporting three new bugs and asking whether to ship a fix" width="100%" />
</p>

## Share with a link

Send a teammate a link that expires. It opens in their browser and nobody needs an account.

| Role             | What they can do                                  |
| ---------------- | ------------------------------------------------- |
| **Viewer**       | Watch chats, diffs, previews and terminals        |
| **Chats**        | Chat with a shared bot and approve its work       |
| **Collaborator** | Work in your workspaces, with terminals and diffs |

Your computer checks every request, and you can revoke a link at any time.

## Your plan, your code

- **No markup.** Agents talk straight to the providers you already pay.
- **No surprise requests.** Suggested prompts, which cost an extra request each, are off by default.
- **No tracking by default.** Chats, files and keys stay on your computer. See [Privacy](https://ceruden.com/privacy).

## Direct Downloads & Build From Source

| Platform               | Installer                                                                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mac, Apple silicon** | [ceruden-macos-arm64.dmg](https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-macos-arm64.dmg)                                                                                                   |
| **Mac, Intel**         | [ceruden-macos-x64.dmg](https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-macos-x64.dmg)                                                                                                       |
| **Windows**            | [ceruden-windows-setup.exe](https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-windows-setup.exe)                                                                                               |
| **Linux**              | [ceruden-linux.AppImage](https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-linux.AppImage), or `.deb` / `.rpm` from the [releases page](https://github.com/eoinforker/ceruden/releases/latest) |

First preview builds are unsigned while Apple/Microsoft signing is finalized ([how to open](https://ceruden.com/download)).

To run from source you need Node.js 24 and pnpm 12:

```bash
git clone https://github.com/eoinforker/ceruden.git
cd ceruden
pnpm install
pnpm dev
```

## Contributing

See [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md) and [`docs/architecture.md`](docs/architecture.md). Local checks also require Bun (see `config/.bun-version`) and installing the mobile dependencies once before pushing:

```bash
pnpm -C mobile install --frozen-lockfile
pnpm check:changed
```

## License

Ceruden is free and open source under the [MIT License](LICENSE).

Some code comes from third-party open-source projects; see `resources/licenses/` (including the [original notice](resources/licenses/lovecast/LICENSE) and the others beside it).

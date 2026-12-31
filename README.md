<h1 align="center">
  <a href="https://github.com/eoinforker/ceruden"><img src="resources/build/icon.png" alt="Ceruden" width="72" valign="middle" /></a> Ceruden
</h1>

<p align="center">
  <a href="https://github.com/eoinforker/ceruden"><img src="https://img.shields.io/github/stars/eoinforker/ceruden?style=flat&amp;label=%E2%98%85&amp;color=17A0DF" alt="GitHub stars" /></a>
  <a href="https://github.com/eoinforker/ceruden/releases"><img src="https://img.shields.io/github/v/release/eoinforker/ceruden?include_prereleases&amp;style=flat&amp;color=17A0DF&amp;label=release" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/license-MIT-17A0DF?style=flat" alt="License: MIT" />
  <img src="https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-0A547C?style=flat" alt="Supported platforms: macOS, Windows and Linux" />
</p>

<h2 align="center">One fast workspace for every AI agent — solo or with your team.</h2>

<p align="center">
  Run Claude Code, Codex, Grok, Gemini, OpenCode, Pi and 33 more side by side on your own subscriptions — with a native Rust fast window, visual Artifacts, role-based team invite links, phone access and optional cloud computers.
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

No paid plan yet? Pick **Start free (no account)** on first launch to try Ceruden immediately with a free no-account model — or sign in with the Claude, Codex, Grok, Gemini, Cursor or OpenCode logins you already have.

---

## Simple on launch. Zero ceiling when you need power.

Most agent apps force an awkward trade-off: either a wall of git worktrees and terminals that overwhelms non-technical teammates, or a bare chat inbox that slows senior engineers down. Ceruden splits the two cleanly in one app:

- **Native Rust fast window (default):** Opens straight to typing with a pure-Node headless engine behind it — **zero Chromium processes running** (~160 MB idle RAM, ~0.2% idle CPU, ~46 ms to open a 2,000-message chat). Start a chat with or without a project, see **Threads** waiting on you first, pick model + effort, review diffs, and message your bots.
- **Full Studio workbench (1 click away):** Click **Open full Ceruden** (or turn on **Always open the full window** in Settings) for isolated git worktrees, real PTY terminals, built-in browser + mobile emulator, visual Artifacts, Bot Studio, plugins and cloud computers.

## Visual Artifacts, Tasks & Cite chips

Open the right-hand **Tasks | Artifacts** drawer to review work in plain English instead of digging through terminal scrollback:

- **Tasks** groups active threads and bot work by human checkpoint: **Needs You → To Verify → In Progress → Queued → Done**.
- **Artifacts** renders charts, mockups, HTML/SVG previews, markdown and diffs as sandboxed visual cards with search and 1-click copy link.
- **Cite (`⌘.`):** Click **Cite** on any artifact, task or review option to drop a structured chip into the composer — approve three outputs and queue two follow-ups in one sentence.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/artifacts-tasks-dark.webp" />
    <img src="docs/assets/readme/artifacts-tasks.webp" alt="Ceruden right-hand Tasks and Artifacts gallery drawer with a cited artifact chip in the composer" width="100%" />
  </picture>
</p>

## Work together — without a cloud account

Share any bot or workspace with teammates using expiring, revocable invite links routed over direct LAN, Tailscale or the live encrypted `ceruden-relay`. Teammates join straight from a **browser** (zero install) or their Ceruden app with **three fail-closed roles enforced at RPC admission**:

- **Viewer:** strictly read-only — watch chats, diffs, previews and live terminals, with prompts, approvals and binary PTY input/resize blocked on the host.
- **Chats:** isolated chats, previews and 1-click approvals with their own Home tab list, confined to the shared bot's home folder.
- **Collaborator:** for trusted teammates working alongside you on the host — shared workspaces, worker worktrees, diffs, live terminals and approval gates, with host-window focus isolation so they never steer your desktop window.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/team-invites-dark.webp" />
    <img src="docs/assets/readme/team-invites.webp" alt="Ceruden account-free role-based team invite modal with Viewer, Chats, and Collaborator roles and browser join view" width="100%" />
  </picture>
</p>

## Run agents side by side — locally or in the cloud

Every task gets its own git worktree, so agents work on the same repo in parallel without overwriting each other. Hand one bug to three agents and keep the best fix, or split a release across a crew. Add SSH boxes, `ceru serve` machines, or turnkey cloud computers (**Boat**, **exe.dev**, **InstaBox**, **Cloudflare**) in the same sidebar so work keeps running when your laptop sleeps.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/studio-cloud-dark.webp" />
    <img src="docs/assets/readme/studio-cloud.webp" alt="Ceruden Full Studio with parallel worktrees, inline diff review, terminal, and cloud computer indicator" width="100%" />
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/agents-dark.webp" />
    <img src="docs/assets/readme/agents.webp" alt="Ceruden with a finished Claude Code chat next to the changes it made, and every task in the sidebar" width="100%" />
  </picture>
</p>

## Review diffs & point at your real app

Leave comments on any line of a diff and send them back to the agent together, then stage, commit and open a PR for **GitHub**, **GitLab**, **Linear** or **Jira**. Or open your app inside the built-in browser, click the broken element (or record yourself with **Show and tell**), and hand the agent the exact component, file and line.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/review-dark.webp" />
    <img src="docs/assets/readme/review.webp" alt="A diff in Ceruden with changed lines highlighted and source control on the right" width="100%" />
  </picture>
</p>

<p align="center">
  <picture>
    <img src="docs/assets/readme/annotate.webp" alt="A checkout page in the Ceruden browser with a button selected and a note asking for it to be green" width="100%" />
  </picture>
</p>

## Bots, Phone Companion & Design Board

- **Autonomous Bots:** Give a bot a name, memory, rules and schedule — or message it from Telegram or your phone. It can work directly or delegate to workers.
- **Phone & Browser Companion:** Approve steps, inspect diffs, steer agents or open a terminal from anywhere over LAN, Tailscale or end-to-end encrypted `ceruden-relay` ([setup guide](https://ceruden.com/docs/phone)).
- **Design Board:** Type a headline, press space to deal new layouts, lock what works, borrow page colors and hand the winner to an agent to build.
- **Undo a turn:** Every turn that edits files has an **Undo** button that rolls back both the chat and the files cleanly.

<p align="center">
  <picture>
    <img src="docs/assets/readme/bots.webp" alt="A bot called Bug triage reporting three new bugs and asking whether to ship a fix" width="100%" />
  </picture>
</p>

<p align="center">
  <img src="docs/assets/readme/phone.webp" alt="Three phone screens: bots and a paired computer, a finished fix with the files it changed, and a bot reporting three new bugs" width="820" />
</p>

<p align="center">
  <img src="docs/assets/readme/design.webp" alt="Twelve layouts of the same words on the Design board" width="800" />
</p>

<details>
<summary><b>Make it yours — companions, themes &amp; icons</b></summary>

<p align="center">
  <img src="docs/assets/readme-features/ceruden-den-companions.png" alt="The twenty Ceruden companions as animals" width="720" />
</p>

<p align="center">
  <img src="docs/assets/readme/make-it-yours.webp" alt="A new chat in Ceruden with every workspace and bot shown as a mark" width="100%" />
</p>

<p align="center">
  <img src="docs/assets/readme/app-icons.webp" alt="The Sky, Deep and Night app icons" width="320" />
</p>

</details>

---

## Privacy by default

- Your repos, chats, terminals and credentials stay on your computer.
- **Zero usage telemetry on launch:** no analytics or usage stats are sent by default (the app checks GitHub for newer releases and seeds the official plugin catalog, and asks your signed-in agent providers for remaining plan usage; see [Privacy](https://ceruden.com/privacy)). Local crash reports are scrubbed of paths, tokens and prompts into a bounded 20-file local ring buffer, with one-click **Copy diagnostics** and strictly opt-in upload (off by default, respects `DO_NOT_TRACK`).
- Agents talk directly to the AI providers you choose, on the plans you already pay for — zero token markup.

## Direct Downloads & Build From Source

| Platform               | Installer                                                                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mac, Apple silicon** | [ceruden-macos-arm64.dmg](https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-macos-arm64.dmg)                                                                                                   |
| **Mac, Intel**         | [ceruden-macos-x64.dmg](https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-macos-x64.dmg)                                                                                                       |
| **Windows**            | [ceruden-windows-setup.exe](https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-windows-setup.exe)                                                                                               |
| **Linux**              | [ceruden-linux.AppImage](https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-linux.AppImage), or `.deb` / `.rpm` from the [releases page](https://github.com/eoinforker/ceruden/releases/latest) |

First preview builds are unsigned while Apple/Microsoft signing is finalized ([how to open](https://ceruden.com/download)).

To run from source (Node.js 24, pnpm 12; `pnpm dev` launches the full Electron workbench, while packaged releases open the native Rust fast window):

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

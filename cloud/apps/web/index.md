# Ceruden

**One fast workspace for every AI agent, solo or with your team.**

Ceruden is a free, open source, vendor-neutral workspace where technical and non-technical teammates work with any coding agent side by side. Each task gets its own git worktree, so agents never overwrite each other. You compare the results, review the diff and open the pull request from one window.

- Platforms: macOS, Windows and Linux, with a mobile app in beta. Installers: https://ceruden.com/download
- License: MIT
- Source: https://github.com/eoinforker/ceruden
- Website: https://ceruden.com
- Docs: https://ceruden.com/docs/
- Why Ceruden: https://ceruden.com/docs/why-ceruden
- FAQ: https://ceruden.com/docs/faq

## Why Ceruden

- **Any agent, your own plans, zero token markup.** Claude Code, Codex, Cursor CLI, Gemini CLI, OpenCode, GitHub Copilot CLI, Grok, Pi and more than thirty others work out of the box, plus anything else that runs in a terminal. You keep your own logins and API keys with zero vendor lock-in, and in short chats Ceruden uses no more of your plan than running Claude Code or Codex on its own ([the test](https://ceruden.com/docs/usage)).
- **Native Rust speed.** A pure-Node engine behind Ceruden's native Rust fast window idles around 160 MB RAM and ~0.2% CPU, with instant 2,000-message chats.
- **Built for engineers, without shutting out the rest of the team.**
  - **Fast window:** an instant composer (start a chat before picking a project), threads with **Needs you** at the top and finished work folded into **Done**, plain-English model and effort choices, live previews and one-click approvals without touching git.
  - **Artifacts, tasks and full Studio (one click away):** test reports, diffs, previews and latency traces land in one drawer (press `⌘.` to cite any artifact in chat), alongside isolated git worktrees, real PTY terminals, built-in browser and iPhone/Android emulators (click to annotate, edit React/Tailwind and **Save to code**, compare viewports), inline diff review with turn-level undo, autonomous scheduled/webhook Bots with memory, shared MCP servers, GitHub/GitLab/Linear/Jira, and cloud VMs.
  - **Team invites:** share a bot or workspace with scoped invite links (`Viewer`, `Chats`, `Collaborator`). PMs and designers review, chat and approve in a browser while engineers keep full worktrees and terminals, enforced on the host with instant revoke.
- **Any machine, local or cloud.** Run locally (your laptop stays awake while agents work and resumes active agents after a restart), over SSH, on a self-hosted server (`ceru serve --install-service`), or bring your own **InstaBox** ($0 free tier), **Boat**, **exe.dev** or **Cloudflare Sandbox**. Local MCP servers and custom skills hand off to cloud workspaces automatically.
- **Turnkey, account-free mobile relay.** Pair the mobile app in one scan for automatic Wi-Fi, Tailscale and account-free end-to-end encrypted relay (`relay.ceruden.com`) fallback.
- **Command line.** `ceru` creates workspaces, starts agents and schedules automations.

## Privacy

Zero usage telemetry by default. Repos, chats and terminals stay on your computer or chosen server. Crash diagnostics are scrubbed locally and strictly opt-in under **Settings → Privacy**. No account is required for local use, self-hosted servers, bring-your-own-cloud providers or the end-to-end encrypted mobile relay. Agents talk to the AI company that makes them. Services you connect talk to your computer directly. Ceruden Cloud isn't open yet; its founding list keeps an email address, the plan you picked and the date you joined. Full policy: https://ceruden.com/privacy. Terms: https://ceruden.com/terms


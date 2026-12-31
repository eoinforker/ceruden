# Privacy

Last changed on 30 December 2026.

Ceruden is an app that runs on your computer with zero telemetry by default. You don't need an account for local use, self-hosted servers, bring-your-own-cloud providers or the mobile relay, and we don't receive your local code, prompts or what your agents write.

## What stays on your computer

Projects, chats, terminal output, bot memory, settings and saved keys. If you run Ceruden on a server, they stay on that server. Delete them by removing Ceruden's data folder.

## What your agents send

Agents such as Claude Code and Codex send your prompts, and the files they read, to the companies that make them. That happens under your own account and their privacy policy, the same as when you use them without Ceruden.

## Services you connect

When you connect GitHub, GitLab, Linear, Jira, Google, Telegram or another service, Ceruden talks to it straight from your computer. We don't sit in between.

The app also asks GitHub whether a newer version is out.

Ceruden also asks your agents' providers how much of your plan is left, using the sign-in you already have.

## Mobile relay

When your phone and computer aren't on the same Wi-Fi or Tailscale network, Ceruden forwards messages through `relay.ceruden.com`. Messages are encrypted end to end between your paired devices. The relay requires no account and cannot read your code, prompts or terminal output.

## Ceruden Cloud founding list

Ceruden Cloud isn't open yet. If you join its founding list, we keep your email address, the plan you picked and the date you joined, stored with Cloudflare. We use them only to email you about Ceruden Cloud, and we don't share them. You can [delete your address](/founding-leave) at any time.

We'll update this page before Ceruden Cloud opens.

## Telemetry and crash diagnostics

Ceruden sends zero usage statistics by default, whether you download it or build it from source.

Crash diagnostics are strictly opt-in under **Settings → Privacy**. When you turn them on or copy a diagnostic bundle for a bug report, Ceruden scrubs local file paths, tokens, keys and personal details on your device before anything is copied or sent.

You can also disable any future optional telemetry in **Settings → Privacy**, or by setting `DO_NOT_TRACK=1` or `CERUDEN_TELEMETRY_DISABLED=1`.

## This website

ceruden.com sets no cookies and has no analytics or ads. It's hosted by Cloudflare, which handles your IP address to deliver pages and stop abuse.

## Questions

Ask in a [GitHub issue](https://github.com/eoinforker/ceruden/issues). To report a security problem privately, use a [security advisory](https://github.com/eoinforker/ceruden/security/advisories/new).

If this page changes, the date at the top changes too, and every version stays in the project's history.

=== review | Read the changes
Agents write quickly. Reading is the part that keeps your project good, so Ceruden gives it the most room.

![A diff with added and removed lines](app-diff)

## Open a diff

Open **Source Control** in the right sidebar and select a file, or select **View all** to read every change in one scroll. The diff compares against where the branch started. You can switch to any other branch or commit.

- {F7} and {Shift+F7} jump between changes.
- The **⋯** menu has word wrap, whitespace, and folding for unchanged code.
- Images show side by side, with a swipe or on top of each other.

## Comment on lines

1. Hover a line and press **+**, or drag across several lines.
2. Write what should change, then press {Enter}.
3. Carry on through the diff. Nothing is sent yet.
4. Select **Send to agent** when you're done.

The agent gets every comment together with the code it points at. One round of clear feedback works better than ten small ones.

Comments stay on the diff after the agent's next pass, so you can check each one. Select **Resolve** when it's right.

## Undo a turn

When a turn changes files, the chat shows what changed with an **Undo** button beside it. Select it, choose whether the files go back too, and confirm. The chat returns to just before that message, and the message goes back in the box so you can reword it.

It takes back everything after that point: later turns too, and any edits you made yourself since then. Commit first if you want to keep them. The button appears for agents whose sessions can go back.

## See who wrote what

Lines an agent wrote have a small marker beside the line number. Edit one yourself and the marker goes away. This stays on your computer and is never committed.

=== ship | Commit and open a pull request
Stage, commit, push and open the pull request without leaving the workspace.

## Commit

Choose files in **Source Control**, write a message and press {Mod+Enter}. **Generate with AI** drafts the message from your staged changes.

Your repository's own hooks run as usual. If one fails, its output appears right there, and **Fix with AI** hands the problem to an agent.

## Push

**Push** sends the branch to `origin`. Ceruden never force-pushes behind your back. If you rewrote history, **Force Push** shows up as its own button.

## Open the pull request

Select **Create PR**, check the title, description and target branch, then submit. It works with:

- GitHub
- GitLab
- Bitbucket Cloud
- Azure DevOps
- Gitea

## Follow it to the end

The **Checks** panel shows test results, reviews and comments. You can reply in place, open the log of a failed job, or select **Fix broken checks** to send the failures to an agent.

On GitHub you can also turn on auto-merge, and stack one pull request on top of another.

=== issues | GitHub, Linear and Jira
Start work from an issue and the task, branch name and link are filled in for you.

## GitHub and GitLab

Ceruden uses the GitHub CLI and GitLab CLI you already have. Sign in once in a terminal:

```bash
gh auth login
```

Then open **Settings → Integrations** and check that it says connected.

## Linear

1. Create a key in Linear under **Settings → Security & access → Personal API keys**.
2. Paste it into **Settings → Integrations → Linear**.
3. Pick the teams you want to see.

## Jira

1. Open **Tasks**, choose **Jira**, then select **Connect Jira**.
2. Enter your site address and email.
3. Paste an [Atlassian API token](https://id.atlassian.com/manage-profile/security/api-tokens).

Jira Cloud and self-hosted Jira both work.

## Work from an issue

Open **Tasks** to browse issues from every service in one list. Select one to read it, edit it or start a workspace. If the issue has screenshots, the agent gets those too.

=== browser | Browser
Every workspace has its own browser, so you can see your app next to the agent that's changing it.

![The built-in browser with the annotate tools](app-browser)

## Point at what's wrong

1. Open your app in a browser tab with {Mod+Shift+B}.
2. Select **Annotate** in the toolbar.
3. Click the thing that looks wrong and write what should change.
4. Add more notes if you like, then select **Send**.

The agent gets your note with a picture of the element, its HTML and its styles.

On a page from your development server, it also gets the exact file and line, such as `src/Card.tsx:14`, so it doesn't have to search. That works with React, including React 19, Next.js and Svelte. With Vue it gets the component's file. If the same line makes several things on the page, the agent is told how many.

You can also draw on a screenshot from the arrow next to **Annotate**.

To send words instead, highlight any text on the page, right-click and choose **Add to chat**. Pick the agent and it waits in the message box until you send it.

## Fix a broken page

When the page you're building shows a Vite or Next.js error, or crashes and goes blank, a notice says so at the bottom of the browser. Select **Fix this** and pick an agent. It gets the error, the file and the code around it, and starts.

This works on pages at `localhost`. The notice goes away when the page loads again.

## See it on a phone, a tablet and a desktop

1. Open the **⋯** menu in the browser toolbar, then **Viewport Size → Compare sizes**.
2. Ceruden pictures the whole page at each size, one after the other.
3. Select a picture to carry on at that size.

![One page pictured as a phone, a tablet and a desktop](app-sizes)

It uses the page you have open, so you stay signed in. The pictures update when your code changes, and nothing happens in the background once you close it.

## Compare versions of one part

1. Select **Studio** in the browser toolbar, then **Versions**.
2. Click the part of the page you want to change.
3. Say what should be different, if you know, and pick two, three or five.
4. Select **Make versions**.

Your agent writes each one as real code next to the original. When they are in, flip through them with the arrows at the bottom of the page. If your page doesn't refresh by itself, reload it. Reloading keeps your place.

Select **Use this** and the agent keeps that one and deletes the rest.

## Design something new

1. Select **Studio** in the browser toolbar, then **Design**.
2. Type your headline and the smaller words.
3. Press {Space} for a new layout, or select **See twelve**. Lock the parts you want to keep.
4. Select **Build with an agent**, or **Export** for a PNG.

The agent gets a picture of the design, its measurements and any image you added. **Make a project** writes it into your workspace as a small web project instead. **Use the colors of this page** borrows the palette from the site you have open.

Your last design is there when you come back. Select **Save** to keep more than one.

## Save edits straight to code

1. Select **Studio** in the browser toolbar, click an element on your running page, and edit its text or look directly.
2. Select **Save to code**. Ceruden updates the React file that wrote it, shows the lines it changed and lets you undo.

If a component is used in more than one place, it asks before changing them all. When an edit isn't safe to write directly, it tells you why in one sentence and offers to hand it to an agent instead. Text saving works in React projects on this computer, and style saving works in projects using Tailwind.

## Let the agent look

Agents can use the same browser: open pages, click, type and take screenshots. That way they can check their own work before they tell you it's done. Ask one to **record a walkthrough** and it shows you each step it checked, with a pointer, chapters and what passed or failed, right in the chat. The commands are in the [command reference](commands#browser).

For motion, `ceru frames` stops an animation at each step and saves the moments as one picture:

```bash
ceru frames --reload
```

Use `--click` or `--hover` with a CSS selector for motion a person starts. It also lists how long each animation runs and flags the ones that may stutter. It steps CSS and Web Animations, not canvas or motion a script draws itself.

## Stay signed in

Use browser profiles, under **Settings → Browser**, to keep separate sign-ins, for example an admin and an ordinary customer.

=== bots | Bots
A bot is an agent with a name, a job and a memory. Give it the work you'd otherwise have to remember.

![A bot and its home panel](app-bots)

## Make one

1. Press **+** next to **Bots** in the sidebar, then choose **New bot**.
2. Start from scratch, or pick a built-in template, such as **Chief of Staff** for daily workspace tracking, PR triage and morning briefings.
3. Give it a name and a picture, and say in a sentence what it's for.
4. Check which computer and agent it will use, then select **Create**.

It introduces itself and asks for its first job. Give it something real:

```text
Every weekday at 9, look at yesterday's changes in acme-web
and tell me what needs my review.
```

## How it works

- **It remembers.** What a bot learns goes in its memory, so you don't explain things twice.
- **It hands off code.** When something needs changing, it starts an agent in a new workspace and brings the result back to you.
- **It asks.** Questions and approvals wait under **Needs you** on the bot's home page until you answer.
- **It lives in a folder.** Its purpose, memory and skills are plain files on your computer that you can read and edit.
- **You choose how it works.** Two switches in a bot's settings let you decide whether it hands work to helpers and keeps a list of tasks and questions, or handles the work directly in the chat.

## Bring one into a chat

Type `@` and its name in any chat. Put several bots in a group and they can work on something together.

## Next

- [Put a bot on a schedule](schedules)
- [Connect Google, Telegram and more](connectors)
- [Keep bots safe](bot-safety)

=== connectors | Connect a bot
Connectors let people message a bot from another app, and let the bot work in yours.

Open the bot, go to **Connectors** and select **Add a connector**.

## What works today

| Service | What it's for | Where it connects |
| --- | --- | --- |
| Telegram | Message the bot, alone or in a group | From your computer |
| Feishu and Lark | Message the bot, alone or in a group | From your computer |
| iMessage | Message the bot through Messages on a Mac | From that Mac |
| Google | Let it use Gmail, Calendar, Drive, Docs and Sheets | From your computer to Google |

## Not available yet

You'll see Slack, Discord, GitHub, Linear and webhooks in the app. They need a Ceruden service that isn't running yet, so they won't connect. Bots can still work with GitHub and Linear through the [accounts on your computer](issues). They just can't be messaged from there.

## Telegram

1. Choose **Telegram** and scan the code.
2. Create the bot when Telegram asks.
3. Send it a message.

Only you can use it at first. Add other people under **Who can ask**.

## Google

Google asks you to use your own Google Cloud app, and the setup walks you through making one. Your sign-in stays on your computer. Turn on only the services the bot needs.

=== schedules | Schedules
Have a prompt run every morning, every hour or every Friday, without opening anything.

## Ask a bot

Tell it when. "Every weekday at 9" is enough. It sets up the schedule and shows it on its home page, where you can pause it.

## Give a bot a goal

A schedule runs until you stop it. A goal runs until something is true.

On a bot's home page, choose **Give Night watch a goal** (with your bot's name) and say what done looks like, such as "Every check on main passes, three runs in a row". Pick how often it checks and when it gives up. Each time, the bot looks at how things really are, takes the next step and tells you what changed. When it's done, it stops and shows you the proof. If it runs out of checks, it says what is left and you can give it more.

## Set one up yourself

Open **Automations** and choose a prompt, an agent, a project and a time. Or use the command line:

```bash
ceru automations create \
  --name "Weekday triage" \
  --trigger weekdays \
  --time 09:00 \
  --prompt "Triage new issues and list what's blocked" \
  --provider codex \
  --repo my-repo \
  --disabled
```

`--disabled` saves it without starting it, so you can try it by hand first. `--trigger` takes `hourly`, `daily`, `weekdays`, `weekly` or a cron expression.

## When your computer is asleep

By default, Ceruden keeps your laptop awake while an agent is actively running and lets it sleep normally once idle. If your laptop is already closed or off when a schedule is due, it won't run. For work that has to happen every night, run [Ceruden as a server](server) or use a [cloud computer](cloud-computers).

=== bot-safety | Keep bots safe
A bot acts as you, with your files and accounts. Read this before you let other people message one, or let it read mail from strangers.

## The main thing to know

New bots use their agent's own permission settings, so most of them ask before they run commands or edit files. You can switch a bot to **Full access**. Do that only for a bot nobody else talks to.

If other people can message it, or it reads email, issues or messages from outside, open its settings and choose **Ask for approval**. Text from strangers can contain instructions, and an agent may follow them.

## Limits worth setting

- Add only the connectors the bot needs, and only the Google services it uses.
- Keep **Who can ask** short.
- Leave **Your MCP servers** off unless the job needs them.
- For risky work, run it on a separate computer or user account that can't reach anything private.

## Approvals

When a bot asks for approval, whoever asked it for the work can approve. Some agents have no approval modes and always run with full access. If you need approvals, use Claude Code or Codex.

## Scoped team sharing

When you share a bot or workspace with teammates using an invite link, choose the narrowest role they need:

- **Viewer:** strictly read-only access to chats, diffs, live previews and terminals — prompts, approvals, file edits and binary PTY input/resize are blocked on the host.
- **Chats:** clean chat, live preview and approval surface for PMs, designers and founders, confined to the shared bot's home folder without raw terminals or git worktrees.
- **Collaborator:** shared workspaces, diffs and live terminals on the host — grant this role only to trusted teammates working alongside you.

Role rules, real approval gates and host-window focus isolation are enforced on the host so shared teammates cannot steer your desktop window. Revoking a member or invite cuts off access immediately. See [Role-based team sharing](why-ceruden#role-based-team-sharing).

## Where its data lives

On the computer it runs on. Its memory is a folder of plain files. What it reads is sent to the company behind its agent, such as Anthropic or OpenAI, as with any session.

=== remote | Ways to run
Your agents can run on this computer, or on one that's faster or never sleeps.

| | Best for | You need |
| --- | --- | --- |
| **This computer** | Everyday work | Nothing extra |
| **SSH** | A server or a strong machine you already log in to | An SSH login |
| **Ceruden on another computer** | Work that has to carry on when your laptop is closed | Ceruden on both |
| **[Cloud computer](cloud-computers)** | A fresh machine for each workspace, with nothing to set up | Your own cloud key |

## Which one to choose

Start with this computer. If builds are slow or your laptop gets hot, add a machine over [SSH](ssh). If you want your phone and your laptop to see the same agents all day, run [Ceruden as a server](server). If you'd rather not own a machine at all, use [cloud computers](cloud-computers).

You can mix them. Each workspace runs where you put it, and they all show up in the same sidebar.

## What runs where

Files, git and agents live on the machine that does the work. On [cloud computers](cloud-computers), Ceruden automatically copies your repo, optional GitHub login, local MCP servers and custom skills into the workspace for you. The window, the diffs and your clicks stay on your computer.

=== ssh | SSH
Use any machine you can log in to over SSH. You see the files, diffs and terminals as if they were local.

## Add a machine

1. Open **Settings → SSH** and add a host.
2. Fill in the host and user, or pick one from your SSH config.
3. Select **Test**, then **Save**.

The first time you connect, Ceruden installs a small helper on that machine. Your code stays there.

## Use it

Choose the machine under **Run on** when you create a workspace. Agents, git and terminals then run there. Install and sign in to your agents on that machine first.

## If the connection drops

Agents keep running. Ceruden reconnects by itself and shows what you missed. A coloured dot on the workspace tells you the state: green, yellow while it reconnects, red when it's down.

## Keys and codes

- Ceruden uses your existing `known_hosts` and refuses a machine whose key has changed.
- A key's passphrase is asked for once and kept in memory until you quit.
- One-time codes work. You're asked when the server wants one.

=== cloud-computers | Cloud computers
Give a workspace its own machine in the cloud. It keeps working when your laptop is closed, sleeps automatically when idle, and syncs your local MCP servers and skills.

Bring your own account from **InstaBox**, **Boat**, **exe.dev** or **Cloudflare Sandbox**.

**Ceruden Cloud**, where we run the computer for you, isn't open yet. It will use the Claude or ChatGPT plan you already have, and sleep half an hour after your agents finish to save your hours. Cloud will be $15 a month for up to 400 working hours, with 5 computers on at once. Pro will be $39 for up to 1,200 hours and 10 at once, and Team $45 a person for up to 1,000 hours each. Those are on 2 cores and 4 GB. You get half as many on 4 cores and 8 GB, and a quarter as many on 8 cores and 16 GB. [Join the founding list](/pricing) to go first.

## Bring your own cloud provider

Prefer to pay your own provider directly? Ceruden adds nothing on top. Keys are sealed in your OS keyring and never leave your machine. Open **Settings → Remote Ceruden Servers → Cloud computers** and pick one:

| Provider | What you get | Pricing |
| --- | --- | --- |
| **[InstaBox](https://instabox.sh)** | Free tier with 1× 4 vCPU / 8 GB Linux machine, 20 GB disk, sleeps after 30 idle minutes. New accounts add a card, which isn't charged | **$0 free tier**; Pro from $20/mo (~$0.034/hr) |
| **[Boat](https://boat.dev)** | Persistent Linux VMs from 2 to 16 vCPU | From $0.018/hr on Boat plans ($20/mo+) |
| **[exe.dev](https://exe.dev)** | Persistent disks and built-in HTTPS via `exe1.…` API token | Personal from $15/mo, or metered sandboxes |
| **[Cloudflare Sandbox](https://developers.cloudflare.com/sandbox/)** | Edge-placed containers running Ceruden's Sandbox Worker template (`examples/cloudflare-sandbox-worker`) | Cloudflare Workers Paid ($5/mo + usage) |

## Start one and hand off your setup

Create a workspace and choose **Cloud computer** under **Run on**. Ceruden starts the machine, clones your project, and hands off your local setup automatically across all five providers:

- **Your repository** (committed work from GitHub).
- **Your GitHub login** (when **Sign in to GitHub** is turned on, so agents can pull and push).
- **Your local MCP servers and custom skills** (`~/.claude/skills` and `~/.agents/skills`).

The machine comes with Git, Node, Docker, GitHub CLI (`gh`) and the main coding agents ready to go.

## Live previews, sleep and delete

- **Auto-sleep:** Idle cloud computers sleep automatically (and cost nothing while asleep). Opening the workspace or preview wakes them with files intact.
- **Delete:** Deleting the workspace deletes the cloud machine, so push your work first.

=== server | Ceruden as a server
Leave agents running on a computer that's always on, and connect to it from your laptop or phone.

> Keep self-hosted servers on a private network, such as your home network or [Tailscale](https://tailscale.com). For phone access away from home, use Ceruden's end-to-end encrypted relay instead of exposing ports to the open internet.

## With the app on both computers

1. On the computer that will do the work, open **Settings → Remote Ceruden Servers**.
2. Select **Share**, then **Another device**.
3. Pick its Tailscale or home network address and select **Create link**.
4. On your laptop, open the same page, select **Add server** and paste the link.

Treat the link like a password. Anyone who has it can use that computer through Ceruden.

## On a machine without a screen {#install-only-the-server-on-linux}

```bash
ceru serve --bind 100.64.0.10 --pairing-address 100.64.0.10
```

Use the machine's own private address. It prints a link to paste into the app on your laptop.

## Auto-start and survive restarts

Install the server as a background service (launchd on macOS, systemd user service on Linux, or Task Scheduler on Windows) so Ceruden starts automatically on boot and resumes active agents after a restart:

```bash
ceru serve --install-service
```

Remove the background service anytime with `ceru serve --uninstall-service`.

## Sign in to your agents there

Your laptop's sign-ins don't carry over. Add accounts on the server:

```bash
ceru account add --agent claude
```

=== fast-window | The fast window
Ceruden's native Rust fast window runs on a pure-Node engine, opens at once (~160 MB idle RAM, ~0.2% idle CPU), and keeps the full Studio workbench one click away.

![The fast window with a finished chat, the lines it changed and plan usage along the bottom](fast-window)

## How it works

Ceruden opens directly in the fast window so everyday chats stay instant — even in 2,000-message threads — without needing git jargon up front. Your projects, chats, bots, changes, files, terminals and themes are all there right away, and your agent starts warming up as soon as you begin typing your first message.

- Press the arrows in the bottom-right corner at any time to open the full workbench; your agents keep working.
- Want the full window every time? Turn on **Always open the full window** in Settings.
- Links and files opened with Ceruden still open in the full window.

See [Simple on top, zero ceiling underneath](why-ceruden#two-layer-design) for how the fast window and full workbench fit together for whole teams.

## What it does

- Chats with any of the 25 agents Ceruden can chat with, as long as they're installed on this computer, including starting a chat without a project.
- Lets you pick both the model and effort level in plain English right from the message box.
- Shows how much of each plan you've used, along the bottom.
- Reviews what changed, line by line, then commits and pushes it.
- Reads and edits files, runs terminals, opens live previews and approves risky steps in one click.
- Talks to your bots and keeps Threads sorted with **Needs you** first and finished work folded into **Done**.

## What stays in the full window

Making and editing bots, plugins, Studio visual editing, iPhone/Android emulators and the design tools. Files on SSH projects can be read in the fast window and edited in the full window.

=== phone | Phone
See which agents are done, answer the ones that are waiting, and start new work from your phone, at home or on mobile data.

![The phone app: bots and a paired computer, a finished fix, and a bot reporting three new bugs](app-phone)

> The phone app isn't in the App Store or on Google Play yet. You can build it from the [mobile folder](https://github.com/eoinforker/ceruden/tree/main/mobile) in the repository.

## What it does

- Lists your threads with **Needs you** first and folds finished sessions into **Done**.
- Opens the chat or the terminal, and lets you reply, pick model and effort, or dictate.
- Shows changed files, and lets you stage and commit.
- Runs your saved **Quick Commands**.
- Starts a thread with or without a project in one tap on **+**.
- Shows each computer you've paired, and lets you choose how the phone reaches it.
- Starts new workspaces and notifies you if your computer restarts and resumes agents.

## Build and install it {#android}

You need the [Expo tools](https://docs.expo.dev/get-started/set-up-your-environment/) for your phone's system: Xcode for iPhone, Android Studio for Android.

```bash
cd mobile
```

```bash
pnpm install
```

@tabs
-- Android
Turn on USB debugging, plug in your phone and run:
```bash
pnpm expo run:android --device
```
-- iPhone
Plug in your phone and run:
```bash
pnpm expo run:ios --device
```
@end

## Pair it

1. On your computer, open **Settings → Mobile** and show the pairing code.
2. In the phone app, choose **Pair** and scan it.

One scan pairs your home Wi-Fi address, any Tailscale / MagicDNS address, and Ceruden's **account-free end-to-end encrypted relay** (`relay.ceruden.com`) automatically.

- **At home or on Tailscale:** your phone connects straight to your computer.
- **Away from home:** it switches to the encrypted relay automatically with zero setup and no account. The relay cannot read your code, prompts or terminal output.
- **When your computer sleeps:** Ceruden keeps your laptop awake by default while agents are actively running, then lets it sleep once idle. If your computer is asleep or offline, the phone clearly shows **Last seen X min ago (asleep or offline)** instead of hanging.

Keep the pairing code private. You can remove a phone at any time on the same page.

# Chat window

Ceruden's chats in a small native window. It talks to Ceruden's engine over the local socket (a named pipe on Windows), so chats, approvals and settings are the same ones as in the app. If no engine is running it starts its own, which stops when the window closes.

It wears Ceruden's own themes, project folders, workspace marks, bots and usage meters, read from the same files the app uses. It lists every open chat, follows replies as they are written, sends and queues messages, answers approvals and single questions, stops a turn, and starts a chat with any agent on this computer that Ceruden can chat with, 25 in all. A chat can change agent or model and keep what was said. What you had typed is still there when you come back. Beside the chat it shows what changed, line by line, and commits and pushes it.

It also opens the project's files: browse them, find one by name or by the words in it, read it in colour and edit it. A file that changed on disk since you opened it is never overwritten without asking. Below the chat are the project's own terminals, the same ones the app shows. They keep running when the window closes. Web pages open there too, in a Chromium browser already on the computer.

Pictures and files can be dropped or pasted anywhere in a message, and the agent gets them in that order.

On a new computer it finds the projects your agents have worked in, asks who should help and what to do first, and starts. More projects come from a folder, a link or an empty folder.

- Runs on macOS, Linux (X11 or Wayland) and Windows, from one download each.
- Needs an engine that streams chats and terminals over the local socket (after 1.4.223).
- Files on SSH projects can be read but not saved from here yet.
- Making bots stays in the app.

```bash
cargo run --release
```

To pack it with its engine and everyone's licences, as people would download it (a `.zip` on macOS and Windows, a `.tar.gz` on Linux), run this from the repository's root after `pnpm build:cerudend`:

```bash
node config/scripts/chat-window/package-chat-window.mjs --binary native/chat-window/target/release/ceruden-chat-window --engine out/cerudend --out out/chat-window
```

To start its own engine without packing it needs a folder named `engine` beside it (`Resources/engine` in a Mac app), or `CERUDEN_ENGINE`, holding `node` (`node.exe` on Windows, or the `runtimes` folder beside `cerudend`) and the `cerudend` folder that `pnpm build:cerudend` makes.

`CERUDEN_USER_DATA_PATH` points it at another profile, and `CERUDEN_CHAT_THEME` (`daylight`, `night`, `split`, `hazel`, `north`, `wisteria`, `paper` or `moss`) overrides the theme picked in the window.

Shortcuts: Command N (Control N) for a new chat, Escape or Command period to stop, Option Up and Down to change chat, Command Shift G for changes, Command Shift E for files, Command P to find one, Command S to save it, Command J (Control and the backtick key) for the terminal, Shift Return for a new line.

The "Chat window on a Mac" workflow packs the Mac app and measures it. "Chat window on Windows" packs the Windows one and proves that it starts, answers and stops with its engine. "Fast window downloads" packs and opens the others, and releases attach what they make.

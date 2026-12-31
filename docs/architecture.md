# How Ceruden fits together

Ceruden is a desktop app (Electron), a phone app (Expo) and a command line tool that run coding agents side by side on your own machine.

| Folder           | What it holds                                                                  |
| ---------------- | ------------------------------------------------------------------------------ |
| `src/main`       | The desktop app's background process: agents, terminals, Git, bots, saved data |
| `src/preload`    | The bridge between the background process and the windows                      |
| `src/renderer`   | Everything you see in the desktop app, in React                                |
| `src/shared`     | Code used by the desktop app, the phone app and the command line               |
| `src/cli`        | The `ceru` command and the guides it gives to agents                           |
| `mobile`         | The iPhone and Android app                                                     |
| `cloud/apps/web` | ceruden.com                                                                    |
| `cloud`          | The optional services that connect a phone to a computer from anywhere         |
| `native`         | Small platform helpers for macOS, Windows and Linux                            |
| `resources`      | Icons, built-in plugins and third-party licenses                               |
| `config`         | Build, packaging and the checks that run on every push                         |
| `docs/site`      | The user guide                                                                 |

## Rules that shape the code

- **Local first.** Projects, chats and keys stay on the computer that runs Ceruden. The app works without an account or any Ceruden service.
- **Agents run as themselves.** Ceruden starts the agent you already use, with your own sign-in.
- **Works on another machine.** Features should also work over SSH, in WSL and on a paired server, and in folders that are not Git repositories.
- **Agents can't widen their own access.** Permissions, connected tools and budgets are set by a person and checked in the background process.

## Where to go next

- Setting up: [`development.md`](./development.md) and [`CONTRIBUTING.md`](../.github/CONTRIBUTING.md)
- How the app should look: [`STYLEGUIDE.md`](./STYLEGUIDE.md)
- Making a plugin: [`reference/plugin-authoring.md`](./reference/plugin-authoring.md)
- Reporting a security problem: [`SECURITY.md`](../.github/SECURITY.md)
- Third-party licenses: [`resources/licenses`](../resources/licenses)

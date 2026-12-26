# Release figures

How fast a released Ceruden is and how much memory it uses, measured on the build people download.

```sh
node config/scripts/performance/release-figures/measure-release.mjs --app <executable> --version <version> --fresh-profile
```

The **Release figures** workflow runs it on GitHub's Apple Silicon Mac against the newest release build. Start it from the Actions tab, and read the result in the run's summary.

`--fresh-profile` is you saying the home folder holds no Ceruden data you care about: the run adds a project and chats to it. Off CI the window stays hidden.

## What it measures

| Figure                             | From                                            | To                                                         |
| ---------------------------------- | ----------------------------------------------- | ---------------------------------------------------------- |
| Launch                             | starting the program, 5 times                   | the sidebar has painted                                    |
| New chat                           | clicking Claude in the new tab menu, 5 times    | the message box has the cursor                             |
| First word                         | pressing Enter on "hi", in each of those chats  | the reply's first word is on screen                        |
| Typing while five agents stream    | pressing a key, 60 times                        | the frame after it has painted                             |
| Memory at rest, with chats, loaded | macOS `phys_footprint`, Linux proportional size | the app's processes, and apart from them the agents it ran |

Claude Code itself runs, but it talks to a local stand-in that answers at once, so no model is called and the network plays no part.

Compare a figure only with others from the same kind of machine. A shared CI Mac is slower and noisier than a desk one, and differs from run to run.

So `compare-launch.mjs` launches the newest two releases in turns on the same Mac, each with one saved chat. It times the window and then the moment that chat's message box has the cursor. It also saves a trace of one launch, which Chrome's Performance panel opens.

## History

One file per release in `docs/readme/release-figures`, as the workflow wrote it. Add the new one after each release. All ran on GitHub's shared Mac (virtual M1, 3 cores, 7 GB). Up to 1.4.218 the app was stopped between launches rather than quit, which can make the next launch slower.

| Release                                 | Launch   | New chat | First word | Typing, five streams | App at rest | App, five streams |
| --------------------------------------- | -------- | -------- | ---------- | -------------------- | ----------- | ----------------- |
| [1.4.218](release-figures/1.4.218.json) | 4,136 ms | 83 ms    | 1,086 ms   | 8 ms                 | 657 MB      | 811 MB            |
| [1.4.219](release-figures/1.4.219.json) | 3,329 ms | 99 ms    | 260 ms     | 13 ms                | 607 MB      | 713 MB            |

`unread` counts processes the Mac wouldn't give a size for, so memory is a little under the truth where it isn't 0.

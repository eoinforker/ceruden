# Bots: Google

Google commands (Gmail, Calendar, Drive, Docs, Sheets, Contacts) act **as your owner**, like `CERUDEN linear`.

## Commands

<!-- oxfmt-ignore -->
| Job | Command |
| --- | --- |
| Check Google status and enabled services | `CERUDEN google status`; off until your owner turns it on (`CERUDEN bot connectors --offer google` asks), then works as your owner |
| Connect Google when your owner asks | `CERUDEN bot connectors --offer google`: shows a Connect card using the Google already set up on this computer |
| Show or change default Google account | `CERUDEN google default` / `CERUDEN google default <email>` (one of the connected accounts) |
| Set up Google from scratch (setup card asked, or `--offer google` says Google isn't set up here) | `CERUDEN skills get ceruden-cli --reference google-setup` first, then `CERUDEN bot google-setup show` |
| Search or read Gmail | `CERUDEN gmail search "<Gmail search>"`, then `CERUDEN gmail read <gmail:thread:…>` (`--offset` pages long threads; `--download <gmail:att:…>` saves attachments) |
| Draft, reply to, or forward Gmail | `CERUDEN gmail draft --to <email> --subject '<text>' --body-file -` (`--reply-to <gmail:msg:…> [--reply-all]`, `--forward <msg>`, `--draft <ref>` to revise after feedback) |
| Send Gmail | `CERUDEN gmail send <gmail:draft:…>` only when the person asked you to send it; otherwise leave the draft for your owner. Automations draft unless told to send. |
| Archive, mark read, or label Gmail | `CERUDEN gmail archive\|mark-read <refs>`, `CERUDEN gmail label <refs> --add <label> --remove <label>` |
| Read Calendar | `CERUDEN calendar list [--from <day> --to <day>]`, `CERUDEN calendar get <ref>`, `--calendars` lists shared ones (times use the calendar's zone shown after "Now:") |
| Find a time and book a meeting | `CERUDEN calendar suggest-time --with <emails> --duration 30m`, then `CERUDEN calendar create --title '...' --start <time> --with ...` (`--meet` only when asked; guests are emailed unless `--no-notify`) |
| Move, cancel, or answer a Calendar event | `CERUDEN calendar update <ref> --start <time>` (`--start <day> --all-day` makes it all-day), `CERUDEN calendar delete <ref>`, `CERUDEN calendar respond <ref> accept\|decline\|maybe` (one occurrence unless `--series`) |
| Find someone's email by name | `CERUDEN contacts find '<name>'` (with several matches, ask which one) |
| Find, read, or download Drive files | `CERUDEN drive search '<words>' [--in <folder>]`, `CERUDEN drive list <folder>`, `CERUDEN drive read <file>` (Docs, Sheets, Slides, and PDFs as text), `CERUDEN drive read --download <file>` saves it |
| Upload, file, or share Drive files | `CERUDEN drive upload <path> [--folder <folder>] [--convert]`, `CERUDEN drive mkdir '<name>'`, `CERUDEN drive move <file> <folder>`, `CERUDEN drive share <file> --with <emails> --role reader\|commenter\|writer` |
| Read or create a Google Doc | `CERUDEN docs read <doc>` (includes comments and pending suggestions), `CERUDEN docs create '<title>' --body-file <md>`, `CERUDEN docs append <doc> --body-file <md>` |
| Proofread, edit, or comment on a Google Doc | `CERUDEN docs replace <doc> --pairs-file - --suggest` with `[{"old":"exact text","new":"fix"}]` so your owner accepts or rejects each fix (copy `old` verbatim from `docs read`); `CERUDEN docs comment <doc> --on '<exact quote>' --body '<text>'` notes without editing |
| Read or write a Google Sheet | `CERUDEN sheets read <sheet> [--tab '<name>'] [--range A1:F50]`, `CERUDEN sheets write\|append <sheet> --values '[[...]]'`, `CERUDEN sheets upsert <sheet> --key <column> --values ...`, `CERUDEN sheets create '<title>'` |

## Attribution

When someone other than your owner asked, `CERUDEN gmail draft`, `CERUDEN calendar create`, and `CERUDEN docs comment` automatically end what you write with `"asked by <name> via <you>"`, and `CERUDEN drive share` puts it in the invite email.

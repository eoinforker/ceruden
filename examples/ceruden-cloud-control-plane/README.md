# Ceruden Cloud

The service behind Ceruden Cloud: people sign in with GitHub, pay for a plan, and get cloud computers without an account anywhere else. The computers run at [Boat](https://boat.dev). This Worker stands between them and the app, and does three things: it checks that a computer belongs to whoever is asking, it keeps each account inside its plan's hours, and it keeps our Boat key secret. Terminals connect straight to the computer.

| Plan  | Price       | Hours a month | On at once |
| ----- | ----------- | ------------- | ---------- |
| Cloud | $15 a month | 200           | 5          |
| Pro   | $39 a month | 600           | 10         |
| Team  | $45 a seat  | 500 a seat    | 10 each    |

Someone with a plan can add 100 hours for $10. They are used after the plan's own hours and kept until then, for as long as there is a plan to use them on.

A team is two to fifty seats on its owner's card. The owner gives seats to people by GitHub username, and they get in by signing in with GitHub. The hours are one pool, computers belong to whoever made them, and nobody else can open them.

Plans and seats change in the app. More is charged at once for the rest of the month and brings the same share of the hours. Fewer seats cost less from the next payment, with nothing paid back, because the hours may already be used.

Hours count at the medium size (4 cores, 8 GB). Small counts half and large counts double. Hours are set aside before a computer turns on, so an account can't run past its plan.

## Why every plan makes money

Boat charges us $0.036 an hour for the medium size, so the most a customer can cost is fixed by their hours. This is what's left of one month if they use all of them:

| Plan  | Computers  | Left after a 2.9% + $0.30 card fee | Left if 20% tax comes out of the price and the card is foreign |
| ----- | ---------- | ---------------------------------- | -------------------------------------------------------------- |
| Cloud | $7.20      | $7.07                              | $4.24                                                          |
| Pro   | $21.60     | $15.97                             | $8.61                                                          |
| Team  | $18 a seat | $25.39                             | $16.91                                                         |

- 100 extra hours cost us $3.60 and leave $5.81, or $3.93 in the worst case.
- Boat includes a number of starts a day and charges for more. The first ten in a day are free to a customer, each one after that uses an hour, and twenty is the most.
- New sign-ups pause when our Boat plan has no starts to spare: Each seat counts as a customer: 16 on the $20 plan, 77 on $100, 117 on $250 and 666 on $500. After moving up, change `BOAT_STARTS_PER_DAY` to match.
- `test/plans.test.mjs` fails if a change to prices or hours would lose money.

The fixed costs are the $100 Boat plan and $5 for Cloudflare. The Boat plan includes $105 of computer time, so it only costs extra until customers use that much. Eight Cloud customers cover both. A refund or a disputed payment can still lose money.

## How someone starts

1. They choose Cloud computer in the app, and their browser opens GitHub.
2. They pick a plan and pay by card on Stripe.
3. The app opens, signed in, with Cloud computer chosen.

Nobody gets a session before they have paid. Someone who already pays goes straight from GitHub to the app.

## Open it

1. Boat: create an account and an API key. Choose the $100 plan, which adds the large size and has room for 77 customers. To start on the $20 plan instead, take `large` out of `SIZES` in `wrangler.jsonc` and set `BOAT_STARTS_PER_DAY` to 200.
2. GitHub: create an OAuth app with the callback `https://cloud.ceruden.com/auth/github/callback`.
3. Stripe: create three monthly prices, $15, $39 and $45, and put their ids in `wrangler.jsonc` as `STRIPE_PRICE_CLOUD`, `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM`. Without the last one, Team isn't offered. Add a webhook to `https://cloud.ceruden.com/v1/billing/webhook` for `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `checkout.session.completed` and `checkout.session.async_payment_succeeded`. For extra hours, create a one-time $10 price and put its id in `STRIPE_PRICE_EXTRA_HOURS`; without it the app doesn't offer them. In the customer portal, turn on cancelling at the end of the period, and turn off switching plans and changing quantities. The app does both, and never pays back hours that may be used.
4. Save the secrets and deploy:

   ```bash
   npx wrangler secret put BOAT_API_KEY
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   npx wrangler secret put ADMIN_API_TOKEN
   npx wrangler deploy
   ```

5. Point `cloud.ceruden.com` at the Worker.
6. Let people in. `MAY_SUBSCRIBE` is a comma separated list of GitHub names, and `*` opens it to everyone. Then set `CERUDEN_CLOUD_OPEN` to true in `src/shared/cloud-computer/cloud-computer-providers.ts` and release the app. New installs then start on Ceruden Cloud.

## Health, capacity, and scaling

### Health and admin capacity endpoints

- `GET /health` (unauthenticated): returns `200 {"ok":true,"service":"ceruden-cloud-control-plane"}` with `cache-control: no-store`. Does not touch Durable Objects or expose internal state (`GET /v1/health` remains for existing app checks).
- `GET /v1/admin/capacity` (admin-authenticated): requires `Authorization: Bearer <ADMIN_API_TOKEN>` (returns `404` until `ADMIN_API_TOKEN` is set via `wrangler secret put ADMIN_API_TOKEN`, `401` on invalid credentials). Returns aggregate operational counters only (zero PII): `startsToday` vs `boatStartsPerDay` (`startsUtilizationPct`), `activeMachines`, `keptMachines`, `pendingMachines`, `paidSeats` vs `maxSeats` / `seatsLeft` (`seatsUtilizationPct`), and `launchGate` (`closed` | `allowlist` | `open`).

### Cloudflare Workers Paid plan requirements

This Worker requires the **Cloudflare Workers Paid plan** ($5/month base):

- `CloudLedger` uses SQLite-backed Durable Objects (`new_sqlite_classes` in `wrangler.jsonc`).
- Production traffic and the 5-minute `scheduled` upkeep cron (`*/5 * * * *`) need Paid-tier Durable Object request, duration, and SQLite storage quotas plus Workers Observability logs (`observability.logs.enabled: true`).

### Gated launch and Boat capacity progression

1. **Stage 0 — Dark deploy (`MAY_SUBSCRIBE: ""`)**: Deploy the Worker, verify `GET /health` returns `200`, and verify `GET /v1/admin/capacity` reports `launchGate: "closed"`.
2. **Stage 1 — Invite-only beta (`MAY_SUBSCRIBE: "handle1,handle2"`)**: Add early testers by GitHub username, confirm Stripe checkout/webhooks, machine start/sleep/resume, and cron upkeep.
3. **Stage 2 — Public launch (`MAY_SUBSCRIBE: "*"`)**: Set `MAY_SUBSCRIBE` to `*` and flip `CERUDEN_CLOUD_OPEN = true` in `src/shared/cloud-computer/cloud-computer-providers.ts`. Even when open, sign-ups pause automatically once `seatsLeft === 0` (`Math.floor(BOAT_STARTS_PER_DAY / 12)`).
4. **Raising `BOAT_STARTS_PER_DAY`**: Watch `startsUtilizationPct` and `seatsUtilizationPct` on `GET /v1/admin/capacity`. Upgrade your Boat tier **before** either reaches 75%, then update `BOAT_STARTS_PER_DAY` (and `SIZES`) in `wrangler.jsonc` and redeploy:

| Boat plan | `BOAT_STARTS_PER_DAY` | Max paid seats (`maxSeats`) | `SIZES`               |
| --------- | --------------------- | --------------------------- | --------------------- |
| $20/mo    | `200`                 | 16                          | `small,default`       |
| $100/mo   | `924`                 | 77                          | `small,default,large` |
| $250/mo   | `1408`                | 117                         | `small,default,large` |
| $500/mo   | `8000`                | 666                         | `small,default,large` |

### When to shard `CloudLedger`

Today all accounts, sessions, team pools, and computer leases live in one `CloudLedger` Durable Object (`idFromName('accounts')`) so seat caps, team hour pools, and reservations serialize cleanly without cross-object races. Plan to shard `CloudLedger` when approaching either threshold:

1. **Upkeep batch ceiling (~200–300 sustained active machines or ~3,000+ sleeping disks)**: Each 5-minute cron run checks at most `MAX_CHECK_BATCH = 80` running machines for idle sleep and wakes at most `MAX_REFRESH_BATCH = 50` sleeping disks to renew Boat's 14-day retention timer. Past this fleet size, a single 5-minute cron pass starts lagging behind idle shutdowns and disk refreshes.
2. **Single-DO write contention (~1,000+ concurrent active users / ~100–200 write ops/s)**: Auth checks, start reservations, Stripe webhooks, and reconciliations all serialize on one SQLite DO.

**Recommended sharding boundary:**

- Keep a tiny global `CapacityLedger` DO solely for global `paidSeats` and daily Boat starts (`startsToday` vs `BOAT_STARTS_PER_DAY`).
- Shard `CloudLedger` by `payerId` (or a fixed shard ring such as `ledger-00`..`ledger-15`) so each subscriber and their team's shared hour pool remain strongly consistent inside one DO.
- Fan out the 5-minute `upkeep()` / `reconcile()` work per shard (or via Cloudflare Queues) so Boat checks scale linearly with shard count.

## Every five minutes

A timer compares our books with Boat's list. It adds up hours, and stops any computer whose time or plan has ended.

It also asks each computer whether anything happened in the last half hour: a terminal was used, a file changed or the processor was busy. If nothing did, the computer goes to sleep. If something did, it gets more time, so long jobs aren't cut off while hours last. The answer is one word, and nothing else is read.

Boat keeps a sleeping computer's files for at least 14 days. We wake each one for a moment every 11 days, which starts that time again, until 30 days after its owner's plan ends.

## Test

```bash
npm install
npm test
```

The tests run the real Worker against stand-ins for GitHub, Stripe and Boat.

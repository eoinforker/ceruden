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
   npx wrangler deploy
   ```

5. Point `cloud.ceruden.com` at the Worker.
6. Let people in. `MAY_SUBSCRIBE` is a comma separated list of GitHub names, and `*` opens it to everyone. Then set `CERUDEN_CLOUD_OPEN` to true in `src/shared/cloud-computer/cloud-computer-providers.ts` and release the app. New installs then start on Ceruden Cloud.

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

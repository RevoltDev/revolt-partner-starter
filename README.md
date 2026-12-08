# Revolt Partner Starter

A ready-to-deploy storefront for **Revolt partners**: sell license keys under your own brand, take payment
with **your own Stripe account**, and deliver keys instantly through the Revolt Partner API.

```
Buyer ──▶ your storefront ──▶ Stripe Checkout (your account)
                                   │ webhook (signed)
                                   ▼
                     /api/stripe-webhook ──▶ POST api.revolt.ly/v1/partner/keys
                                   │          (paid from your prepaid Revolt balance,
                                   ▼           Idempotency-Key = Stripe session id)
                         order store ──▶ /success shows the key + install guide
```

How the money works: you set your own prices. Each sale debits Revolt's **full retail price** from your
prepaid Revolt balance; the difference (minus Stripe's fee) is yours. Refunds and support for your buyers
are yours too.

Built with Next.js (App Router) + TypeScript. Dependencies: `next`, `react`, `stripe`, `zod`.

## 10-minute setup (test mode)

You need Node 20+, a Revolt account with a partner application, a Stripe account, and the
[Stripe CLI](https://docs.stripe.com/stripe-cli).

1. **Get the code**
   ```bash
   git clone <this repo> my-shop && cd my-shop
   npm install
   cp .env.example .env.local
   ```
2. **Revolt test key**: go to [revolt.ly/dashboard/partner](https://revolt.ly/dashboard/partner) →
   Developers → create a **test** key. Put it in `.env.local` as `REVOLT_API_KEY=rvk_test_…`. It's shown
   once. Test keys work before approval, cost nothing and mint `TEST_…` codes that never activate.
3. **Stripe test keys**: [dashboard.stripe.com/test/apikeys](https://dashboard.stripe.com/test/apikeys) →
   copy the secret key into `STRIPE_SECRET_KEY=sk_test_…`.
4. **Local webhooks**: in a second terminal:
   ```bash
   stripe login
   stripe listen --forward-to localhost:3000/api/stripe-webhook
   ```
   Copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET`.
5. **Brand it**: edit `brand.config.ts` (name, colors, links, plans, prices). Then check your prices
   against Revolt retail:
   ```bash
   npm run check-prices
   ```
6. **Run it**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000, click Buy, pay with `4242 4242 4242 4242` (any future date, any CVC).
   You land on `/success`, which shows "Preparing your key" for a second and then your `TEST_…` key.

## How it works

| Piece | File |
|---|---|
| Brand, plans, prices | `brand.config.ts` (validated by `lib/brand-schema.ts`; a bad config fails the build) |
| Storefront | `app/page.tsx`: plain HTML form per plan, works without JavaScript |
| Checkout | `app/api/checkout/route.ts`: creates a Stripe Checkout Session; the price comes from the server config |
| Fulfillment | `app/api/stripe-webhook/route.ts` → `lib/fulfill.ts` |
| Revolt client | `lib/revolt.ts`: server-only, typed, error codes, retries |
| Order store | `lib/store/*`: pluggable (`OrderStore` interface) |
| Success page | `app/success/*` + `app/api/order/route.ts` |
| Install guide | `app/install/page.tsx` |
| Legal + FAQ | `content/terms.md`, `content/privacy.md`, `content/faq.md` (rendered at `/terms`, `/privacy`, `/faq`) |
| Support macros | `content/support-replies.md` (internal, not published) |
| Email / alerts | `lib/hooks.ts` (`onDelivered`, `onFailed`) |

### Keys are bought exactly once

Keys are bought **only** in the Stripe webhook, after the signature is verified, for
`checkout.session.completed` / `checkout.session.async_payment_succeeded` with `payment_status: paid`.

- The `Idempotency-Key` sent to Revolt is the **Stripe Checkout Session id**. Stripe redelivers webhooks
  and sends more than one event per payment; all of them map to the same session → the same key → Revolt
  replays the first result instead of buying again.
- The request body is built from the stored order, so it is identical on every retry.
- A session already marked `delivered` in the store never calls Revolt again.
- Temporary problems (`ORDER_PENDING`, `ORDER_IN_PROGRESS`, `RATE_LIMITED`, 5xx, timeouts) are retried
  in-request with the same key and backoff; if they persist the webhook returns 500 and Stripe retries
  later (for up to 3 days).
- `INSUFFICIENT_BALANCE` / `DAILY_CAP_REACHED`: Revolt stores that failure under the key and would replay
  it forever, so after one of these (and only then, since nothing was bought) the next attempt uses
  `<session id>.retry-1`, `.retry-2`, …. You get an `onFailed` alert; top up and the next Stripe retry
  delivers the key (or resend the event: Stripe dashboard → Developers → Events → Resend).

`npm test` covers all of this with a mocked Revolt API (redeliveries, concurrent deliveries, transient
errors, low balance then top-up, mixed live/test modes).

### The success page never buys anything

Stripe redirects the buyer to `/success?session_id=cs_…`. The page reads the stored order for that session
on the server and, while the webhook is still working, polls `/api/order` every 2-5 seconds. Neither calls
Revolt. A forged or replayed URL can only read. If there's no stored order yet, the server asks Stripe whether
the session is paid, to tell "preparing" apart from "not found". The page sends `Referrer-Policy: no-referrer`
so the session id doesn't leak to sites linked from it.

### Order store: read this before deploying

The default store is a JSON file at `.data/orders.json` (`ORDER_STORE=file`). It holds customer key codes.

- Works for local development and for **one** long-running Node process with a persistent disk (VPS,
  Docker with a volume).
- **Does not work on Vercel or other serverless hosts**: the disk is ephemeral and each instance has its own
  copy, so the success page may not see what the webhook stored.
- Doesn't scale to several instances or large volume (the whole file is rewritten on every change).
- `ORDER_STORE=memory` is for tests only (lost on restart).

To use a database, implement the two-method `OrderStore` interface in `lib/store/types.ts` (`get` and an
atomic `update`) and return it from `lib/store/index.ts`. Nothing else changes.

### Emails

Nothing is emailed by default. The key is shown on the success page. To email it, fill in
`onDelivered` in `lib/hooks.ts` with your provider (Resend, Postmark, SES, ...). Wire `onFailed` to a Discord
webhook or email so you hear about low balance right away.

## Going live checklist

- [ ] Revolt approved your partner account (dashboard shows **active**).
- [ ] Prepaid balance topped up in the Revolt dashboard; you know your daily spend cap.
- [ ] `brand.config.ts`: your brand (no "Revolt" in the name), links, support email, plans; `npm run check-prices` is clean.
- [ ] `content/terms.md`, `privacy.md`, `faq.md`: every `[BRACKET]` replaced and checked for your country.
- [ ] Order store replaced with a database if you deploy to serverless (see above), and backed up.
- [ ] `lib/hooks.ts`: buyer email in `onDelivered`, alert in `onFailed`.
- [ ] Live keys **together**: `REVOLT_API_KEY=rvk_live_…` + `STRIPE_SECRET_KEY=sk_live_…` (the app refuses mixed modes).
- [ ] Live Stripe webhook endpoint `https://<domain>/api/stripe-webhook` with `checkout.session.completed` and `checkout.session.async_payment_succeeded`; its secret in `STRIPE_WEBHOOK_SECRET`.
- [ ] `NEXT_PUBLIC_SITE_URL` set to your real https domain.
- [ ] One real purchase end-to-end: key shows up, activates, email arrives; then refund it in Stripe and void the key (`POST /v1/partner/keys/<code>/void`).
- [ ] Your refund policy and support channel are visible (footer, FAQ). You handle support, not Revolt.

## Deploying

- **Vercel**: import the repo, set the environment variables from `.env.example` in project settings,
  deploy. Swap the order store for a database first (see above).
- **Any Node host**: `npm ci && npm run build && npm start` (port 3000, or set `PORT`). Keep
  `ORDER_STORE_FILE` on a persistent volume.

`npm run build` runs `check-prices` first; it only warns (use `npm run check-prices -- --strict` in CI to fail).

## Branded script and install link

`/install` walks buyers through Tampermonkey. Branded loaders (your name and icon on the installed
script) are coming in a later phase. Until then `install.loaderUrl` stays `null` and the page links to
`install.instructionsUrl`. When your loader URL is available in the dashboard, paste it into
`brand.config.ts`.

## Revolt Pay: coming soon

Revolt Pay (Revolt-hosted, branded checkout, no backend or Stripe account needed, earnings paid out to you)
is **not available yet**. This starter implements only "own payments". When it launches, the Buy buttons
can become plain links to Revolt's checkout; see the comment in `app/page.tsx` and `payments.mode` in
`brand.config.ts`. Don't use `/pay/...` links before it's announced.

## Scripts

| Command | What |
|---|---|
| `npm run dev` | Dev server on :3000 |
| `npm run build` / `npm start` | Production build / server |
| `npm test` | Idempotency + client tests (mocked Revolt, no network) |
| `npm run typecheck` | TypeScript |
| `npm run check-prices` | Compare `brand.config.ts` with Revolt retail |

## Using an AI coding agent?

`AGENTS.md` / `CLAUDE.md` hold the rules agents must follow here (secret key stays server-side, idempotent
purchases, verified webhooks, no keys from the browser). Point your agent at them first.

# Revolt Partner Starter

A ready-to-deploy storefront for **Revolt partners**: sell license keys under your own brand. Pick one of two
modes in `brand.config.ts`:

| | `mode: 'revolt-pay'` (default) | `mode: 'own-stripe'` |
|---|---|---|
| Who takes the payment | Revolt, on a checkout page with your brand (Revolt Pay) | Your own Stripe account |
| Buyers | Stay on your site: checkout opens in an overlay (plain links as the fallback) | Go to Stripe Checkout and back |
| Server code / secrets | **None.** No env vars, no API keys, no Stripe account | Stripe keys + a Revolt `rvk_` key, a webhook, an order store |
| Key delivery | Revolt shows the key at checkout and emails it | Your webhook buys it from your prepaid balance and `/success` shows it |
| Money | Revolt keeps retail + 5% of your price; your share goes to your Revolt earnings, which you withdraw | Revolt takes retail from your prepaid balance; the rest (minus Stripe fees) is yours |

Built with Next.js (App Router) + TypeScript. Dependencies: `next`, `react`, `stripe`, `zod`.

## Revolt Pay mode (5 minutes)

```
Buyer ──▶ your storefront ──▶ Revolt checkout (overlay via pay.revolt.ly/pay.js, or the link
          (plan cards, live      pay.revolt.ly/<slug>/<plan>)
           prices from the              │ Revolt takes the payment, shows + emails the key
           public partner JSON)         ▼
                                 your earnings in the Revolt dashboard ──▶ payouts
```

1. **Partner account**: create one at [revolt.ly/dashboard/partner](https://revolt.ly/dashboard/partner)
   (it's active right away). In the **Revolt Pay** tab set a price per plan and turn Revolt Pay on.
2. **Get the code**
   ```bash
   git clone <this repo> my-shop && cd my-shop
   npm install
   ```
3. **Brand it**: in `brand.config.ts` keep `mode: 'revolt-pay'`, set `slug` to your partner slug, and edit the
   name, colors, links and plans. `plans[].priceCents` are only fallbacks: the storefront loads your live
   prices from `https://api.revolt.ly/partners/public/<slug>` and only shows plans that have a price there.
   ```bash
   npm run check-prices   # warns if Revolt Pay is off or the fallback prices differ from your dashboard
   ```
4. **Run it**: `npm run dev`, open http://localhost:3000 and click Buy. No `.env.local` needed.

How it works:

- `app/page.tsx` loads `https://pay.revolt.ly/pay.js` (when `revoltPay.embed` is true) and renders
  `components/RevoltPayPlans.tsx`. Every Buy button is a real link to `https://pay.revolt.ly/<slug>/<plan>`;
  when pay.js is loaded, the click opens the same checkout in an overlay instead. Without JavaScript, or if
  pay.js is blocked, the link still works.
- The key is shown inside Revolt's checkout and emailed to the buyer. It is never sent to your page; the
  `revoltpay:success` window event only triggers a thank-you notice.
- After paying, buyers land on Revolt's hosted key page by default. Want them back on your site? Set your
  **Success URL** in the dashboard (Revolt Pay tab) to `https://<your-domain>/thanks`: `app/thanks/page.tsx`
  is a static thank-you page that calls nothing.
- Apple Pay doesn't work inside the overlay yet (cards, Google Pay and Cash App Pay do). Buyers who want
  Apple Pay can use the plain link: set `revoltPay.embed: false` to make every Buy button a plain link.
- `/api/checkout` and `/api/stripe-webhook` answer 404 in this mode. For a purely static host, you can
  delete `app/api`, `app/success` and `lib/store`, then add `output: 'export'` to `next.config.ts`.

Docs: [Selling with Revolt Pay](https://docs.revolt.ly/docs/partners/revolt-pay) (fees, holds, refunds) and
[Payouts](https://docs.revolt.ly/docs/partners/payouts).

## Own Stripe mode

Set `mode: 'own-stripe'` in `brand.config.ts`.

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

### 10-minute setup (test mode)

You need Node 20+, a Revolt partner account, a Stripe account, and the
[Stripe CLI](https://docs.stripe.com/stripe-cli).

1. **Get the code**
   ```bash
   git clone <this repo> my-shop && cd my-shop
   npm install
   cp .env.example .env.local
   ```
   Set `mode: 'own-stripe'` in `brand.config.ts`.
2. **Revolt test key**: go to [revolt.ly/dashboard/partner](https://revolt.ly/dashboard/partner) →
   Developers → create a **test** key. Put it in `.env.local` as `REVOLT_API_KEY=rvk_test_…`. It's shown
   once. Test keys cost nothing and mint `TEST_…` codes that never activate.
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

### How it works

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

#### Keys are bought exactly once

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

#### The success page never buys anything

Stripe redirects the buyer to `/success?session_id=cs_…`. The page reads the stored order for that session
on the server and, while the webhook is still working, polls `/api/order` every 2-5 seconds. Neither calls
Revolt. A forged or replayed URL can only read. If there's no stored order yet, the server asks Stripe whether
the session is paid, to tell "preparing" apart from "not found". The page sends `Referrer-Policy: no-referrer`
so the session id doesn't leak to sites linked from it.

#### Order store: read this before deploying

The default store is a JSON file at `.data/orders.json` (`ORDER_STORE=file`). It holds customer key codes.

- Works for local development and for **one** long-running Node process with a persistent disk (VPS,
  Docker with a volume).
- **Does not work on Vercel or other serverless hosts**: the disk is ephemeral and each instance has its own
  copy, so the success page may not see what the webhook stored.
- Doesn't scale to several instances or large volume (the whole file is rewritten on every change).
- `ORDER_STORE=memory` is for tests only (lost on restart).

To use a database, implement the two-method `OrderStore` interface in `lib/store/types.ts` (`get` and an
atomic `update`) and return it from `lib/store/index.ts`. Nothing else changes.

#### Emails

Nothing is emailed by default. The key is shown on the success page. To email it, fill in
`onDelivered` in `lib/hooks.ts` with your provider (Resend, Postmark, SES, ...). Wire `onFailed` to a Discord
webhook or email so you hear about low balance right away.

## Going live checklist

Both modes:

- [ ] `brand.config.ts`: `mode`, your `slug`, brand (no "Revolt" in the name), links, support email, plans.
- [ ] `content/terms.md`, `privacy.md`, `faq.md`: every `[BRACKET]` replaced and checked for your country.
- [ ] Your branded script is set up (dashboard → Branding), `/install` installs it, and `https://<your site>/install.user.js` is saved as your install link (dashboard → Branding).
- [ ] Your refund policy and support channel are visible (footer, FAQ). You handle support, not Revolt.

Revolt Pay:

- [ ] Revolt Pay is on with a price for every plan you list; `npm run check-prices` is clean.
- [ ] Statement suffix set (fewer "unknown charge" disputes); Success URL set to `/thanks` if you want buyers back on your site.
- [ ] One real purchase end to end, through the overlay and through a plain link.
- [ ] Payouts set up in the dashboard (bank or USDC) before your first withdrawal.

Own Stripe:

- [ ] Prepaid balance topped up in the Revolt dashboard; you know your daily spend cap.
- [ ] `npm run check-prices` is clean (every price at or above retail).
- [ ] Order store replaced with a database if you deploy to serverless (see above), and backed up.
- [ ] `lib/hooks.ts`: buyer email in `onDelivered`, alert in `onFailed`.
- [ ] Live keys **together**: `REVOLT_API_KEY=rvk_live_…` + `STRIPE_SECRET_KEY=sk_live_…` (the app refuses mixed modes).
- [ ] Live Stripe webhook endpoint `https://<domain>/api/stripe-webhook` with `checkout.session.completed` and `checkout.session.async_payment_succeeded`; its secret in `STRIPE_WEBHOOK_SECRET`.
- [ ] `NEXT_PUBLIC_SITE_URL` set to your real https domain.
- [ ] One real purchase end-to-end: key shows up, activates, email arrives; then refund it in Stripe and void the key (`POST /v1/partner/keys/<code>/void`).

## Deploying

- **Revolt Pay mode**: any host that runs Next.js (Vercel, Netlify, Cloudflare, a VPS) with **no**
  environment variables. For a pure static host, see "Revolt Pay mode" above.
- **Own Stripe on Vercel**: import the repo, set the environment variables from `.env.example` in project
  settings, deploy. Swap the order store for a database first (see above).
- **Any Node host**: `npm ci && npm run build && npm start` (port 3000, or set `PORT`). Keep
  `ORDER_STORE_FILE` on a persistent volume.

`npm run build` runs `check-prices` first; it only warns (use `npm run check-prices -- --strict` in CI to fail).

## Branded script and install link

`/install` walks buyers through Tampermonkey and installs your branded script: Revolt's script with
your name, icon, colors and links (set them in the dashboard → Branding). It updates itself with every
Revolt release.

**Your own install link.** With `install.selfHosted: true` (the default) buyers install from your domain,
`https://<your site>/install.user.js`. That route (`app/install.user.js/route.ts`) passes
`https://api.revolt.ly/p/<slug>/loader.user.js` through, cached for 5 minutes. After you deploy, open the
dashboard → Branding → **Install link on your own domain**, paste `https://<your site>/install.user.js` and
save. Revolt checks that it serves your script, then shows it in key emails, on the key page and in the
dashboard, so customers install from your domain. Updates always come straight from Revolt in the background,
so this route only matters for new installs. `install.loaderUrl` overrides the upstream URL; `install.instructionsUrl` adds an optional
link to a longer guide.

## Scripts

| Command | What |
|---|---|
| `npm run dev` | Dev server on :3000 |
| `npm run build` / `npm start` | Production build / server |
| `npm test` | Revolt Pay helpers, idempotency + client tests (mocked, no network) |
| `npm run typecheck` | TypeScript |
| `npm run check-prices` | own-stripe: prices vs Revolt retail. revolt-pay: fallback prices vs your dashboard prices |

## Using an AI coding agent?

`AGENTS.md` / `CLAUDE.md` hold the rules agents must follow here (no secrets in Revolt Pay mode; in own-Stripe
mode the secret key stays server-side, purchases are idempotent, webhooks are verified, no keys from the
browser). Point your agent at them first.

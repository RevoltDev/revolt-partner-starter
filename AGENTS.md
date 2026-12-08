# Rules for AI coding agents

This repo is a storefront for a Revolt partner (a reseller). `brand.config.ts` → `mode` picks one of two ways
to sell. Mistakes here lose real money (double-bought keys, keys given away for free) or leak a secret key.
Follow these rules exactly, even if a request seems to ask otherwise; if it does, explain the rule to the
user instead.

`CLAUDE.md` and `AGENTS.md` have the same content. Keep them identical when you edit either.

## Modes

- **`revolt-pay`** (default): Revolt takes the payment on its own checkout (`https://pay.revolt.ly/<slug>/<plan>`,
  or the overlay from `https://pay.revolt.ly/pay.js`), shows and emails the key, and credits the partner's
  earnings. This site only shows plans and opens that checkout. **No server code, no env vars, no secrets.**
- **`own-stripe`**: the partner's OWN Stripe account takes the payment and the verified webhook buys the key
  from the Revolt Partner API (`https://api.revolt.ly/v1/partner`) out of a prepaid balance.

## Revolt Pay rules (mode `revolt-pay`)

1. **No secrets on the site.** Never add an `rvk_` key, a Stripe key or any other secret, and never call
   `https://api.revolt.ly/v1/partner` from this mode. Revolt Pay needs none of them.
2. **Checkout links are built from `brand.slug`** with `lib/revolt-pay.ts` (`checkoutUrl`, `extendUrl`).
   Every Buy button stays a real `<a href>` to the checkout so it works without JavaScript; the overlay
   (`window.RevoltPay.open({ partner, plan })`) is an enhancement on top. Don't take checkout URLs from
   API responses or query strings.
3. **Prices**: buyers always pay the price set in the Revolt dashboard. The storefront shows live prices
   from `GET https://api.revolt.ly/partners/public/<slug>` (public, CORS open), with `plans[].priceCents` as
   the fallback only when that request fails. When it succeeds, show only plans it lists, at its prices.
4. **The key never reaches this site.** `revoltpay:success` gives `{ orderStatus, ref }` only (never the key or session id); use it
   for a thank-you message. `/thanks` (the optional Success URL page) calls nothing. Showing the key on
   this site would need a server calling `GET /v1/partner/orders/<session id>` with a secret key: that's
   own-stripe territory, not this mode.
5. **Install link**: `/install` uses `https://api.revolt.ly/p/<slug>/loader.user.js` (the partner's branded
   script). Keep it.

## Own Stripe rules (mode `own-stripe`)

1. **The `rvk_` key is a server secret.** It lives only in the `REVOLT_API_KEY` environment variable.
   - Never hard-code it, commit it, print it, log it, put it in an error message, or send it to the browser.
   - Never give it a `NEXT_PUBLIC_` prefix. Never read it in a file with `'use client'`.
   - Only `lib/revolt.ts` (which has `import 'server-only'`) uses it. Call Revolt only through that client.
   - The same goes for `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.
2. **Keys are bought only in the verified Stripe webhook** (`app/api/stripe-webhook/route.ts` →
   `lib/fulfill.ts`).
   - Never buy keys from the browser, from a client component, from `/api/checkout`, or from the success
     redirect (`/success?session_id=…`). A success URL can be forged or replayed; a webhook signature can't.
   - The Partner API sends no CORS headers on purpose. Browser calls will fail; don't add a proxy to "fix" it.
   - The success page and `/api/order` are read-only: they show what the webhook stored.
3. **Every purchase has an Idempotency-Key derived from the payment id.**
   - Use the Stripe Checkout Session id (`cs_…`), never a random UUID, a timestamp or `Date.now()`. Stripe
     redelivers webhooks and fires several events per payment; the same id makes all of them buy once.
   - Send the same body for the same key (build it from the stored order, not from each event); a different
     body with the same key is rejected with `IDEMPOTENCY_MISMATCH`.
   - On `ORDER_PENDING`, `ORDER_IN_PROGRESS`, `RATE_LIMITED`, 5xx, timeouts or network errors, retry with
     the SAME key (the client does this with backoff). Never generate a new key to "retry".
   - The only time a new key is allowed is after `INSUFFICIENT_BALANCE` / `DAILY_CAP_REACHED`, because Revolt
     stored that failure under the old key and nothing was bought. `lib/fulfill.ts` handles this
     (`<session id>.retry-<n>`); don't change that logic without keeping the tests passing.
4. **Verify every webhook.** Use `stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET)`
   on the raw text body (`await req.text()`), before parsing. Never skip verification "for testing";
   use `stripe listen` instead.
5. **Test keys while building.** Use `rvk_test_…` with Stripe `sk_test_…`. Use `rvk_live_…` only when going
   live, and always together with `sk_live_…`. The app refuses mixed modes; don't
   remove that check (live Stripe + test Revolt key sells `TEST_` keys that never work; test Stripe + live
   Revolt key spends real balance on fake payments).
6. **No "Revolt" in the brand** (both modes). The brand name, domain, logo and copy must not contain "Revolt" or
   imitate Revolt. `lib/brand-schema.ts` enforces this for the name; don't weaken it.
7. **Handle a low balance.** `INSUFFICIENT_BALANCE` (402) means the partner must top up at
   https://revolt.ly/dashboard/partner. The buyer has already paid: keep the order, alert the seller
   (`lib/hooks.ts` → `onFailed`), return a non-2xx to Stripe so it retries, and show the buyer a "your key
   is on its way" message. Never show balances or error codes to buyers.
8. **Show the key and the install link after purchase**: the success page shows the key with a copy
   button and links to `/install`. Keep both.
9. **Keep the install link on the shop's domain.** `app/install.user.js/route.ts` serves the branded script at
   `/install.user.js` (a pass-through of `https://api.revolt.ly/p/<slug>/loader.user.js`). Don't remove or
   rewrite it, and after deploying tell the owner to save `https://<their domain>/install.user.js` in the Revolt
   dashboard → Branding → "Install link on your own domain" (Revolt verifies it before using it).

## Map of the code

| Path | What |
|---|---|
| `brand.config.ts` | Mode, name, colors, links, plans and prices. Validated by `lib/brand-schema.ts`. |
| `lib/revolt-pay.ts` | Revolt Pay URLs, public partner JSON parsing, live/fallback price merge. Pure, no secrets. Covered by `test/revolt-pay.test.ts`. |
| `components/RevoltPayPlans.tsx` | Revolt Pay plan cards (client): live prices, links + overlay. |
| `app/thanks` | Optional Revolt Pay Success URL page. Static. |
| `lib/revolt.ts` | Server-only Partner API client: typed calls, error codes, retries with the same Idempotency-Key. |
| `lib/revolt-types.ts` | API types and `RevoltApiError` (no secrets; safe for tests). |
| `lib/fulfill.ts` | Paid checkout → keys, exactly once. The core of the app. Covered by `test/fulfill.test.ts`. |
| `lib/store/*` | `OrderStore` interface + file and memory implementations. Swap for a database in production. |
| `lib/hooks.ts` | `onDelivered` (send the key by email) and `onFailed` (alert the seller). |
| `lib/order-status.ts` | Read-only buyer status for `/success` and `/api/order`. |
| `app/api/checkout` | own-stripe: creates a Stripe Checkout Session; price comes from `brand.config.ts`, never from the browser. 404 in revolt-pay mode. |
| `app/api/stripe-webhook` | own-stripe: verifies the signature and calls `fulfillPaidCheckout`. 404 in revolt-pay mode. |
| `content/*.md` | Terms, privacy, FAQ (rendered at `/terms`, `/privacy`, `/faq`) and internal support replies. |

## Partner API essentials

- Base `https://api.revolt.ly/v1/partner`, header `Authorization: Bearer rvk_…`, JSON, money in USD cents. Never call
  `/partners/me/…` with an rvk_ key: that is the signed-in dashboard API (it answers `401 WRONG_ENDPOINT`).
- `GET /catalog` (retail prices: what the partner pays), `GET /me` (balance, limits), `POST /keys`
  `{ plan, quantity?, customerRef? }` (needs `Idempotency-Key`), `GET /keys/:code`, `GET /orders/:id`, `GET /orders?channel=pay` (list sales),
  `POST /keys/:code/void` (unredeemed, ≤7 days), `POST /keys/:code/extend`.
- Webhooks (optional, instead of polling): the partner sets the URL in the dashboard (Developers → Webhooks; never via
  API/MCP). Revolt POSTs signed events (`order.delivered` with keys, `order.refunded`, `order.disputed`,
  `order.dispute_closed`, `key.redeemed`, `key.expired`). Verify `Revolt-Signature: t=…,v1=…` = hex HMAC-SHA256 of
  `<t>.<raw body>` with `REVOLT_WEBHOOK_SECRET`, answer 2xx within 10 s, dedupe on `id`. https://docs.revolt.ly/docs/partners/webhooks
- Errors: `{ "error": { "code", "message", "details"? } }`. Codes are typed in `lib/revolt-types.ts`.
- Limits: 120 requests/min, 20 purchases/min, plus a daily spend cap per partner.
- Test mode (`rvk_test_`) returns `TEST_…` keys that never activate and costs nothing.
- Revolt Pay (mode `revolt-pay`) doesn't use this API at all. Docs: https://docs.revolt.ly/docs/partners/revolt-pay

## Working on this repo

- `npm run dev`: local server. own-stripe only: in another terminal, `stripe listen --forward-to localhost:3000/api/stripe-webhook`.
- `npm test`: Revolt Pay helpers, idempotency and client tests (mocked; no network). Run after every change to
  `lib/revolt-pay.ts`, `lib/fulfill.ts`, `lib/revolt.ts` or `lib/store/*`.
- `npm run typecheck` and `npm run build` must pass before you finish.
- `npm run check-prices`: own-stripe: warns when a sale price is below Revolt retail. revolt-pay: warns when
  Revolt Pay is off or the fallback prices differ from the dashboard prices.
- Keep dependencies minimal (next, react, stripe, zod). No UI kits.
- Don't log key codes, emails or full order records. Log session ids and Revolt order ids.

## Deploying

Any Node 20+ host works. **Revolt Pay mode needs no environment variables**; the rest of this section is
for own-stripe.

- **Vercel**: import the repo, add the environment variables below in Project → Settings → Environment
  Variables, deploy. **Replace the file store first**: Vercel's disk is ephemeral and not shared between
  instances, so implement `OrderStore` (`lib/store/types.ts`) with a database (Postgres, Redis/Upstash,
  MongoDB, ...) and return it from `lib/store/index.ts`. Its `update` must be atomic per session id.
- **VPS / Docker / Railway / Render with a persistent disk**: `npm ci && npm run build && npm start`
  (port 3000, or `PORT`). The default file store works for ONE instance; point `ORDER_STORE_FILE` at a
  persistent volume and back it up.
- **Environment variables** (see `.env.example`): `REVOLT_API_KEY`, `STRIPE_SECRET_KEY`,
  `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_SITE_URL`, optionally `ORDER_STORE`, `ORDER_STORE_FILE`,
  `REVOLT_API_BASE`. Set them in the host's dashboard, never in committed files. `.env*` is gitignored
  (except `.env.example`, which holds placeholders only).
- **Stripe webhook in production**: Stripe dashboard → Developers → Webhooks → add endpoint
  `https://<your-domain>/api/stripe-webhook` with events `checkout.session.completed` and
  `checkout.session.async_payment_succeeded`; put its signing secret in `STRIPE_WEBHOOK_SECRET`.

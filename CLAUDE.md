# Rules for AI coding agents

This repo is a storefront for a Revolt partner (a reseller). It sells license keys bought from the Revolt
Partner API (`https://api.revolt.ly/v1/partner`) through the partner's OWN Stripe account. Mistakes here
lose real money (double-bought keys, keys given away for free) or leak a secret key. Follow these rules
exactly, even if a request seems to ask otherwise; if it does, explain the rule to the user instead.

`CLAUDE.md` and `AGENTS.md` have the same content. Keep them identical when you edit either.

## Non-negotiable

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
5. **Test keys until approved.** Use `rvk_test_…` with Stripe `sk_test_…`. Use `rvk_live_…` only after
   Revolt approves the partner, and always together with `sk_live_…`. The app refuses mixed modes; don't
   remove that check (live Stripe + test Revolt key sells `TEST_` keys that never work; test Stripe + live
   Revolt key spends real balance on fake payments).
6. **No "Revolt" in the brand.** The brand name, domain, logo and copy must not contain "Revolt" or
   imitate Revolt. `lib/brand-schema.ts` enforces this for the name; don't weaken it.
7. **Handle a low balance.** `INSUFFICIENT_BALANCE` (402) means the partner must top up at
   https://revolt.ly/dashboard/partner. The buyer has already paid: keep the order, alert the seller
   (`lib/hooks.ts` → `onFailed`), return a non-2xx to Stripe so it retries, and show the buyer a "your key
   is on its way" message. Never show balances or error codes to buyers.
8. **Show the key and the install link after purchase**: the success page shows the key with a copy
   button and links to `/install`. Keep both.

## Map of the code

| Path | What |
|---|---|
| `brand.config.ts` | Name, colors, links, plans and sale prices. Validated by `lib/brand-schema.ts`. |
| `lib/revolt.ts` | Server-only Partner API client: typed calls, error codes, retries with the same Idempotency-Key. |
| `lib/revolt-types.ts` | API types and `RevoltApiError` (no secrets; safe for tests). |
| `lib/fulfill.ts` | Paid checkout → keys, exactly once. The core of the app. Covered by `test/fulfill.test.ts`. |
| `lib/store/*` | `OrderStore` interface + file and memory implementations. Swap for a database in production. |
| `lib/hooks.ts` | `onDelivered` (send the key by email) and `onFailed` (alert the seller). |
| `lib/order-status.ts` | Read-only buyer status for `/success` and `/api/order`. |
| `app/api/checkout` | Creates a Stripe Checkout Session; price comes from `brand.config.ts`, never from the browser. |
| `app/api/stripe-webhook` | Verifies the signature and calls `fulfillPaidCheckout`. |
| `content/*.md` | Terms, privacy, FAQ (rendered at `/terms`, `/privacy`, `/faq`) and internal support replies. |

## Partner API essentials

- Base `https://api.revolt.ly/v1/partner`, header `Authorization: Bearer rvk_…`, JSON, money in USD cents.
- `GET /catalog` (retail prices: what the partner pays), `GET /me` (balance, limits), `POST /keys`
  `{ plan, quantity?, customerRef? }` (needs `Idempotency-Key`), `GET /keys/:code`, `GET /orders/:id`,
  `POST /keys/:code/void` (unredeemed, ≤7 days), `POST /keys/:code/extend`.
- Errors: `{ "error": { "code", "message", "details"? } }`. Codes are typed in `lib/revolt-types.ts`.
- Limits: 120 requests/min, 20 purchases/min, plus a daily spend cap per partner.
- Test mode (`rvk_test_`) returns `TEST_…` keys that never activate and costs nothing.
- Revolt Pay (Revolt-hosted checkout) is **not available yet**. Don't build against `/pay/...` URLs.

## Working on this repo

- `npm run dev`: local server. In another terminal, `stripe listen --forward-to localhost:3000/api/stripe-webhook`.
- `npm test`: idempotency and client tests (mocked Revolt; no network). Run after every change to
  `lib/fulfill.ts`, `lib/revolt.ts` or `lib/store/*`.
- `npm run typecheck` and `npm run build` must pass before you finish.
- `npm run check-prices`: warns when a sale price is below Revolt retail.
- Keep dependencies minimal (next, react, stripe, zod). No UI kits.
- Don't log key codes, emails or full order records. Log session ids and Revolt order ids.

## Deploying

Any Node 20+ host works.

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

# Canned support replies

Internal, not published on the site. Copy, fill the [BRACKETS], send. Replace {{BRAND_NAME}} etc. with your details.

You own support for your customers: Revolt doesn't answer your buyers. Look up any key you sold with
`GET /v1/partner/keys/<code>` (status, plan, activation and expiry dates, platform) or in the Revolt partner
dashboard before replying. Never ask a buyer for their school password.

---

## Key not working

> Hi [name], sorry about that. Let's sort it out.
>
> 1. Copy the key again from your purchase page and paste it with no spaces before or after.
> 2. Make sure the script is enabled in Tampermonkey and reload your course page.
> 3. If it still says invalid, reply with your key and a screenshot of the message.
>
> [If you looked it up: I checked your key and it is **[active / unredeemed / expired on DATE]**.]
>
> Thanks, {{BRAND_NAME}} support

Notes for you:
- `unredeemed`: the buyer hasn't activated it yet; walk them through install.
- `expired`: point them to renewal (below).
- `revoked`: the key was voided or disabled; check your order history before replying.
- Codes starting with `TEST_` came from test mode and never work: the store was in test mode. Issue a live key.

## Refund request

> Hi [name], thanks for reaching out. Refunds are handled by {{BRAND_NAME}} directly.
>
> [Unused key, within {{REFUND_WINDOW_DAYS}} days:] Your key hasn't been activated, so I've refunded your payment of [amount]. It usually shows up in 5-10 business days. The key has been disabled.
>
> [Activated key:] Your key was activated on [date], so under our terms ([SITE_URL]/terms) it isn't refundable. If something isn't working, tell me what you see and I'll help you get it running.
>
> Thanks, {{BRAND_NAME}} support

Notes for you:
- Refund in your Stripe dashboard. If the key is unredeemed and less than 7 days old, void it with
  `POST /v1/partner/keys/<code>/void` (with an Idempotency-Key) and Revolt returns the retail price to your balance.
- Activated keys can't be voided; the refund is on you.

## How to install

> Hi [name]! Installing takes about two minutes on a desktop browser:
>
> 1. Install Tampermonkey for your browser.
> 2. Chrome / Edge / Brave: turn on Developer mode in the extensions page (and "Allow user scripts" in Tampermonkey's details if you see it).
> 3. Install the script from our guide: [SITE_URL]/install
> 4. Open your course, reload, and paste your key when asked.
>
> Stuck on a step? Send me a screenshot and I'll help.
>
> Thanks, {{BRAND_NAME}} support

## Renewal

> Hi [name], your key [expires / expired] on [date]. To keep going, grab a new key at [SITE_URL]; activate it once your current one ends [or: and paste it in the script's key settings].
>
> [Optional: here's a code for [X]% off your renewal: [CODE].]
>
> Thanks, {{BRAND_NAME}} support

## Payment went through but no key

> Hi [name], your payment came through and your key is being prepared. You can see it on your purchase page as soon as it's ready: [success link from Stripe receipt]. I'll reply here as well once it's there. Sorry for the wait!

Notes for you: this happens when fulfillment failed (low prepaid balance, daily cap, or the API was down). Check your
server logs for `ACTION NEEDED`, top up at revolt.ly/dashboard/partner if needed, then resend the event from
Stripe (Developers → Events → the `checkout.session.completed` event → Resend), or wait for Stripe's automatic retry.

# Hardal Analytics — Google Tag Manager web template

Official Google Tag Manager (web container) template for [Hardal](https://usehardal.com): privacy-first, first-party analytics. It loads the Hardal tracker, sends every Hardal standard ecommerce and lead event from your GA4 dataLayer, and follows Google Consent Mode v2.

> **Status: pre-release.** This template is not in the Community Template Gallery yet. Until it is, import `template.tpl` by hand: in GTM, **Templates → Tag Templates → New → ⋮ → Import**. It also needs a `tracker.js` update (reading `window.__hardalConfig`) that is not live yet; until then the Configuration tag loads the script but the tracker does not start.

## How it works

- **Script host:** `tracker.js` always loads from `https://analytics.usehardal.com/tracker.js` (the template's only `inject_script` permission is `https://analytics.usehardal.com/*`). This URL is set once, in the `TRACKER_URL` constant of `template.tpl`.
- **Data stays first-party:** events go to *your* tracking domain (for example `https://analytics.example.com/collect/`), not to the script host.
- **No IDs in URLs:** the Configuration tag writes `window.__hardalConfig` (tenant ID, source ID, tracking domain, collect path, auto-track, SPA, initial consent) before it injects the script.
- **Queue before load:** Event, Identify and Consent update tags that fire before `tracker.js` has loaded are held in template storage (FIFO, at most 100 calls) and sent as soon as it loads. A 101st call is dropped with a debug warning.

## Setup

1. Import `template.tpl` (or add **Hardal Analytics** from the Community Template Gallery).
2. **Configuration tag** — Tag type *Configuration*, trigger **All Pages** (or *Consent Initialization – All Pages* only if your CMP sets Consent Mode defaults there first).
   - Tenant ID and Source ID from Hardal Setup.
   - Tracking domain: your first-party Hardal domain, `https://…`.
   - Automatic tracking (page_view, scroll depth, outbound clicks) and Single-page app tracking are on by default. With SPA tracking on, do **not** add a History Change page_view tag.
   - Internal domains for outbound-click classification are set on the source in Hardal, not in GTM.
3. **Event tags** — Tag type *Event*, triggers on your GA4 ecommerce events (`view_item`, `add_to_cart`, `purchase` …).
   - *GA4 ecommerce from the dataLayer* (default): zero mapping; reads the current push's `ecommerce` object and event name.
   - *Variable*: a variable that returns a GA4-shaped ecommerce object (Shopify custom pixels, CMS setups).
   - *Standard event form*: pick a Hardal standard event and fill only its documented fields.
   - *Custom event*: a snake_case name that is not a standard event name.
   - Value must be a non-negative decimal and Currency a 3-letter ISO 4217 code (sent uppercased). Values coming from variables are re-checked when the tag fires; invalid ones are dropped with a debug warning.
   - The same tag firing twice for one `gtm.uniqueEventId` is sent once.
4. **Identify tag** (optional) — fire after login or sign-up. Runs **only when consent is granted**. Never use an email address as the User ID. Traits: email, phone, firstName, lastName, birthday, gender, city, state, zip, country.
5. **Consent update tag** (optional) — for a CMP callback trigger: *From Consent Mode*, *granted*, *denied* or a variable.

Supported standard events: `view_item`, `view_item_list`, `select_item`, `view_promotion`, `select_promotion`, `search`, `add_to_cart`, `remove_from_cart`, `add_to_wishlist`, `view_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `purchase`, `refund`, `generate_lead`, `sign_up`, `login`, `share`, `subscribe`, `trial_start`. Items are mapped to the [Hardal Item object](https://docs.usehardal.com/setup/events/standard-events#item-object); unknown GA4 item fields pass through unless you turn that off.

## Consent (read this)

With *Google Consent Mode v2* the tag reads `analytics_storage` when the Configuration tag fires and calls `hrd.consent('granted' | 'denied')` on every later change. *Denied* still measures anonymously (no identity, no identity cookie); *granted* enables identity.

> **Caveat — consent can read as granted when it is not.**
> 1. Google reports a consent type that was **never set as granted**. Your CMP must set Consent Mode **defaults before** the Hardal Configuration tag fires.
> 2. If a tag has **"always fire"** (no consent checks) enabled, `isConsentGranted` always returns `true`. **Never use "always fire" on Hardal tags.**
>
> Use Preview with *Debug logging* on: the console shows the consent value the tag read.

Other consent sources: *Custom variable* (for CMPs without Consent Mode; returns granted / denied / true / false) and *Site manages consent* (your code calls `hrd.consent`; the template never does). For "no tracking before consent", use GTM's built-in *Additional consent checks* on the Configuration tag.

## Identify and hashing

- The Identify tag calls `hrd.identify(userId, traits)` only when consent is **granted**. With *Google Consent Mode v2* it reads `analytics_storage` when it fires; with *Custom variable* it uses the latest value from the Configuration or Consent update tag; with *Site manages consent* it asks `hrd.consentStatus()`. If consent is denied or unknown, it logs a debug line and sends nothing.
- Fire it **after** the Configuration tag (for example on a login or sign-up trigger, or with tag sequencing).
- Traits are sent as entered (no hashing in the browser), over HTTPS to your first-party tracking domain. Hardal formats and SHA-256 hashes email and phone itself for each ad destination (Meta, TikTok, Google), so send raw values for the best match rates.

## Debugging

Turn on *Debug logging*: messages appear in the browser console in GTM Preview only (the logging permission is limited to debug).

## Dedup with server-side GTM

Hardal does not deduplicate browser and server copies of one event yet. Send each event through **one route** only (for example purchase via the sGTM tag, everything else here).

## Permissions

| Permission | Scope |
| --- | --- |
| Injects scripts | `https://analytics.usehardal.com/*` |
| Accesses global variables | write `__hardalConfig`; read `hrd`; execute `hrd.track`, `hrd.identify`, `hrd.consent`, `hrd.consentStatus` |
| Reads data layer | `ecommerce`, `event`, `gtm.uniqueEventId`, `search_term`, `method`, `lead_id`, `lead_source`, `content_type`, `item_id`, `list_name`, `list_id`, `plan`, `trial_days` |
| Accesses consent state | read `analytics_storage` |
| Accesses template storage | queue and settings for this page |
| Logs to console | debug only |

No cookies, pixels or HTTP requests are made by the template; `tracker.js` sends the data.

## Development

- `template.tpl` is the template; `metadata.yaml` is the Gallery metadata. Its `sha` is a placeholder (`REPLACE_WITH_RELEASE_COMMIT_SHA`) until the first release commit on `main` exists.
- The unit tests live in the template's `___TESTS___` section, so they also run in GTM's template editor (**Tests** tab).
- CI (`validate / checks`) runs `.github/scripts/validate.mjs` on every pull request and on pushes to `main`: it checks the template sections, JSON, YAML, JavaScript syntax, sandbox restrictions, permissions and `metadata.yaml`, then runs every W-1..W-9 test case. Run it locally with:

```sh
npm install --no-save --no-package-lock --prefix .github/scripts js-yaml@4.1.0
node .github/scripts/validate.mjs
```

- Changes reach `main` only through a reviewed pull request from a branch named after its Linear issue (`feature/dev-1234` or `bug/dev-1234`).

## License

Apache 2.0 — see [LICENSE](LICENSE).

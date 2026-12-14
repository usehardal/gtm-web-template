<p align="center">
  <a href="https://usehardal.com/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://imge.usehardal.com/cdn/logo/new/svg/hnav0hronsb1fttdnmph.svg?raw=1">
      <source media="(prefers-color-scheme: light)" srcset="https://imge.usehardal.com/cdn/logo/new/svg/ptlior6hfvknmblekenh.svg?raw=1">
      <img src="https://imge.usehardal.com/cdn/logo/new/svg/ptlior6hfvknmblekenh.svg?raw=1" alt="Hardal" width="180">
    </picture>
  </a>
</p>

# Hardal Analytics — Google Tag Manager web template

Official Google Tag Manager (web container) template for [Hardal](https://usehardal.com): privacy-first, first-party analytics. It loads the Hardal tracker, sends every Hardal standard ecommerce and lead event from your GA4 dataLayer, and follows Google Consent Mode v2.

> **Status: pre-release.** This template requires a `tracker.js` update that reads `window.__hardalConfig`. That update is not live yet. Until the template is in the Community Template Gallery, import `template.tpl` in GTM via **Templates → Tag Templates → New → ⋮ → Import**. Configuration fails if `tracker.js` loads without initializing `window.hrd`.

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

## How it works

- **Script host:** The template can inject only `https://analytics.usehardal.com/tracker.js`.
- **Data stays first-party:** events go to *your* tracking domain (for example `https://analytics.example.com/collect/`), not to the script host.
- **No IDs in URLs:** the Configuration tag writes `window.__hardalConfig` (tenant ID, source ID, tracking domain, collect path, auto-track, SPA, initial consent) before it injects the script.
- **Queue before load:** Up to 100 Event and Identify calls wait in page storage. Tag success while queued means the call was accepted. If initialization fails, calls stay queued until successful initialization or page unload. The latest pending consent is stored separately.

## Setup

**Remove any existing Hardal snippet** before enabling Configuration so two trackers don’t run.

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

For lead events, pass an array of lead objects in `ecommerce.leads` on the current dataLayer message or in the ecommerce variable. The tag fails if both `items` and `leads` are non-empty arrays.

Supported standard events: `view_item`, `view_item_list`, `select_item`, `view_promotion`, `select_promotion`, `search`, `add_to_cart`, `remove_from_cart`, `add_to_wishlist`, `view_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `purchase`, `refund`, `generate_lead`, `sign_up`, `login`, `share`, `subscribe`, `trial_start`. Items are mapped to the [Hardal Item object](https://docs.usehardal.com/setup/events/standard-events#item-object); unknown GA4 item fields pass through unless you turn that off.

## Consent (read this)

With *Google Consent Mode v2* the tag reads `analytics_storage` when the Configuration tag fires and calls `hrd.consent('granted' | 'denied')` on every later change. *Denied* still measures anonymously (no identity, no identity cookie); *granted* enables identity.

> **Caveat — consent can read as granted when it is not.**
> 1. Google reports a consent type that was **never set as granted**. Your CMP must set Consent Mode **defaults before** the Hardal Configuration tag fires.
> 2. If a tag has **"always fire"** (no consent checks) enabled, `isConsentGranted` always returns `true`. **Never use "always fire" on Hardal tags.**
>
> Use Preview with *Debug logging* on: the console shows the consent value the tag read.

Other consent sources: *Custom variable* (for CMPs without Consent Mode; returns `granted`, `denied`, or a boolean `true` or `false`) and *Site manages consent* (your code calls `hrd.consent`; the template never does). For "no tracking before consent", use GTM's built-in *Additional consent checks* on the Configuration tag.

Without a decision, Configuration omits `consent` and the tracker starts with unknown consent. A change during loading updates the startup settings before automatic tracking begins. Repeating Configuration with a decision updates the running tracker. Identify checks consent again before replaying queued calls.

## Identify and hashing

- The Identify tag calls `hrd.identify(userId, traits)` only when consent is **granted**. With *Google Consent Mode v2* it reads `analytics_storage` when it fires; with *Custom variable* it uses the latest value from the Configuration or Consent update tag; with *Site manages consent* it asks `hrd.consentStatus()`. If consent is denied or unknown, it logs a debug line and sends nothing.
- Fire it **after** the Configuration tag (for example on a login or sign-up trigger, or with tag sequencing).
- Traits are sent as entered (no hashing in the browser), over HTTPS to your first-party tracking domain. Hardal formats and SHA-256 hashes email and phone itself for each ad destination (Meta, TikTok, Google), so send raw values for the best match rates.

## Known limitations

- Lead objects are sent as provided. Keep personal data out of leads unless consent is granted.
- The editor checks UUID format. The template does not check UUID versions at runtime or validate every domain and path supplied by variables.
- Use the documented field names. Alternative spellings are not mapped.
- The duplicate-event list grows for the life of the page. Once 100 calls are waiting, extra calls are dropped with a debug message only.
- If tracker initialization fails, the template does not automatically retry.
- A running tracker accepts only granted or denied updates. If a decision becomes unavailable, Identify stops, but the tracker keeps its last decision. Send an explicit denial to revoke consent.

## Debugging

Turn on *Debug logging*: messages appear in the browser console in GTM Preview only (the logging permission is limited to debug).

## Dedup with server-side GTM

Hardal does not deduplicate browser and server copies of one event yet. Send each event through **one route** only (for example purchase via the sGTM tag, everything else here).

## Permissions

| Permission | Scope |
| --- | --- |
| Injects scripts | `https://analytics.usehardal.com/tracker.js` |
| Accesses global variables | read and write `__hardalConfig`; read `hrd` and `dataLayer`; execute `hrd.track`, `hrd.identify`, `hrd.consent`, `hrd.consentStatus` |
| Reads data layer | `eventModel`, `event`, `gtm.uniqueEventId` |
| Accesses consent state | read `analytics_storage` |
| Accesses template storage | queue and settings for this page |
| Logs to console | debug only |

No cookies, pixels or HTTP requests are made by the template; `tracker.js` sends the data.

## Development

- `template.tpl` is the template; `metadata.yaml` is the Gallery metadata. Its `sha` is a placeholder (`REPLACE_WITH_RELEASE_COMMIT_SHA`) until the first release commit on `main` exists.
- The unit tests live in the template's `___TESTS___` section, so they also run in GTM's template editor (**Tests** tab).
- CI (`validate / checks`) runs `.github/scripts/validate.mjs` on every pull request and on pushes to `main`: it checks the template sections, JSON, YAML, JavaScript syntax, sandbox restrictions, permissions and `metadata.yaml`, then runs every W-1..W-19 test case. Run it locally with:

```sh
npm install --no-save --no-package-lock --prefix .github/scripts js-yaml@4.1.0
node .github/scripts/validate.mjs
```

- Changes reach `main` only through a reviewed pull request from a work branch.

## License

Apache 2.0 — see [LICENSE](LICENSE).

## Links

- [Hardal documentation](https://docs.usehardal.com)
- [Hardal website](https://usehardal.com)
- [Report an issue](https://github.com/usehardal/gtm-web-template/issues)

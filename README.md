<p align="center">
  <a href="https://hardal.ai/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://imge.usehardal.com/cdn/logo/new/svg/hnav0hronsb1fttdnmph.svg?raw=1">
      <source media="(prefers-color-scheme: light)" srcset="https://imge.usehardal.com/cdn/logo/new/svg/ptlior6hfvknmblekenh.svg?raw=1">
      <img src="https://imge.usehardal.com/cdn/logo/new/svg/ptlior6hfvknmblekenh.svg?raw=1" alt="Hardal" width="180">
    </picture>
  </a>
</p>

# Hardal — Google Tag Manager web template

Official Google Tag Manager (web container) template for [Hardal](https://hardal.ai). It sends your website events to Hardal, so you can query and analyze your first-party data across web and mobile. It loads the Hardal tracker, sends supported ecommerce and lead events from your dataLayer, and supports Google Consent Mode v2.

> Until the template is listed in the Community Template Gallery, import `template.tpl` in GTM via **Templates → Tag Templates → New → ⋮ → Import**.

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

## How it works

- **Script host:** The template can inject only `https://analytics.usehardal.com/tracker.js`.
- **Tracking URL:** events go to `https://analytics.usehardal.com/collect/` by default, or to your custom tracking URL from Hardal Setup (for example `https://analytics.example.com/collect/`).
- **No IDs in URLs:** the Base tag writes `window.__hardalConfig` (tenant ID, source ID, tracking URL, collect path `/collect/`, automatic tracking, SPA support) before it injects the script.
- **Queue before load:** Up to 100 Event and Identify calls wait in page storage. Tag success while queued means the call was accepted. If initialization fails, calls stay queued until successful initialization or page unload. The latest pending consent is stored separately.

## Setup

**Remove any existing Hardal snippet** before enabling the Base tag so two trackers don’t run.

1. Import `template.tpl` (or add **Hardal** from the Community Template Gallery).
2. **Base tag** — Tag type *Base*, trigger **All Pages**.
   - Source ID and Tenant ID from the [Hardal Setup page](https://app.hardal.ai/setup).
   - Tracking URL: keep the default `https://analytics.usehardal.com`, or enter your custom tracking URL from Hardal Setup. An empty field uses the default.
   - Under **Advanced**, Automatic tracking (page views, scroll depth, outbound link clicks) and Enable SPA support are on by default. With SPA support on, do **not** add a History Change page_view tag.
   - Internal domains for outbound-click classification are set on the source in Hardal, not in GTM.
3. **Event tags** — Tag type *Event*, triggers on your dataLayer events (`view_item`, `add_to_cart`, `purchase` …).
   - *dataLayer* (default): zero mapping; reads the current push's `ecommerce` object and event name. Top-level `value` and `currency` (lead events such as `generate_lead`) are read too; values inside `ecommerce` win. *Rename* sends it under another event name.
   - *Variable*: a variable that returns an ecommerce object in the dataLayer shape (Shopify custom pixels, CMS setups).
   - *Choose an event*: pick a Hardal standard event and fill only its documented fields.
   - *Custom event*: a lowercase name with underscores that is not a standard event name.
   - *Event parameters* add extra fields or replace a value the event already has.
   - Value must be a non-negative decimal and Currency a 3-letter ISO 4217 code (sent uppercased). Values coming from variables are re-checked when the tag fires; invalid ones are dropped with a debug warning.
   - Tags with the same event name and `gtm.uniqueEventId` send only once.
4. **Consent tag** — fire on your consent tool’s (CMP’s) consent-ready and consent-update triggers. Avoid **All Pages** because Google reports unset consent as granted.
5. **Identify tag** (optional) — fire after login or sign-up. Runs **only after a Consent tag grants consent**. Use a User ID that never changes for the user, like a customer ID or email. User data fields: email, phone, firstName, lastName, birthday, gender, city, state, zip, country.

For lead events, pass an array of lead objects in `ecommerce.leads` on the current dataLayer message or in the ecommerce variable. For supported events, the tag fails if both `items` and `leads` are non-empty arrays.

Supported standard events: `view_item`, `view_item_list`, `select_item`, `view_promotion`, `select_promotion`, `search`, `add_to_cart`, `remove_from_cart`, `add_to_wishlist`, `view_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `purchase`, `generate_lead`, `sign_up`, `login`, `share`, `subscribe`, `trial_start`. Items are mapped to the [Hardal Item object](https://docs.usehardal.com/setup/events/standard-events#item-object); unknown item fields (like `affiliation`) pass through unless you turn off *Keep extra product fields* under **Advanced**.

Version 1 does not support `refund`. The tag skips it from any source, including saved tags, and reports success. Turn on Debug Mode to see the skip in GTM Preview.

## Consent (read this)

Consent starts unknown. If a Consent tag fires before the tracker loads, the latest decision is included in its startup settings. Events still send while consent is unknown or denied. GTM’s *Additional consent checks* run when the Base tag fires. If blocked, the Base tag won’t fire automatically on a later grant. Queued events wait for initialization and are lost on page unload.

Existing Base tags ignore saved Consent source settings.

Only the **Consent** tag sets consent. Choose *From Google Consent Mode* to read Google’s `analytics_storage` state when the tag fires, choose *Granted* or *Denied* directly, or use *From a variable* with `granted`, `denied` or a boolean (`true` or `false`). The string `false` also denies consent. Missing or unrecognized values leave consent unchanged and log a debug message. Send an explicit denial to revoke consent.

If an existing Consent tag uses a variable directly in *Consent*, select *From a variable* and move it to *Consent variable*.

## Identify and hashing

- Identify calls `hrd.identify(userId, traits)` with the User data only if the latest valid Consent tag on this page granted consent. It checks again before replaying queued calls. If consent is denied or unknown, it logs a debug message and sends nothing.
- Fire it **after** the Base tag (for example on a login or sign-up trigger, or with tag sequencing).
- User data is sent as entered (no hashing in the browser), over HTTPS to your tracking URL. Hardal formats and SHA-256 hashes email and phone itself for each ad destination (Meta, TikTok, Google), so send raw values for the best match rates.

## Known limitations

- Lead objects are sent as provided. Keep personal data out of leads unless consent is granted.
- The editor checks UUID format. The template does not check UUID versions at runtime or validate every domain and path supplied by variables.
- Use the documented field names. Alternative spellings are not mapped.
- The duplicate-event list grows for the life of the page. Once 100 calls are waiting, extra calls are dropped with a debug message only.
- If tracker initialization fails, the template does not automatically retry.
- Google reports unset `analytics_storage` as granted. Fire the Consent tag only once your CMP has set consent. Avoid “always fire” on the Consent tag because it makes `isConsentGranted` return true.

## Debugging

Turn on *Debug Mode* under **Advanced**: messages appear in the browser console in GTM Preview only (the logging permission is limited to debug).

## Dedup with server-side GTM

Hardal does not deduplicate browser and server copies of one event yet. Send each event through **one route** only (for example purchase via the sGTM tag, everything else here).

## Permissions

| Permission | Scope |
| --- | --- |
| Injects scripts | `https://analytics.usehardal.com/tracker.js` |
| Accesses global variables | read and write `__hardalConfig`; read `hrd` and `dataLayer`; execute `hrd.track`, `hrd.identify`, `hrd.consent` |
| Reads data layer | `eventModel`, `event`, `gtm.uniqueEventId` |
| Accesses consent state | read `analytics_storage` |
| Accesses template storage | queue, latest consent and settings for this page |
| Logs to console | debug only |

No cookies, pixels or HTTP requests are made by the template; `tracker.js` sends the data.

## Development

- `template.tpl` is the template; `metadata.yaml` is the Gallery metadata. Its `versions` list names the released commits, newest first; the Gallery publishes the commit in the top entry.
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
- [Hardal website](https://hardal.ai)
- [Report an issue](https://github.com/usehardal/gtm-web-template/issues)

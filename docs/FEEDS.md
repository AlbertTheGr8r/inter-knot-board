# Feeds, CORS, and backends

This page is the contract for how Inter-Knot Board will fetch feeds. It is
deliberately blunt about the browser constraint so the project does not promise
something a static site cannot deliver.

## The constraint

A page served from `https://albertthegr8r.github.io` can only read a cross-origin
feed response when that feed sends an `Access-Control-Allow-Origin` header that
allows the page's origin. Many feeds do; many do not. No client-side code can
change that, and GitHub Pages cannot proxy the request.

Therefore:

- **Direct fetch is the default.** It is the only mode that needs zero setup.
- **No public CORS proxy is shipped or recommended.** A public proxy sees every
  URL and every article you read, and can disappear at any time.
- **A per-site CORS unblocker is the supported escape hatch** for feeds that
  block CORS.
- **FreshRSS/Miniflux are the supported sync backends.** We consume their APIs
  rather than building another aggregator.

## Modes

| Mode       | What it does                                                                   | Setup                                                   | Status |
| ---------- | ------------------------------------------------------------------------------ | ------------------------------------------------------- | ------ |
| `direct`   | `fetch(feedUrl, { mode: "cors" })` in the browser.                             | None.                                                   | v0.2.0 |
| `freshrss` | Uses FreshRSS's Google Reader API for subscriptions, articles, and read state. | FreshRSS with API access enabled; API password.         | v0.4.0 |
| `miniflux` | Uses the Miniflux REST API.                                                    | Miniflux instance and API token; CORS or reverse proxy. | v0.4.0 |
| `lemmy`    | Uses Lemmy's native community/user RSS feeds through the direct transport.     | None beyond the feed URL.                               | v0.7.0 |

Transport selection is explicit. If a direct fetch fails, the app explains the
failure and the Sources row keeps the exact error; it never silently reroutes a
feed through a third party. Reader backends are planned for v0.4.0. Folder
management is deferred until then, when imported categories need a review and
conflict flow.

The practical consequence: only feeds that send `Access-Control-Allow-Origin`
load on the public Pages build. In a typical FreshRSS export that is a minority
of sources, and YouTube's Atom feed is not among them.

## Direct fetch rules

- **HTTPS only.** An HTTPS page cannot fetch an `http://` feed (mixed content).
- **No credentials.** `credentials: "omit"`, no cookies, no `Authorization`
  header to the feed origin.
- **Time and size limits.** 10 s timeout; abort after 5 MB; check
  `Content-Type` against XML, RSS/Atom, or JSON Feed types.
- **Redirects.** The browser follows redirects; the final URL must still be
  HTTPS on an HTTPS page. The app cannot inspect intermediate hops from a
  cross-origin response, which is one reason a reader backend matters.
- **User agent.** The browser's default user agent is used. The app does not
  spoof a reader or crawler identity.
- **Response encoding.** `charset` from `Content-Type` is honored when the
  browser can decode it; UTF-8 is the fallback.
- **Errors are classified.** CORS/network, timeout, HTTP status, unsupported
  content type, too large, parse failure, empty feed. The UI shows the class and
  the next step, not a generic "failed".

## Add-feed flow

1. Normalize the input (trim, add `https://` when missing, reject non-HTTP(S),
   reject embedded credentials).
2. Fetch through the direct transport with the limits above.
3. Parse and normalize into articles. Reject empty or malformed feeds with a
   specific message.
4. Store feed metadata: title, site URL, feed URL, colour, folder, added time,
   last fetch, last error.
5. Fetch once so the board is populated immediately. On later page loads, only
   feeds older than the 15-minute cache interval refresh automatically; after
   that, refresh is manual.

Add-feed discovery from an HTML page (`<link rel="alternate">`) is deferred to
v0.5.0. A URL that returns HTML is stored as a failed feed so the user can see
what happened and remove it.

## Icons and avatars

Deliberate source- and platform-specific behavior is indexed in
[EXCEPTIONS.md](EXCEPTIONS.md).

Feed icons are best-effort. The app reads the formats that publish one, probes
the image, and keeps a quality gate rather than trusting the URL:

| Source           | Field                      | Notes                                                |
| ---------------- | -------------------------- | ---------------------------------------------------- |
| RSS 2.0          | `<channel><image><url>`    | Often a banner or wordmark, not an avatar.           |
| Atom             | `<icon>` then `<logo>`     | `icon` should be 1:1; `logo` is specified as 2:1.    |
| WebFeeds         | `webfeeds:icon`            | 96×96 recommended; Mastodon uses it for avatars.     |
| iTunes / podcast | `<itunes:image href>`      | Large square artwork.                                |
| JSON Feed        | `icon`, then `favicon`     | Square, 512px / at least 64px in the spec.           |
| JSON Feed        | `authors[].avatar`         | The only explicit per-author avatar.                 |
| YouTube          | feed URL                   | 144px gstatic platform icon; not the channel avatar. |
| Fallback         | site origin `/favicon.ico` | Usually 16–32px; often the platform's own mark.      |

The probe accepts declared images at least 32×32. Favicons are allowed down to
16×16 because some platforms expose nothing larger; they can look soft at card
sizes. Both must have an aspect ratio between 0.8 and 1.25, which rejects the
NYT-style 250×40 wordmark, Medium banners, and 16px wordmarks. If nothing
passes, the existing coloured initials remain. An explicit JSON Feed author
avatar wins on cards and the post header; otherwise the feed icon is used.

YouTube feeds are detected from `youtube.com/feeds/videos.xml` and use
`https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png`,
the stable 144px icon from YouTube's manifest. That is the YouTube platform
mark, so every YouTube feed shares it; the channel avatar is not in the feed.
Use a custom source avatar or a reader backend for the real channel image.

Icon rules are versioned. A feed whose stored icon predates the current rules,
or that has a custom image, offers **Reset to feed icon**. Reset is
transactional: it refetches the feed and re-probes the stored icon, then
replaces the current avatar only when discovery returns a usable icon. That is
how older feeds pick up the YouTube override and the 16px favicon floor without
a special case in the display layer. A failed fetch or a probe that finds
nothing keeps the current avatar, shows the exact error or outcome, and leaves
Reset available. A normal refresh that leaves the feed with no icon at all
leaves the stored rules version alone, so Reset can still retry after the site
adds artwork. A stored icon is probed on refresh; if it no longer loads, it is
dropped and the version stays stale so Reset can rediscover a replacement. A
normal refresh also skips discovery while a custom avatar owns the display;
Reset re-discovers on demand. An
avatar chosen while the reset is running wins over the reset. Success is
announced after discovery finishes, not when the feed body parses.

This is not full favicon discovery. A static page cannot read the site's HTML
cross-origin, so it cannot honour `<link rel="icon">` or `apple-touch-icon`. The
browser path is limited to the feed metadata and a root `/favicon.ico` guess.
When the v0.4.0 adapters land, they can take icons from FreshRSS or Miniflux's
server-side HTML discovery; the static app stays on feed metadata and the root
`/favicon.ico` guess. No third-party favicon service is used: that would add a
tracking request and a hosted dependency.

Feed icons load directly from the feed's origin, like post images, with
`referrerpolicy="no-referrer"`. A reader can override any source with an
uploaded image (center-cropped to 128px WebP) or an image URL. A CORS-enabled
link is fetched and decoded once and compressed locally. A host that blocks
CORS, fails the fetch, or serves an image that cannot be re-encoded (SVG or
undecodable) is validated with one image probe and keeps its URL when it
renders. A response over 8 MB or an image beyond the decode dimension limit is
rejected instead of probed. HTTP links are rejected on HTTPS pages.
A custom avatar is reported saved only after IndexedDB accepts the feed record,
and pending work is discarded when its editor closes or switches. The local
profile photo is separate, stored only in this browser, and never uploaded.

## CORS unblockers (optional)

Some feeds, including YouTube's own Atom feeds, never send
`Access-Control-Allow-Origin`, so a browser page cannot read them. A per-site
CORS unblocker — a browser extension that rewrites the response headers for one
site at a time — makes those feeds readable without a server. The app keeps one
accepted result per page load, retries an unknown answer, and pairs two
CORS-hostile targets (`example.com`, `example.org`) with a CORS-enabled control
request (`api.github.com`). Reload after enabling it.

- Scope: approve the Board site, not the feed's site. The Board makes the
  cross-origin request; enabling only the feed's origin does nothing. Enabling
  the Board origin lets the extension rewrite cross-origin responses for every
  host that page fetches, while other sites keep the browser's normal rules.
- Trust: the extension can read cross-origin responses for the sites you enable.
  Treat it like any extension with page access.
- Limits: it changes what this origin may read, not what the server allows, and
  it does not help on mobile browsers.
- Optional: feeds that send CORS headers keep working without it.
- One current open-source option: [CORS Unblocker by
  HomieLab](https://github.com/homielab/browser-extension-cors-unblocker) (MIT).
  The app has no dependency on it; if it disappears, the guidance still reads
  correctly and direct feeds are unaffected.

## Direct-mode coverage

| Source                                   | Direct                                   | With a CORS unblocker | v0.4 backend |
| ---------------------------------------- | ---------------------------------------- | --------------------- | ------------ |
| Feed sends `Access-Control-Allow-Origin` | Yes                                      | Yes                   | Yes          |
| Feed has no CORS, no login or bot wall   | No                                       | Yes                   | Yes          |
| Anti-bot, Cloudflare, or an IP quota     | No                                       | Unreliable            | Partial      |
| No feed; HTML only                       | No                                       | No                    | FreshRSS     |
| Login or cookies                         | No                                       | No                    | Partial      |
| Paywall or DRM                           | No                                       | No                    | No           |
| RSSHub route                             | Only if the instance sets `ALLOW_ORIGIN` | Yes                   | Yes          |

`Partial` means a backend can sometimes fetch the source but does not bypass a
paywall, DRM, or every anti-bot wall. `FreshRSS` means only FreshRSS's HTML+XPath
feeds cover this; Miniflux needs a real feed URL.

RSSHub generates feeds for sites that do not publish one, but it rejects CORS by
default. A self-hosted instance can set `ALLOW_ORIGIN` to the Board origin;
otherwise the extension is required. Public instances are demo-grade and may be
rate-limited.

The shipped app runs no bundled local server and triggers no local-network
permission.

## FreshRSS

FreshRSS is the recommended sync backend if you want the same state on multiple
devices. Its Google Reader-compatible endpoint already sends
`Access-Control-Allow-Origin: *`, so a static page can call it directly.

Setup:

1. Enable **Allow API access** in FreshRSS administration → Authentication.
2. Set a dedicated **API password** in the user profile. Do not use the web
   login password.
3. Point the app at `https://your-host/api/greader.php`.

Useful endpoints:

```
POST /accounts/ClientLogin                 Email=...&Passwd=<api password>
GET  /reader/api/0/subscription/list       ?output=json
GET  /reader/api/0/stream/contents/reading-list?output=json
GET  /reader/api/0/unread-count            ?output=json
POST /reader/api/0/edit-tag                mark read / star
```

The first integration should be read-only: subscriptions, unread counts, and
article content. Marking read/starred can follow. Feed management stays in
FreshRSS; the app is the board UI, not a replacement admin panel.

## Miniflux

Miniflux exposes a REST API authenticated with `X-Auth-Token` (or HTTP Basic).
Recent releases support CORS; older deployments may need a reverse proxy that
adds the headers. Relevant endpoints:

```
GET /v1/me
GET /v1/feeds
GET /v1/entries?status=unread&limit=50
PUT /v1/entries            mark read
```

Treat the API token like a password. Because CORS support varies by version, the
app should show a clear "this instance did not allow the request" error and link
to the reverse-proxy note instead of falling back to a third-party proxy.

## Lemmy

Lemmy publishes native RSS for communities, users, local timelines, and the
federated timeline. Those are ordinary feeds and reuse the direct transport.
Read-only scope and the comment caveat are documented in [LEMMY.md](LEMMY.md).

## OPML

OPML import ships in v0.2.0:

- Flatten nested outlines; preserve folder names on each feed for a later pass.
- Deduplicate by normalized feed URL, including duplicates inside one file.
- Skip `HTML+XPath` and other non-feed outline types with a count.
- Report imported, duplicates, skipped, invalid, loaded, and failed feeds.
- Fetch each imported feed once so the Sources list shows real status.

OPML export is deferred. An OPML file can contain private feed URLs. It is read
locally, never uploaded, and never committed to the repository.

## Failure UX

The board fails honestly:

- A feed with a CORS error keeps its last cached articles and shows the exact
  error on its Sources row.
- A feed that has never loaded appears in the feed manager with the error and a
  zero post count; it does not produce an empty card.
- The first-run board is empty, with a direct link to Sources. There is no demo
  content to confuse with a working feed.
- `Retry failed` and `Remove failed` act on every errored row at once.

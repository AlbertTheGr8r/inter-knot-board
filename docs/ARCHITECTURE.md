# Architecture

Inter-Knot Board is a static single-page app. There is no server component in the
repository, and the deployed site has no accounts, database, or API.

The design goal is narrow: make a feed reader that feels like a board of posts.
The engineering goal is equally narrow: keep the static build small enough to
read, and make the feed transport replaceable so an existing reader backend can
be added without rewriting the UI.

## Status

v0.3.0 ships the direct feed core, the post reader, the hardening pass, and the
CORS guidance.
`ik-app` loads feeds, cached articles, and private journal notes from IndexedDB,
refreshes stale feeds with the browser transport, and feeds the sections, Saved
collections, mindful timer, and pagination. The board starts empty; there is
no demo dataset.

The unreleased profile and feed icon work adds feed/source avatars and a local
profile.

Feed icons are discovered from feed metadata and a root `/favicon.ico` probe.
Declared artwork is gated to square-ish images at least 32px; favicons are
allowed down to 16px. YouTube feeds get a stable 144px platform icon from
gstatic because their feeds carry no channel avatar. The effective icon is
shared through a `feedAvatars` map so an avatar is not copied into every cached
article. Stored icons carry `Feed.iconVersion`; a mismatch (or a custom image)
makes Reset active. Reset refetches the feed, re-probes the stored icon, and
replaces the current avatar only when discovery returns a usable icon; a failed
fetch or empty discovery keeps the avatar and leaves Reset available. Readers
can override a source with an upload or image URL; uploads are center-cropped
to 128px WebP and stored on the feed, and CORS-enabled links are compressed the
same way. The avatar primitive uses the UI SDK's loading and fallback contract;
a CORS-enabled link is fetched and decoded once, while a blocked host or a
format that cannot be re-encoded falls back to one image probe. HTTP links are
rejected on HTTPS pages. Avatar and profile changes are reported saved only
after IndexedDB or `localStorage` accepts them, and in-flight work is discarded
when its editor closes or switches. A local profile name and photo (uploaded data URL or
validated remote URL) live in `localStorage`, and the same profile appears in
the topbar, Proxy header, and Journal notes.

Source-specific exceptions and their removal conditions are indexed in
[EXCEPTIONS.md](EXCEPTIONS.md).

The post dialog chooses two columns by default and a three-column layout when
comments or journal notes exist. Comments are not populated by RSS yet; the rail
is ready for read-only comment sources. Reader backends remain v0.4.0 work, and
the transport seam is kept so they can land without rewriting the parser or UI.
There is no local bridge: direct mode is CORS-only.

## Stack

| Layer      | Choice                                  | Why                                                                                    |
| ---------- | --------------------------------------- | -------------------------------------------------------------------------------------- |
| Build      | Vite + TypeScript                       | Fast static builds, relative asset paths, no runtime.                                  |
| Components | Lit 3, light DOM                        | Small reactive layer; global CSS and design tokens apply without shadow-boundary work. |
| Behaviors  | `@ui-sdk/web`                           | Unstyled Dialog/Tabs with focus management and ARIA. We own every pixel.               |
| Styling    | Handwritten CSS + tokens                | The UI is bespoke; utility classes would fight the chrome and poster art.              |
| Fonts      | Anton + Barlow + Barlow Condensed       | Self-hosted lookalikes; the game's fonts are proprietary and not shipped.              |
| Security   | DOMPurify + CSP meta                    | Feed HTML is untrusted; scripts, event handlers, and unsafe URLs are stripped.         |
| Storage    | IndexedDB (`idb-keyval`) + localStorage | Feed metadata and articles share a cache; preferences stay small.                      |

`@ui-sdk/web` is pinned to `0.1.0-beta.18`. It is beta software; each SDK element
is treated as an implementation detail behind our own `<ik-*>` component so it
can be replaced without touching the design layer.

## Component map

| Element            | Responsibility                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `<ik-app>`         | Owns feeds, cache, refresh, articles, journal, filters, read/saved state, timer.            |
| `<ik-topbar>`      | Refresh control, local profile, mindful cap chip, `Board`/`Saved`/`Sources`/`History`.      |
| `<ik-board>`       | Masonry layout, adaptive batch size, optional read-on-scroll observer.                      |
| `<ik-card>`        | One post: lead image or poster, clock/time badge, author avatar strip, tag, title, preview. |
| `<ik-poster>`      | Deterministic SVG/CSS poster for posts without a usable photo.                              |
| `<ik-post-dialog>` | Two/three-column reader; scrollable media, comments/journal rail, private notes.            |
| `<ik-sources>`     | Add feed, OPML import, per-feed status, avatar editor, retry/remove, source scope.          |
| `<ik-history>`     | Posts actually opened, not cards merely seen on the board.                                  |
| `<ik-proxy>`       | Inline local profile, mindful cap, appearance, read-on-scroll, transport notes.             |
| `<ui-tabs>`        | ARIA tab behavior and panel selection.                                                      |
| `<ui-dialog>`      | Top-layer modal, focus trap, Escape, focus return.                                          |

The board uses a shortest-column placement in `ik-board.ts`: cards are assigned
in feed order to the currently shortest column, which keeps each column
chronological while balancing height. `ResizeObserver` re-runs the layout when
the available width changes. Hidden tab panels measure `0px` and are relaid out
when shown.

## Sections and filters

The four top-level sections are **Board**, **Saved**, **Sources**, and
**History**. Board owns `All`, `Unread`, and `Read` plus an optional source
scope. Saved owns `All`, `Starred`, and `Journals` without a source scope;
`All` is the deduped union of starred and journaled posts. The popover opens
upward; the scope group is pinned at the bottom so it stays near the pointer
when the source list is long.

The Saved filter includes an info point explaining that journal entries are
stored only on this device.

Opening a post marks it read and adds an entry to History. Read-on-scroll, when
enabled, marks a card read after the whole card has been visible for 1.5 seconds;
it never adds to History. The unread scope disables auto-marking so the queue
stays intact.

## Mindful timer

The profile chip shows the current cap and a draining session bar instead of a
level and XP. Only active Board browsing drains the timer. The post dialog, the
Proxy sheet, other sections, a hidden tab, and an idle tab all pause it. Leaving
for more than five minutes recharges at one minute per minute away, up to the
cap. Changing the cap starts a fresh session. `Unlimited` is explicit and is
never the default. State is stored in `localStorage`; no network request is
involved.

## Data flow

```
feed URL / OPML file
   │
   ▼
transport (direct, CORS-only) ──► parser (RSS 2.0 / Atom / RDF / JSON Feed)
   │                                      │
   │  timeout, size cap, error classes    ▼
   │                                normalizer (IDs, dates, images, safe HTML,
   │                                tag, colours, reading time)
   │                                      │
   ▼                                      ▼
IndexedDB cache ◄────────────── ik-app ──► filtered, limited articles
   │                             │
   ├── feed metadata             ├──► ik-board ──► ik-card ──► image | poster
   ├── cached articles           ├──► ik-post-dialog ──► 2/3 columns
   ├── read/starred/opened       │      ├──► sanitized article + media scroll
   └── journal notes             │      └──► comments / private journal rail
                                 ├──► ik-history ──► openedAt entries
                                 ├──► ik-sources ──► add / import / refresh
                                 └──► ik-proxy ──► mindful timer / preferences
```

The transport is the only place that knows where bytes came from. The parser and
normalizer are pure functions so they can run in the browser, in tests, and in a
future Node-side feed checker. A successful refresh merges into the cache and
applies the separate reading-state record; a failed refresh keeps the previous
articles and stores the exact error on the feed.

```ts
export interface FeedResponse {
  body: string;
  contentType: string;
  finalUrl: string;
  fetchedAt: string;
}

export function fetchFeed(
  url: string,
  options?: { signal?: AbortSignal; timeoutMs?: number; maxBytes?: number },
): Promise<FeedResponse>;
```

Direct is the only implemented transport. A reader backend is opt-in and never
silently substituted for a failing direct request. The fetch
module returns the same `FeedResponse` shape those transports will use, so the
parser and normalizer do not change.

## Storage

- `localStorage`: mindful timer and cap, compact density, read-on-scroll
  preference, and the local profile name/avatar.
- IndexedDB key `ik.feeds.v1`: feed metadata, discovered icon and rules version,
  custom avatar, last fetch, last error.
- IndexedDB key `ik.articles.v1`: normalized articles, capped per feed. Saved and
  opened posts are retained beyond the cap.
- IndexedDB key `ik.reading.v1`: read IDs, starred IDs, and opened timestamps.
  Keeping this separate means a cache prune cannot erase reading state.
- IndexedDB key `ik.journal.v1`: private journal entries with article snapshots.
  The snapshot keeps a note readable if the article later leaves the cache.
- Secrets: API passwords/tokens belong in `sessionStorage` by default. Persisting
  them is an explicit opt-in with a warning; they are never written into URLs or
  logs. The app has no credentials to store.

## Rendering notes

- **Light DOM.** `IkElement.createRenderRoot()` returns `this`, so global tokens,
  grain, and UI SDK parts share one stylesheet. There is no shadow-root theming
  layer to maintain.
- **Masonry.** CSS columns are avoided because they break reading order. The
  board is a flex row of flex columns. The first two bands are seeded in feed
  order, then the rest of the cards balance toward the shortest column.
- **Columns.** The board targets a 310px card, caps a column at 370px, keeps
  cards above 285px, and allows up to eight columns on very wide displays.
  `columnCountForWidth()` keeps the layout and pagination in sync.
- **Pagination.** The board measures its column count, viewport, and rendered
  card heights, then asks `computeBatchSize()` for roughly five screens of cards.
  The app keeps a `limit`; there is no scroll-triggered auto-load.
- **Read-on-scroll.** `IntersectionObserver` uses thresholds including full
  visibility, a root margin that excludes the fixed top bar, and a 1.5-second
  dwell. Tall cards pass when they cover the reading area instead of fitting
  inside it. Auto-marking is skipped in the Unread scope.
- **Images and posters.** A feed image is used when the parser finds one
  (`media:thumbnail`, `media:content`, enclosure, `itunes:image`, or the first
  content image). The card keeps a stable aspect ratio; a failed image falls back
  to the generated poster. `hash(article.id + title)` seeds the poster palette
  and pattern, and the large word/tag/code line is an HTML overlay so it stays
  anchored at any card aspect ratio.
- **Sanitized HTML.** Article bodies are sanitized once during normalization:
  scripts, styles, iframes, forms, event attributes, and unsafe URL schemes are
  removed; links are forced to `target="_blank"` with
  `rel="noopener noreferrer nofollow"`; relative image and link URLs are resolved
  against the post. The dialog renders that sanitized string and keeps the
  plain-text paragraph fallback for feeds that only provide text.
- **Post layouts.** `postLayout()` returns two columns when a post has neither
  comments nor journal notes, and three when a third rail exists. The two-column
  layout uses independent image and content cards. The three-column layout
  nests the image card and content inside a black post card, with a separate
  comments/Journal rail.
- **Post media.** The image pane is a scroll viewport. Short images fill it with
  `object-fit: cover`; long strips keep their natural height and scroll. Scroll
  state drives sharp top/bottom fades and conditional up/down arrows. The image
  resets to the top whenever the dialog opens.
- **Journal.** Journal notes are private local records. The post rail shows them
  oldest first, with add and delete. Saved → Journals maps entries back to
  article IDs. If the article cache drops a post, the note remains in the
  journal store but its Saved card is not shown until the post returns.
- **Dialogs.** `@ui-sdk/web/dialog` provides the top layer, focus trap and
  `openchange` lifecycle. CSS animates `data-starting-style` /
  `data-ending-style`.
- **Backdrop.** The app background is a fixed, static SVG masthead: three
  staggered lines filled with a dark hatch and rotated `-20deg`. The post
  backdrop adds a slight blur, a fine gray/black hatch, and a bottom vignette.
  The post window itself is a `#232322` to black gradient.
- **Window.** The post window has three rounded corners with a square top-right,
  a translucent #323232 outer border, a solid black inner border, and separate
  image, content, and rail surfaces.

## Testing

- Vitest covers deterministic helpers (`hashString`, `mulberry32`,
  `relativeTime`, `initials`, mindful timer math, adaptive batch size,
  scope/source filtering, column counts, and full-card visibility).
- The feed suite uses jsdom fixtures for RSS 2.0, Atom, YouTube Atom, RDF, JSON
  Feed, malformed XML, entity declarations, OPML nesting/dedupe, relative URLs,
  HTML sanitization, transport error classes, and cache/read-state preservation.
- Post tests cover the two/three-column decision, media scroll edges, and the
  private journal add/remove/grouping helpers.
- The reader backend suite is planned for v0.4.0 and will cover backend URL
  validation and token handling. It does not block private IPs; a user-hosted
  FreshRSS or Miniflux may live on a LAN.
- CI runs `bun run check` (type-check, tests, production build) on every push and
  pull request.

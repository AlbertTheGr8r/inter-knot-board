# Roadmap

The project is a personal daily reader that is also published as a tech demo.
Priorities follow that: reliability first, visual polish second.

## v0.1.0 — UI demo

Shipped in this repository.

- Board, post dialog, filters, demo content.
- Generated posters, responsive layout, keyboard basics.
- Static GitHub Pages build, CSP meta, tests and CI.
- Public documentation, license, security and contribution policies.

Not in v0.1.0: real feed fetching. The board uses in-world demo posts.

## v0.1.1 — board sections and mindful pass

Shipped in this repository.

- Four sections: Board, Saved, Sources, History.
- Bottom-right filter with All / Unread / Read plus source scope.
- Mindful timer replacing the level/XP readout; cap, refill, Unlimited.
- Adaptive `Load more` at roughly five board viewports; no infinite scroll.
- Opening a post marks it read, files it in History, and allows saving.
- Opt-in read-on-scroll with a full-card dwell.
- Reference card composition with clock/time badge and Barlow; source identity
  stays in the filter and dialog. Proxy sheet for preferences.
- Card wall scaled to the reference: 310px target, 5px border, square
  bottom-right corner, avatar merged into the info strip.
- Static, hatched, rotated Inter-Knot masthead behind the wall.
- Red tab alerts use the game's warning triangle.

## v0.2.0 — feed core

Shipped in this repository.

- RSS 2.0, Atom, RDF, and JSON Feed parsing, including YouTube `media:` data.
- Direct transport with time/size limits and classified errors.
- Sources manager: add, remove, per-feed refresh, refresh all, retry failed,
  remove failed, and exact error state.
- OPML import with folder flattening, URL normalization, deduplication, and an
  imported/skipped/failed summary.
- IndexedDB feed and article cache; separate read/starred/opened state.
- Stable article IDs so reading state survives refreshes and cache pruning.
- Real feed images with generated-poster fallback; sanitized article HTML.
- Empty first-run board; demo content removed.
- Unread counts and the source scope now come from real feeds, including feeds
  that failed to load.

## v0.2.1 — post reader

Shipped in this repository.

- Two-column post reader for posts without comments or journal notes.
- Three-column reader with a third rail when comments or notes exist.
- Private per-post Journal notes stored locally, with add and delete.
- `Journal` filter plus an info point. Saved will collect starred posts and
  journal entries in v0.3.3.
- Scrollable long post images with sharp fades and up/down arrows.
- Collapsed posts fit a single page, with an inline `Expand` and `Collapse` control.
- Restyled post window, backdrop, header, image card, content card, and rail.
- Comments rail with a `– No more comments –` end row and a compact
  `Write more entries` action; ready for read-only sources such as Lemmy.
- Right-aligned tabs on the reference's layered frame, with a yellow hover label.
- Profile pill rebuilt around the mindful meter, red at five minutes or less.
- Board cards and the All Feeds filter use the `#F1D80A` accent.
- The Board tab no longer carries the red warning triangle.

## v0.2.2 — stability patch

Shipped in this repository.

- Unread keeps the opened card mounted through a refresh; the deferred clear
  runs after close and moves focus to the filter.
- History opens one post, and reading-state updates reconcile against the
  current article projection.
- Post dialog open/close restores focus; post and Proxy keep their dialog state.
- The board drops the viewport-wide grain and renders offscreen cards from a
  per-card estimate, with a visible keyboard ring and host-based batch sizing.
- The Proxy menu shows the build version and a repository link.
- A browser release smoke runs against the production preview in CI, with
  deterministic fixtures and an isolated network.

## v0.3.0 — hardening and CORS guidance

Shipped in this repository.

- Reading, feed, and Journal writes fail loudly, can be retried, and flush when
  the page hides.
- Feed and Journal deletions ask first; a dirty Journal draft survives a
  dismissal.
- Feed and import status announce from persistent live regions.
- Sources detects a CORS override and points blocked feeds at a per-site
  unblocker. No server and no extension dependency.
- The feed URL stays in the form when validation fails.

## v0.3.1 — profiles and feed icons

In progress; not shipped. The work is still landing on a branch.

- Feed icons from RSS channel images, Atom icon/logo, WebFeeds, iTunes artwork,
  and JSON Feed metadata, gated to square images. Declared artwork keeps the
  32px floor; favicons are allowed down to 16px. YouTube feeds use the stable
  144px gstatic platform icon, not the missing channel avatar.
- Reset to feed icon refetches and re-probes before replacing the current
  avatar; a failed fetch or empty discovery keeps it and leaves Reset available.
  Older feeds offer Reset until their stored icon version is current.
- Per-source custom avatars from an upload or an image URL, with a reset back to
  the feed icon. Uploads are center-cropped and stored locally as WebP.
- A local display name and photo edited in place in the Proxy header, used by
  the topbar and Journal notes. Nothing is uploaded or synced.
- The post window's square top-right corner is restored.

## v0.3.2 — feed usability

- Retire the local bridge and document the CORS-only direct path.
- Custom feed display names, preserved across refresh and OPML import.
- Open post images in a new tab.
- Scroll controls for post content and the Journal rail, with triangle arrows.

## v0.3.3 — reading interaction

- Saved tab collects starred posts and journaled posts, filtered by All,
  Starred, and Journals.
- The post header uses a circular star control instead of "Save" wording.
- Board keyboard navigation: one tab stop, spatial arrow keys, and a native card
  control.

## v0.3.4 — button system and cleanup

- Committed button and token style guides under `docs/style-guide/`.
- Standardize action pills, circular icon buttons, danger states, inline edits,
  and the card Journal/star affordances.
- In-app post image viewer.
- Remaining accessibility and structure issues from the 0.3.x sequence.

## v0.4.0 — reader backends

- FreshRSS read-only adapter via the Google Reader API; mark read/starred next.
- Miniflux adapter via `X-Auth-Token`, with the CORS/reverse-proxy caveat.
- Backend selection in settings; no secrets in the static bundle.
- Clear separation: the app is the board UI; the backend owns fetching and sync.
- Category and folder review for OPML and backend imports.

## v0.5.0 — daily-use polish

- Journal search and export.
- Add-feed discovery from an HTML page (`<link rel="alternate">`).
- OPML export.
- Search across titles and article text.
- Keyboard navigation: `J`/`K`, `Enter`, `S`, `U`, `/`, `Esc`.
- Mark all read and refresh on open.

## v0.6.0 — mobile design

- Deeper mobile layout across the board, post reader, and dialogs.
- Offline/PWA pass.
- Accessibility audit.

## v0.7.0 — Lemmy and scale

- Lemmy community/user feeds via the generic RSS pipeline.
- Optional read-only comment fetching through the public API.
- Performance: article pruning, image loading, larger-cache behavior.

## Non-goals

- A hosted SaaS, accounts, billing, or multi-tenant sync.
- A public CORS proxy or a feed-fetching backend in this repository.
- Voting, posting, or moderation actions on Lemmy or other fediverse services.
- Infinite scroll, engagement ranking, or a feed that optimizes for time on
  site. The board is a reading surface, not a timeline.
- Shipping game assets, official fonts, or reference screenshots.
- Supporting every feed quirk. The parser should be robust, not infinite.

## Versioning

`0.x` while the feed pipeline is incomplete. Releases are tagged and deployed
from `main`; the Pages site always reflects the latest successful build.

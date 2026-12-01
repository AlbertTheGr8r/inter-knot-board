# Exceptions registry

This registry records behavior that is deliberately not generalized. It exists
so a later cleanup does not mistake an intentional fallback for missing
abstraction, and does not remove a rule that a real source depends on.

The detailed contracts stay in [FEEDS.md](FEEDS.md#icons-and-avatars) and
[ARCHITECTURE.md](ARCHITECTURE.md#status); entries here link to them instead of
copying thresholds and ordering. Add a record when a behavior is specific to one
source, platform, browser, or storage limit. Retire a record when its removal
condition is met.

## Intentional exceptions

### Per-author avatar precedence

- **Match:** JSON Feed `authors[].avatar`.
- **Behavior:** the author avatar wins on cards and in the post header.
  Otherwise the feed avatar is used: a custom source avatar first, then the
  discovered feed icon.
- **Rationale:** an explicit per-author image is more specific than a feed mark.
  JSON Feed is the only format in the current parser that publishes one.
- **Source:** [FEEDS.md](FEEDS.md#icons-and-avatars), `src/lib/feed/parse.ts`,
  `src/components/ik-card.ts`, `src/components/ik-post-dialog.ts`.
- **Selection order when absent:** custom source avatar, discovered feed icon,
  then initials. If the chosen image fails to load, the SDK keeps the author
  initials visible.
- **Tests:** `src/lib/feed/parse.test.ts` covers parsing; rendering precedence is
  tracked by issue 008.
- **Review trigger:** another feed format gains a per-author image, or the board
  gains per-author identity settings.
- **Removal:** when the reader can choose an author avatar explicitly.

### Custom source avatar precedence

- **Match:** a feed with `customIcon`.
- **Behavior:** the custom image replaces the discovered feed icon for that
  source on Sources, History, cards, and the post header. It does not override
  an explicit author avatar.
- **Rationale:** readers need a manual override for wordmarks, broken icons, and
  platform marks such as YouTube's.
- **Source:** [FEEDS.md](FEEDS.md#icons-and-avatars).
- **Selection order when absent:** discovered icon, then initials. If the custom
  image fails to load, the feed initials remain. A failed write restores the
  previous custom image instead of dropping to initials.
- **Tests:** `src/components/ik-app.test.ts`, `tests/release.spec.ts`.
- **Review trigger:** avatars become a per-author setting.
- **Removal:** when one avatar model covers feeds and authors.

### YouTube platform icon

- **Match:** `youtube.com/feeds/videos.xml` (including `www` and `m`).
- **Behavior:** prefer YouTube's public 144px `gstatic` favicon asset before
  declared artwork and the site favicon.
- **Rationale:** YouTube feeds carry no channel avatar and expose only a small
  platform favicon. The `gstatic` asset is the stable platform mark, not the
  channel avatar and not the hashed `/s/desktop` path.
- **Source:** [FEEDS.md](FEEDS.md#icons-and-avatars),
  `https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png`.
- **Fallback:** declared artwork, site favicon, stored icon, then initials.
- **Tests:** `src/lib/feed/icon.test.ts`, `tests/release.spec.ts`.
- **Review trigger:** YouTube changes or removes the `gstatic` asset.
- **Removal:** when the feed exposes a channel avatar, or a reader backend
  supplies a feed icon.

### Feed-icon quality gate and favicon fallback

- **Match:** every discovered feed icon.
- **Behavior:** declared artwork must pass a square-ish size gate; a root
  `/favicon.ico` is allowed at a lower floor. Every candidate, including a
  stored icon, is measured on refresh; a stored icon that stops loading is
  dropped so Reset can rediscover.
- **Rationale:** RSS and Atom often publish wordmarks or banners. Square marks
  keep cards legible, while some platforms expose nothing larger than a favicon.
- **Source:** [FEEDS.md](FEEDS.md#icons-and-avatars) for thresholds and order.
- **Fallback:** the next candidate, the stored icon, then initials.
- **Tests:** `src/lib/feed/icon.test.ts`, `tests/release.spec.ts`.
- **Review trigger:** a common platform publishes only artwork below the floor,
  or the card layout starts tolerating wordmarks.
- **Removal:** when discovery can read the site's HTML and choose a purpose-built
  avatar.

### Versioned icon rules and reset

- **Match:** every feed that can offer Reset.
- **Behavior:** `Feed.iconVersion` records the rule set. A missing or old
  version, or a custom avatar, makes **Reset to feed icon** active. Reset
  refetches, re-probes, and only replaces the avatar when discovery returns a
  usable icon.
- **Rationale:** rule changes and old feeds must pick up new formats without a
  display-time special case.
- **Source:** [FEEDS.md](FEEDS.md#icons-and-avatars).
- **Fallback:** a failed fetch or empty discovery keeps the current avatar and
  leaves Reset available.
- **Tests:** `src/lib/feed/icon.test.ts`, `tests/release.spec.ts`.
- **Review trigger:** `ICON_RULES_VERSION` changes or reset semantics change.
- **Removal:** never; the version is the migration mechanism.

### Avatar codec, crop, and link policy

- **Match:** every uploaded or linked avatar.
- **Behavior:** center-crop to a square, encode WebP with a PNG fallback, strip
  metadata, and store the result locally. Feed avatars render at 128px and the
  profile at 256px. Inputs are capped at 8 MB, stored data URLs at 320 KB, and a
  remote fetch at 8 seconds.
- **Rationale:** avatars are small UI marks, not photo storage. Re-encoding
  removes EXIF and keeps the feed store and profile record small; the CORS
  fallback keeps static hosting usable without a proxy.
- **Source:** [FEEDS.md](FEEDS.md#icons-and-avatars),
  `src/lib/avatar-image.ts`.
- **Fallback:** a failed upload or write restores the previous avatar. A
  CORS-enabled link is fetched and decoded once; a blocked host, failed fetch,
  unsupported type, or decode failure falls back to one image probe and keeps
  the URL when it renders. A response over 8 MB or an image whose encoded
  dimensions exceed the decode limit is rejected outright, without a probe.
  HTTP links are rejected on HTTPS pages. With no avatar, the initials remain.
- **Tests:** `src/lib/avatar-image.test.ts` for URL policy;
  `tests/release.spec.ts` for uploads, compression, SVG fallback, and profile
  photos.
- **Review trigger:** a supported browser cannot decode WebP, or the size caps
  change.
- **Removal:** if a reader backend takes over avatar storage and normalization.

### Default `PX` profile mark

- **Match:** the profile name is `Proxy`. The mark is the avatar fallback, so it
  can also appear briefly while a photo loads or after a photo fails.
- **Behavior:** show `PX` instead of the computed `P`.
- **Rationale:** the default identity is a mark, not a person's initials.
- **Source:** `src/lib/profile.ts`, `src/components/ik-proxy.ts`.
- **Fallback:** computed initials after the reader renames the profile.
- **Tests:** `src/lib/profile.test.ts`, `src/ui/avatar.test.ts`.
- **Review trigger:** the default identity changes.
- **Removal:** when a first-run profile setup replaces the default.

### Browser image and loading policy

- **Match:** every rendered avatar and feed icon.
- **Behavior:** `referrerpolicy="no-referrer"` and `decoding="async"` on every
  image. Lazy avatars, including cards, also use `fetchpriority="low"`; eager
  avatars such as the post header and profile use `auto`. Probes and remote
  fetches send no referrer too.
- **Rationale:** remote icons should not receive a reading-history signal, and
  lazy avatars should not compete with the board.
- **Source:** `src/ui/avatar.ts`, `src/lib/image.ts`,
  `src/lib/avatar-image.ts`.
- **Fallback:** the UI SDK Avatar contract keeps initials visible until an image
  loads and restores them if it fails.
- **Tests:** `src/ui/avatar.test.ts`.
- **Review trigger:** the SDK Avatar contract changes or a browser ignores
  `fetchpriority`.
- **Removal:** never for referrer; revisit priority when image loading is
  scheduler-aware.

## Known debt

These are tracked gaps, not intentional exceptions. The branch issue pack is
kept locally under `issues/feat-profiles-and-feed-icons/`, outside the repository.

- `006-branch-rendering-and-image-cost.md`: branch-added avatar rendering and
  probe cost is not yet measured.
- `008-branch-regression-coverage.md`: the full avatar state matrix and failure
  branches need committed tests.

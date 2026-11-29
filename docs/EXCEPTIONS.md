# Exceptions registry

This registry records behavior that is deliberately not generalized. It exists
so a later cleanup does not mistake an intentional fallback for missing
abstraction, and does not remove a rule that a real source depends on.

The detailed contracts stay in [FEEDS.md](FEEDS.md) and
[ARCHITECTURE.md](ARCHITECTURE.md); entries here link to them instead of copying
them. Add a record when a behavior is specific to one source, platform, browser,
or storage limit. Retire a record when its removal condition is met.

## Intentional exceptions

### YouTube platform icon

- **Match:** `youtube.com/feeds/videos.xml` (including `www` and `m`).
- **Behavior:** prefer
  `https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png`
  before declared artwork and the site favicon.
- **Rationale:** YouTube feeds carry no channel avatar and expose only a small
  platform favicon. The gstatic asset is the stable 144px platform mark from
  YouTube's manifest, not the hashed `/s/desktop` path and not the channel
  avatar.
- **Fallback:** declared artwork, then the site favicon, then the stored icon,
  then initials.
- **Tests:** `src/lib/feed/icon.test.ts`, `tests/release.spec.ts` (YouTube
  fixture and stale-reset test).
- **Review trigger:** YouTube changes the manifest URL or stops serving the
  gstatic asset.
- **Removal:** when a feed-level channel avatar becomes available, or the
  desktop bridge can read the channel page.

### Feed-icon quality gate and favicon fallback

- **Match:** every discovered feed icon.
- **Behavior:** declared artwork must be at least 32×32 with an aspect ratio
  between 0.8 and 1.25. A root `/favicon.ico` is allowed down to 16×16. A stored
  icon is trusted on refresh and measured again on an explicit reset.
- **Rationale:** RSS and Atom often publish wordmarks or banners. A square gate
  keeps cards legible; favicons need a lower floor because some platforms
  expose nothing larger.
- **Fallback:** the next candidate, then the stored icon, then initials.
- **Tests:** `src/lib/feed/icon.test.ts`, `tests/release.spec.ts`.
- **Review trigger:** a common platform publishes only sub-16px or non-square
  artwork, or the card layout changes enough to tolerate wordmarks.
- **Removal:** when icon discovery can read the site's HTML and choose a
  purpose-built avatar.

### Versioned icon rules and reset

- **Match:** every feed with a stored icon.
- **Behavior:** `Feed.iconVersion` records the rule set. A missing or old
  version, or a custom avatar, makes **Reset to feed icon** active. Reset
  refetches, re-probes, and only replaces the avatar when discovery returns a
  usable icon.
- **Rationale:** rule changes and old feeds must be able to pick up new formats
  without a display-time special case.
- **Fallback:** a failed fetch or empty discovery keeps the current avatar and
  leaves Reset available.
- **Tests:** `src/lib/feed/icon.test.ts`, `tests/release.spec.ts`.
- **Review trigger:** `ICON_RULES_VERSION` changes or reset semantics change.
- **Removal:** never; the version is the migration mechanism.

### Custom source avatar precedence

- **Match:** a feed with `customIcon`.
- **Behavior:** `customIcon` wins over the discovered icon and author avatar on
  cards and in the post header. Removing it returns to the discovered icon.
- **Rationale:** readers need a manual override for wordmarks, broken icons, and
  platform marks such as YouTube's.
- **Fallback:** the discovered icon, then initials.
- **Tests:** `tests/release.spec.ts`, `src/components/ik-app.test.ts`.
- **Review trigger:** per-author avatars become a first-class source choice.
- **Removal:** when the reader can choose an avatar per feed and per author in
  one model.

### Avatar codec, crop, and link policy

- **Match:** every uploaded or linked avatar.
- **Behavior:** center-crop to a square, encode WebP with a PNG fallback, strip
  metadata, cap the data URL, and store the result locally. A CORS-enabled link
  is fetched and decoded once; a blocked host, failed fetch, unsupported type,
  oversized response, or decode failure falls back to one image probe and keeps
  the URL when it renders. HTTP links are rejected on HTTPS pages.
- **Rationale:** avatars are small UI marks, not photo storage. Re-encoding
  removes EXIF and keeps IndexedDB small; CORS fallback keeps static hosting
  usable without a proxy.
- **Fallback:** the validated remote URL, then initials.
- **Tests:** `src/lib/avatar-image.test.ts`, `src/ui/avatar.test.ts`,
  `tests/release.spec.ts`.
- **Review trigger:** a supported browser cannot decode WebP, or the size caps
  change.
- **Removal:** when the desktop bridge can normalize images server-side.

### Default `PX` profile mark

- **Match:** the default profile name `Proxy` with no photo.
- **Behavior:** show `PX` instead of the computed `P`.
- **Rationale:** the default identity is a mark, not a person's initials.
- **Fallback:** the computed initials after the reader renames the profile.
- **Tests:** `src/lib/profile.test.ts`, `tests/release.spec.ts`.
- **Review trigger:** the default identity changes.
- **Removal:** when a first-run profile setup replaces the default.

### Browser image and loading policy

- **Match:** every rendered avatar and feed icon.
- **Behavior:** `referrerpolicy="no-referrer"`, `decoding="async"`, lazy loading
  with `fetchpriority="low"` for offscreen cards, and the UI SDK Avatar
  loading/fallback contract. Probes and remote fetches also send no referrer.
- **Rationale:** remote icons should not receive a reading-history signal, and
  offscreen avatars should not compete with the board.
- **Fallback:** the SDK keeps initials visible until an image loads and restores
  them if it fails.
- **Tests:** `src/ui/avatar.test.ts`, `tests/release.spec.ts`.
- **Review trigger:** the SDK Avatar contract changes or a browser ignores
  `fetchpriority`.
- **Removal:** never for referrer; revisit priority when image loading is
  scheduler-aware.

## Known debt

These are tracked gaps, not intentional exceptions.

- 101: a normal refresh that finds no icon still marks the icon rules current.
- 006: branch-added avatar rendering and probe cost is not yet measured.
- 008: the full avatar state matrix and failure branches need committed tests.
- Headless Chromium resolves an exact `/favicon.ico` request itself, so the
  favicon fallback is covered by unit tests instead of a browser route.

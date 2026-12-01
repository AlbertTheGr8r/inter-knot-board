import type { Feed } from "../../data/types";
import { probeImage, type ImageSize } from "../image";
import type { ParsedFeed } from "./parse-types";

export const MIN_FEED_ICON_SIZE = 32;
export const MIN_FAVICON_SIZE = 16;
export const MIN_FEED_ICON_ASPECT = 0.8;
export const MAX_FEED_ICON_ASPECT = 1.25;
/** Bound feed-controlled probing so one hostile feed cannot stall refresh. */
export const MAX_DECLARED_ICON_CANDIDATES = 3;
export const MAX_ICON_PROBE_BUDGET_MS = 12_000;

/** Bump when icon discovery rules change so old feeds offer a reset. */
export const ICON_RULES_VERSION = 1;

/**
 * YouTube's feeds carry no channel avatar. This is the stable 144px platform
 * icon from YouTube's manifest (gstatic), not the hashed /s/desktop path.
 */
export const YOUTUBE_ICON_URL =
  "https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png";

export function isYouTubeFeed(feedUrl: string): boolean {
  try {
    const url = new URL(feedUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    return (
      (host === "youtube.com" ||
        host === "www.youtube.com" ||
        host === "m.youtube.com") &&
      url.pathname === "/feeds/videos.xml"
    );
  } catch {
    return false;
  }
}

/** True when the stored icon is a custom choice or predates current rules. */
export function needsIconRefresh(feed: Feed): boolean {
  return Boolean(feed.customIcon) || feed.iconVersion !== ICON_RULES_VERSION;
}

export function isUsableFeedIcon(
  size: ImageSize | null,
  minSize = MIN_FEED_ICON_SIZE,
): boolean {
  if (!size) return false;
  if (size.width < minSize || size.height < minSize) {
    return false;
  }

  const aspect = size.width / size.height;
  return aspect >= MIN_FEED_ICON_ASPECT && aspect <= MAX_FEED_ICON_ASPECT;
}

export function faviconCandidate(
  siteUrl: string | undefined,
  feedUrl: string,
): string | undefined {
  try {
    const url = new URL(siteUrl ?? feedUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return undefined;
    }
    return new URL("/favicon.ico", url.origin).href;
  } catch {
    return undefined;
  }
}

export type IconProbe = (url: string) => Promise<ImageSize | null>;

/**
 * Try the feed's declared images first, then the site favicon. Images that are
 * too small or look like wordmarks are skipped; the existing icon is kept last
 * so a bad feed update never wipes a previously good icon.
 *
 * Every candidate is measured, including a stored icon, so an icon that stops
 * rendering is not recorded as current.
 *
 * Favicons are allowed down to 16px because some platforms expose nothing
 * larger. Declared artwork keeps the 32px floor.
 */
export async function discoverFeedIcon(
  parsed: ParsedFeed,
  feed: Feed,
  probe: IconProbe = probeImage,
): Promise<string | undefined> {
  const candidates: Array<{ url: string; minSize: number }> = [];

  if (isYouTubeFeed(feed.url)) {
    candidates.push({ url: YOUTUBE_ICON_URL, minSize: MIN_FEED_ICON_SIZE });
  }
  for (const url of (parsed.icons ?? []).slice(
    0,
    MAX_DECLARED_ICON_CANDIDATES,
  )) {
    candidates.push({ url, minSize: MIN_FEED_ICON_SIZE });
  }
  const favicon = faviconCandidate(parsed.siteUrl ?? feed.siteUrl, feed.url);
  if (favicon) {
    candidates.push({ url: favicon, minSize: MIN_FAVICON_SIZE });
  }
  if (feed.icon) {
    candidates.push({ url: feed.icon, minSize: MIN_FAVICON_SIZE });
  }

  const seen = new Set<string>();
  const deadline = Date.now() + MAX_ICON_PROBE_BUDGET_MS;
  for (const candidate of candidates) {
    if (seen.has(candidate.url)) continue;
    seen.add(candidate.url);

    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const size = await withDeadline(probe(candidate.url), remaining);
    if (isUsableFeedIcon(size, candidate.minSize)) return candidate.url;
  }

  return undefined;
}

function withDeadline<T>(
  work: Promise<T>,
  remainingMs: number,
): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), remainingMs);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

import type { Feed } from "../../data/types";
import { probeImage, type ImageSize } from "../image";
import type { ParsedFeed } from "./parse-types";

export const MIN_FEED_ICON_SIZE = 32;
export const MIN_FEED_ICON_ASPECT = 0.8;
export const MAX_FEED_ICON_ASPECT = 1.25;

export function isUsableFeedIcon(size: ImageSize | null): boolean {
  if (!size) return false;
  if (size.width < MIN_FEED_ICON_SIZE || size.height < MIN_FEED_ICON_SIZE) {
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
 */
export async function discoverFeedIcon(
  parsed: ParsedFeed,
  feed: Feed,
  probe: IconProbe = probeImage,
): Promise<string | undefined> {
  const candidates = [...(parsed.icons ?? [])];
  const favicon = faviconCandidate(parsed.siteUrl ?? feed.siteUrl, feed.url);
  if (favicon) candidates.push(favicon);
  if (feed.icon) candidates.push(feed.icon);

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);

    if (candidate === feed.icon) return candidate;

    const size = await probe(candidate);
    if (isUsableFeedIcon(size)) return candidate;
  }

  return undefined;
}

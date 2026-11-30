import type { Feed } from "../../data/types";

export const FEED_TITLE_MAX = 80;

/** Collapse whitespace and cap the local display name. */
export function normalizeFeedTitle(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, FEED_TITLE_MAX);
}

/** The reader's name for a source, or the feed's own title. */
export function feedDisplayTitle(
  feed: Pick<Feed, "title" | "customTitle">,
): string {
  return normalizeFeedTitle(feed.customTitle) || feed.title;
}

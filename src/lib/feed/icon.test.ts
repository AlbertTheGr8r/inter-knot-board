import { describe, expect, it } from "vitest";
import type { Feed } from "../../data/types";
import {
  ICON_RULES_VERSION,
  MIN_FAVICON_SIZE,
  YOUTUBE_ICON_URL,
  discoverFeedIcon,
  faviconCandidate,
  isUsableFeedIcon,
  isYouTubeFeed,
  needsIconRefresh,
} from "./icon";
import type { ParsedFeed } from "./parse-types";

const feed: Feed = {
  id: "fabc",
  url: "https://example.com/feed.xml",
  title: "Example",
  siteUrl: "https://example.com/blog/",
  color: "#f1d80a",
  addedAt: "2026-01-01T00:00:00.000Z",
};

const parsed = (icons: string[]): ParsedFeed => ({
  title: "Example",
  siteUrl: "https://example.com/blog/",
  format: "rss",
  icons,
  items: [],
});

describe("feed icons", () => {
  it("accepts square icons at least 32px", () => {
    expect(isUsableFeedIcon({ width: 32, height: 32 })).toBe(true);
    expect(isUsableFeedIcon({ width: 128, height: 120 })).toBe(true);
    expect(isUsableFeedIcon({ width: 256, height: 256 })).toBe(true);
  });

  it("rejects tiny icons and wordmarks", () => {
    expect(isUsableFeedIcon(null)).toBe(false);
    expect(isUsableFeedIcon({ width: 16, height: 16 })).toBe(false);
    expect(isUsableFeedIcon({ width: 31, height: 31 })).toBe(false);
    expect(isUsableFeedIcon({ width: 250, height: 40 })).toBe(false);
    expect(isUsableFeedIcon({ width: 40, height: 250 })).toBe(false);
  });

  it("accepts favicons down to 16px but not declared artwork", () => {
    expect(isUsableFeedIcon({ width: 16, height: 16 }, MIN_FAVICON_SIZE)).toBe(
      true,
    );
    expect(isUsableFeedIcon({ width: 16, height: 16 })).toBe(false);
  });

  it("detects YouTube feed URLs", () => {
    expect(
      isYouTubeFeed(
        "https://www.youtube.com/feeds/videos.xml?channel_id=UCtest",
      ),
    ).toBe(true);
    expect(isYouTubeFeed("https://youtube.com/feeds/videos.xml")).toBe(true);
    expect(isYouTubeFeed("https://m.youtube.com/feeds/videos.xml")).toBe(true);
    expect(isYouTubeFeed("https://www.youtube.com/channel/UCtest")).toBe(false);
    expect(isYouTubeFeed("https://example.com/feeds/videos.xml")).toBe(false);
  });

  it("offers reset for custom or stale icons", () => {
    expect(needsIconRefresh(feed)).toBe(true);
    expect(
      needsIconRefresh({ ...feed, iconVersion: ICON_RULES_VERSION - 1 }),
    ).toBe(true);
    expect(needsIconRefresh({ ...feed, iconVersion: ICON_RULES_VERSION })).toBe(
      false,
    );
    expect(
      needsIconRefresh({
        ...feed,
        iconVersion: ICON_RULES_VERSION,
        customIcon: "data:image/webp;base64,abc",
      }),
    ).toBe(true);
  });

  it("derives the root favicon from the site URL", () => {
    expect(faviconCandidate("https://example.com/blog/", feed.url)).toBe(
      "https://example.com/favicon.ico",
    );
    expect(faviconCandidate(undefined, "http://127.0.0.1:4173/feed")).toBe(
      "http://127.0.0.1:4173/favicon.ico",
    );
    expect(faviconCandidate("ftp://example.com/", feed.url)).toBeUndefined();
  });

  it("probes declared icons before the favicon", async () => {
    const probes: string[] = [];
    const icon = await discoverFeedIcon(
      parsed([
        "https://example.com/banner.png",
        "https://example.com/icon.png",
      ]),
      feed,
      async (url) => {
        probes.push(url);
        return url.endsWith("/icon.png")
          ? { width: 128, height: 128 }
          : { width: 250, height: 40 };
      },
    );

    expect(icon).toBe("https://example.com/icon.png");
    expect(probes).toEqual([
      "https://example.com/banner.png",
      "https://example.com/icon.png",
    ]);
  });

  it("prefers YouTube's high-resolution platform icon", async () => {
    const probes: string[] = [];
    const icon = await discoverFeedIcon(
      { ...parsed([]), siteUrl: "https://www.youtube.com/channel/UCtest" },
      {
        ...feed,
        url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCtest",
        siteUrl: "https://www.youtube.com/channel/UCtest",
      },
      async (url) => {
        probes.push(url);
        return url === YOUTUBE_ICON_URL
          ? { width: 144, height: 144 }
          : { width: 16, height: 16 };
      },
    );

    expect(icon).toBe(YOUTUBE_ICON_URL);
    expect(probes).toEqual([YOUTUBE_ICON_URL]);
  });

  it("accepts a 16px favicon but rejects 16px declared artwork", async () => {
    const faviconOnly = await discoverFeedIcon(parsed([]), feed, async (url) =>
      url.endsWith("/favicon.ico") ? { width: 16, height: 16 } : null,
    );
    expect(faviconOnly).toBe("https://example.com/favicon.ico");

    const probes: string[] = [];
    const afterTiny = await discoverFeedIcon(
      parsed(["https://example.com/tiny.png"]),
      feed,
      async (url) => {
        probes.push(url);
        return url.endsWith("/tiny.png") || url.endsWith("/favicon.ico")
          ? { width: 16, height: 16 }
          : null;
      },
    );

    expect(afterTiny).toBe("https://example.com/favicon.ico");
    expect(probes).toEqual([
      "https://example.com/tiny.png",
      "https://example.com/favicon.ico",
    ]);
  });

  it("falls back to the favicon and keeps a previous icon", async () => {
    const favicon = await discoverFeedIcon(parsed([]), feed, async (url) =>
      url.endsWith("/favicon.ico") ? { width: 64, height: 64 } : null,
    );
    expect(favicon).toBe("https://example.com/favicon.ico");

    const previous = "https://example.com/old-icon.png";
    const kept = await discoverFeedIcon(
      parsed([]),
      { ...feed, icon: previous },
      async () => null,
    );
    expect(kept).toBe(previous);
  });

  it("does not probe a previously accepted icon", async () => {
    let probes = 0;
    const icon = await discoverFeedIcon(
      parsed(["https://example.com/icon.png"]),
      { ...feed, icon: "https://example.com/icon.png" },
      async () => {
        probes += 1;
        return null;
      },
    );

    expect(icon).toBe("https://example.com/icon.png");
    expect(probes).toBe(0);
  });

  it("re-probes a stored icon during an explicit reset", async () => {
    const previous = "https://example.com/old-icon.png";
    const probes: string[] = [];

    const rejected = await discoverFeedIcon(
      parsed([]),
      { ...feed, icon: previous },
      async (url) => {
        probes.push(url);
        return null;
      },
      { reprobe: true },
    );

    expect(rejected).toBeUndefined();
    expect(probes).toContain(previous);

    const accepted = await discoverFeedIcon(
      parsed([]),
      { ...feed, icon: previous },
      async (url) => (url === previous ? { width: 64, height: 64 } : null),
      { reprobe: true },
    );

    expect(accepted).toBe(previous);
  });
});

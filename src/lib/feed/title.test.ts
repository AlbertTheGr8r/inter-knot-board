import { describe, expect, it } from "vitest";
import { feedDisplayTitle, FEED_TITLE_MAX, normalizeFeedTitle } from "./title";

describe("feed display titles", () => {
  it("falls back to the feed title", () => {
    expect(feedDisplayTitle({ title: "Example" })).toBe("Example");
    expect(feedDisplayTitle({ title: "Example", customTitle: "  " })).toBe(
      "Example",
    );
  });

  it("prefers the custom title", () => {
    expect(
      feedDisplayTitle({ title: "Example", customTitle: "My source" }),
    ).toBe("My source");
  });

  it("collapses whitespace and caps the length", () => {
    expect(normalizeFeedTitle("  My   source  ")).toBe("My source");
    expect(normalizeFeedTitle("x".repeat(FEED_TITLE_MAX + 10))).toHaveLength(
      FEED_TITLE_MAX,
    );
  });
});

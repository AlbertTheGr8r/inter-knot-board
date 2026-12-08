import { describe, expect, it } from "vitest";
import type { Article } from "../data/types";
import {
  columnCountForWidth,
  contentWidthChanged,
  estimateCardHeight,
  sameArticleLayout,
  sameArticleSequence,
} from "./board-layout";

describe("columnCountForWidth", () => {
  it("uses five columns at a 1920px board with the tuned gap", () => {
    expect(columnCountForWidth(1728, 38.4)).toBe(5);
  });

  it("uses four columns at 1600px", () => {
    expect(columnCountForWidth(1440, 32)).toBe(4);
  });

  it("uses three columns at 1280px", () => {
    expect(columnCountForWidth(1152, 28)).toBe(3);
  });

  it("uses two columns at 900px", () => {
    expect(columnCountForWidth(810, 28)).toBe(2);
  });

  it("uses six columns at 2400px", () => {
    expect(columnCountForWidth(2160, 40)).toBe(6);
  });

  it("reaches eight columns on a 3440px display", () => {
    expect(columnCountForWidth(3200, 40)).toBe(8);
  });

  it("falls back to one column on a phone", () => {
    expect(columnCountForWidth(342, 28)).toBe(1);
  });

  it("drops a column rather than going below the minimum card width", () => {
    expect(columnCountForWidth(540, 28)).toBe(1);
  });

  it("never returns zero columns", () => {
    expect(columnCountForWidth(0, 28)).toBe(1);
  });
});

describe("sameArticleLayout", () => {
  const article = (id: string): Article => ({ id }) as Article;

  it("is true when the same objects sit in the same positions", () => {
    const a = article("a");
    const b = article("b");
    const c = article("c");

    expect(sameArticleLayout([[a, b], [c]], [[a, b], [c]])).toBe(true);
  });

  it("is false when an article is replaced but keeps the same id", () => {
    const a = article("a");
    const b = article("b");
    const changedB = { ...b, unread: false };

    expect(sameArticleLayout([[a, b]], [[a, changedB]])).toBe(false);
  });

  it("is false when a column length changes", () => {
    const a = article("a");
    const b = article("b");

    expect(sameArticleLayout([[a, b]], [[a]])).toBe(false);
  });

  it("is false when the column count changes", () => {
    const a = article("a");

    expect(sameArticleLayout([[a]], [[a], []])).toBe(false);
  });
});

describe("sameArticleSequence", () => {
  const article = (id: string): Article => ({ id }) as Article;

  it("is true for a fresh array with the same objects", () => {
    const a = article("a");
    const b = article("b");

    expect(sameArticleSequence([a, b], [a, b])).toBe(true);
  });

  it("is false when an object moves", () => {
    const a = article("a");
    const b = article("b");

    expect(sameArticleSequence([a, b], [b, a])).toBe(false);
  });

  it("is false when a same-id object is replaced", () => {
    const a = article("a");

    expect(sameArticleSequence([a], [{ ...a }])).toBe(false);
  });
});

describe("contentWidthChanged", () => {
  it("treats the first measurement as a change", () => {
    expect(contentWidthChanged(null, 900)).toBe(true);
  });

  it("ignores sub-pixel resize noise", () => {
    expect(contentWidthChanged(900, 900)).toBe(false);
    expect(contentWidthChanged(900, 900.4)).toBe(false);
  });

  it("reports a width change once it clears the tolerance", () => {
    expect(contentWidthChanged(900, 901)).toBe(true);
    expect(contentWidthChanged(900, 901, 2)).toBe(false);
    expect(contentWidthChanged(900, 903, 2)).toBe(true);
  });
});

describe("estimateCardHeight", () => {
  const article = {
    aspect: 1.5,
    title: "A short title",
  };

  it("grows with the card width", () => {
    expect(estimateCardHeight(article, 600)).toBeGreaterThan(
      estimateCardHeight(article, 300),
    );
  });

  it("reclaims the excerpt height in compact mode", () => {
    const full = estimateCardHeight(article, 300);
    const compact = estimateCardHeight(article, 300, { compact: true });

    expect(full - compact).toBeCloseTo(300 * 0.068, 5);
  });

  it("caps the title at four lines", () => {
    const longTitle = "word ".repeat(60);
    const fourLines = "x".repeat(28 * 4);

    expect(estimateCardHeight({ ...article, title: longTitle }, 300)).toBe(
      estimateCardHeight({ ...article, title: fourLines }, 300),
    );
  });
});

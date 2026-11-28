// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Article } from "../data/types";
import { IkCard } from "./ik-card";

const article = (overrides: Partial<Article> = {}): Article => ({
  id: "a",
  feedId: "feed",
  feedTitle: "Feed",
  feedColor: "#f1d80a",
  author: "Author",
  authorColor: "#f1d80a",
  title: "Title",
  excerpt: "Excerpt",
  content: ["Body"],
  tag: "Notice",
  publishedAt: "2026-01-01T00:00:00.000Z",
  unread: true,
  starred: false,
  aspect: 1.2,
  minutes: 1,
  image: "https://example.com/a.jpg",
  ...overrides,
});

describe("IkCard image state", () => {
  it("keeps a failed image when only flags change", async () => {
    const card = new IkCard();
    document.body.append(card);
    card.article = article();
    await card.updateComplete;

    card.imageFailed = true;
    await card.updateComplete;

    card.article = { ...card.article!, unread: false };
    await card.updateComplete;

    expect(card.imageFailed).toBe(true);
    card.remove();
  });

  it("resets a failed image when the image URL changes", async () => {
    const card = new IkCard();
    document.body.append(card);
    card.article = article();
    await card.updateComplete;

    card.imageFailed = true;
    await card.updateComplete;

    card.article = {
      ...card.article!,
      image: "https://example.com/b.jpg",
    };
    await card.updateComplete;

    expect(card.imageFailed).toBe(false);
    card.remove();
  });

  it("resets a failed image when the article changes", async () => {
    const card = new IkCard();
    document.body.append(card);
    card.article = article();
    await card.updateComplete;

    card.imageFailed = true;
    await card.updateComplete;

    card.article = article({ id: "b" });
    await card.updateComplete;

    expect(card.imageFailed).toBe(false);
    card.remove();
  });
});

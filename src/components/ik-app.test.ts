// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Article } from "../data/types";
import type { ArticleCache, ReadingState } from "../lib/feed/store";
import {
  applyReadingState,
  emptyReadingState,
  flattenCache,
} from "../lib/feed/store";
import { IkApp } from "./ik-app";

interface TestApp {
  cache: ArticleCache;
  reading: ReadingState;
  articles: Article[];
  persistReading: () => void;
  pauseMindful: () => void;
  onMarkRead: (event: CustomEvent<string[]>) => void;
  onToggleSave: (event: CustomEvent<{ id: string; starred: boolean }>) => void;
  markOpened: (article: Article) => void;
  syncArticlesFromState: (base?: Article[]) => void;
}

const article = (
  id: string,
  date: string,
  overrides: Partial<Article> = {},
): Article =>
  ({
    id,
    title: id,
    publishedAt: date,
    unread: true,
    starred: false,
    ...overrides,
  }) as Article;

const byId = (articles: Article[], id: string): Article =>
  articles.find((item) => item.id === id)!;

function makeApp(): TestApp {
  const app = new IkApp() as unknown as TestApp;
  app.cache = {
    feed: [article("a", "2025-01-01"), article("b", "2025-01-02")],
  };
  app.reading = emptyReadingState();
  app.articles = applyReadingState(flattenCache(app.cache), app.reading);
  app.persistReading = () => {};
  app.pauseMindful = () => {};
  return app;
}

describe("reading-state reconciliation", () => {
  it("only replaces the newly read article", () => {
    const app = makeApp();

    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["a"] }));
    const afterA = app.articles;

    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["b"] }));
    const afterB = app.articles;

    expect(byId(afterB, "a")).toBe(byId(afterA, "a"));
    expect(byId(afterB, "b")).not.toBe(byId(afterA, "b"));
  });

  it("only replaces the newly starred article", () => {
    const app = makeApp();

    app.onToggleSave(
      new CustomEvent("ik-toggle-save", {
        detail: { id: "a", starred: true },
      }),
    );
    const afterA = app.articles;

    app.onToggleSave(
      new CustomEvent("ik-toggle-save", {
        detail: { id: "b", starred: true },
      }),
    );
    const afterB = app.articles;

    expect(byId(afterB, "a")).toBe(byId(afterA, "a"));
    expect(byId(afterB, "b")).not.toBe(byId(afterA, "b"));
  });

  it("only replaces the newly opened article", () => {
    const app = makeApp();

    app.markOpened(byId(app.articles, "a"));
    const afterA = app.articles;

    app.markOpened(byId(app.articles, "b"));
    const afterB = app.articles;

    expect(byId(afterB, "a")).toBe(byId(afterA, "a"));
    expect(byId(afterB, "b")).not.toBe(byId(afterA, "b"));
  });

  it("picks up same-id refreshed content and applies reading flags", () => {
    const app = makeApp();
    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["a"] }));
    const before = byId(app.articles, "a");

    app.cache = {
      feed: [
        article("a", "2025-01-01", { title: "Updated" }),
        article("b", "2025-01-02"),
      ],
    };
    app.syncArticlesFromState();

    const after = byId(app.articles, "a");
    expect(after.title).toBe("Updated");
    expect(after.unread).toBe(false);
    expect(after).not.toBe(before);
  });

  it("drops removed articles when rebuilding from the cache", () => {
    const app = makeApp();

    app.cache = { feed: [article("a", "2025-01-01")] };
    app.syncArticlesFromState();

    expect(app.articles.map((item) => item.id)).toEqual(["a"]);
  });
});

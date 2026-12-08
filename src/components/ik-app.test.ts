// @vitest-environment jsdom
import { render } from "lit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Article, Feed, JournalEntry } from "../data/types";
import {
  filterArticles,
  type SavedFilter,
  type Scope,
} from "../lib/article-filter";
import type { ArticleCache, ReadingState } from "../lib/feed/store";
import {
  applyReadingState,
  emptyReadingState,
  flattenCache,
  saveArticleCache,
  saveFeeds,
  saveReadingState,
} from "../lib/feed/store";
import { saveJournal } from "../lib/journal-store";
import { fetchFeed } from "../lib/feed/transport";
import { createMindfulState, type MindfulState } from "../lib/mindful";
import { IkApp } from "./ik-app";
import type { HistoryEntry } from "./ik-history";
import type { SourceSummary } from "./ik-sources";

vi.mock("../lib/feed/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/feed/store")>();
  return {
    ...actual,
    saveReadingState: vi.fn(async () => {}),
    saveFeeds: vi.fn(async () => {}),
    saveArticleCache: vi.fn(async () => {}),
  };
});
vi.mock("../lib/journal-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/journal-store")>();
  return { ...actual, saveJournal: vi.fn(async () => {}) };
});
vi.mock("../lib/feed/transport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/feed/transport")>();
  return { ...actual, fetchFeed: vi.fn() };
});
vi.mock("../lib/article-filter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/article-filter")>();
  return { ...actual, filterArticles: vi.fn(actual.filterArticles) };
});

beforeEach(() => {
  vi.mocked(saveReadingState).mockReset().mockResolvedValue(undefined);
  vi.mocked(saveJournal).mockReset().mockResolvedValue(undefined);
  vi.mocked(saveFeeds).mockReset().mockResolvedValue(undefined);
  vi.mocked(saveArticleCache).mockReset().mockResolvedValue(undefined);
  vi.mocked(fetchFeed).mockReset().mockRejectedValue(new Error("blocked"));
  vi.mocked(filterArticles).mockClear();
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: () =>
    ({
      matches: false,
      media: "",
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList,
});

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

interface TestApp {
  cache: ArticleCache;
  feeds: Feed[];
  reading: ReadingState;
  articles: Article[];
  openedAt: Map<string, number>;
  setFeedAvatar: (detail: {
    id: string;
    avatar: string | null;
    opId?: number;
    settle?: (result: { ok: boolean; error?: string }) => void;
  }) => Promise<void>;
  graceId: string | null;
  graceClearPending: boolean;
  postOpen: boolean;
  section: "board" | "saved" | "sources" | "history";
  scope: Scope;
  savedFilter: SavedFilter;
  sourceFilter: string | null;
  journalInfoOpen: boolean;
  limit: number;
  pageSize: number;
  visible: Article[];
  pagedVisible: Article[];
  hasMore: boolean;
  savedCollection: Article[];
  journalIds: ReadonlySet<string>;
  sourceSummaries: SourceSummary[];
  historyEntries: HistoryEntry[];
  unreadCount: number;
  filterLabel: string;
  persistReading: () => void;
  pauseMindful: () => void;
  onMarkRead: (event: CustomEvent<string[]>) => void;
  onToggleSave: (event: CustomEvent<{ id: string; starred: boolean }>) => void;
  markOpened: (article: Article) => void;
  onPostClosed: () => void;
  onPostClosedComplete: () => void;
  syncArticlesFromState: (base?: Article[]) => void;
  setScope: (scope: Scope) => void;
  setSource: (source: string | null) => void;
  onSectionChange: (event: Event) => void;
  journalEntries: JournalEntry[];
  writeError: { kind: string; message: string } | null;
  addJournalFromDialog: (detail: {
    articleId: string;
    body: string;
    submissionId: string;
  }) => Promise<boolean>;
  retryWrite: () => void;
  flushWrites: () => Promise<void>;
  readingChain: Promise<void>;
  persistChain: Promise<void>;
  journalWrite: Promise<void> | null;
  persistState: () => Promise<void>;
  deleteJournalFromDialog: (detail: {
    entryId: string;
    operationId: string;
  }) => Promise<boolean>;
  mindful: MindfulState;
  mindfulPaused: boolean;
  tickMindful: () => void;
  syncPageSize: (force?: boolean) => void;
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

describe("derived-data memoization", () => {
  const journalEntry = (id: string, articleId: string): JournalEntry => ({
    id,
    articleId,
    body: "note",
    createdAt: "2026-01-01T00:00:00.000Z",
    articleTitle: articleId,
    feedTitle: "Feed",
    articlePublishedAt: "2026-01-01T00:00:00.000Z",
  });

  it("computes the visible filter once and reuses it across unrelated state", () => {
    const app = makeApp();

    const visible = app.visible;
    const paged = app.pagedVisible;
    const more = app.hasMore;

    app.section = "sources";
    app.journalInfoOpen = true;

    expect(app.visible).toBe(visible);
    expect(app.pagedVisible).toBe(paged);
    expect(app.hasMore).toBe(more);
    expect(filterArticles).toHaveBeenCalledTimes(1);
  });

  it("invalidates visible when a real input changes", () => {
    const app = makeApp();

    const original = app.visible;
    expect(filterArticles).toHaveBeenCalledTimes(1);

    app.articles = [...app.articles];
    const articlesChanged = app.visible;
    expect(articlesChanged).not.toBe(original);
    expect(filterArticles).toHaveBeenCalledTimes(2);

    app.scope = "unread";
    const scopeChanged = app.visible;
    expect(scopeChanged).not.toBe(articlesChanged);
    expect(filterArticles).toHaveBeenCalledTimes(3);

    app.sourceFilter = "feed";
    const sourceChanged = app.visible;
    expect(sourceChanged).not.toBe(scopeChanged);
    expect(filterArticles).toHaveBeenCalledTimes(4);

    app.journalEntries = [journalEntry("e1", "a")];
    const journalChanged = app.visible;
    expect(journalChanged).not.toBe(sourceChanged);
    expect(filterArticles).toHaveBeenCalledTimes(5);

    app.graceId = "a";
    const graceChanged = app.visible;
    expect(graceChanged).not.toBe(journalChanged);
    expect(filterArticles).toHaveBeenCalledTimes(6);
  });

  it("memoizes the page and the has-more flag against visible and the limit", () => {
    const app = makeApp();
    app.limit = 1;

    const first = app.pagedVisible;
    expect(first.map((item) => item.id)).toEqual(["b"]);
    expect(app.pagedVisible).toBe(first);
    expect(app.hasMore).toBe(true);
    expect(filterArticles).toHaveBeenCalledTimes(1);

    app.limit = 2;
    const second = app.pagedVisible;
    expect(second.map((item) => item.id)).toEqual(["b", "a"]);
    expect(second).not.toBe(first);
    expect(app.hasMore).toBe(false);
    expect(filterArticles).toHaveBeenCalledTimes(1);

    app.limit = 0;
    app.pageSize = 1;
    const third = app.pagedVisible;
    expect(third.map((item) => item.id)).toEqual(["b"]);
    expect(third).not.toBe(second);
    expect(filterArticles).toHaveBeenCalledTimes(1);

    app.scope = "read";
    expect(app.pagedVisible).not.toBe(third);
    expect(filterArticles).toHaveBeenCalledTimes(2);
  });

  it("memoizes the saved collection through its saved inputs", () => {
    const app = makeApp();

    const empty = app.savedCollection;
    expect(empty).toEqual([]);

    app.onToggleSave(
      new CustomEvent("ik-toggle-save", {
        detail: { id: "a", starred: true },
      }),
    );
    const saved = app.savedCollection;
    expect(saved.map((item) => item.id)).toEqual(["a"]);
    expect(saved).not.toBe(empty);

    app.section = "sources";
    app.journalInfoOpen = true;
    expect(app.savedCollection).toBe(saved);

    app.savedFilter = "starred";
    const starred = app.savedCollection;
    expect(starred.map((item) => item.id)).toEqual(["a"]);
    expect(starred).not.toBe(saved);

    app.savedFilter = "journal";
    const journaled = app.savedCollection;
    expect(journaled).toEqual([]);
    expect(journaled).not.toBe(starred);

    app.journalEntries = [journalEntry("e1", "a")];
    const withJournal = app.savedCollection;
    expect(withJournal.map((item) => item.id)).toEqual(["a"]);
    expect(withJournal).not.toBe(journaled);
  });

  it("memoizes source summaries until feeds or articles change", () => {
    const app = makeApp();
    app.feeds = [
      {
        id: "feed",
        url: "https://example.com/feed.xml",
        title: "Feed",
        color: "#fff",
        addedAt: "2025-01-01T00:00:00.000Z",
      },
    ];
    app.articles = [
      article("a", "2025-01-01", {
        feedId: "feed",
        feedTitle: "Feed",
        feedColor: "#fff",
      }),
    ];

    const first = app.sourceSummaries;
    expect(first).toEqual([
      { id: "feed", title: "Feed", color: "#fff", unread: 1, total: 1 },
    ]);
    expect(app.sourceSummaries).toBe(first);

    app.section = "saved";
    expect(app.sourceSummaries).toBe(first);

    app.articles = [...app.articles];
    const articlesChanged = app.sourceSummaries;
    expect(articlesChanged).not.toBe(first);
    expect(articlesChanged).toEqual(first);

    app.feeds = [...app.feeds];
    expect(app.sourceSummaries).not.toBe(articlesChanged);
  });

  it("memoizes history and looks articles up by index", () => {
    const app = makeApp();
    app.openedAt = new Map([
      ["b", 10],
      ["a", 20],
    ]);
    const find = vi.spyOn(app.articles, "find");

    const first = app.historyEntries;
    expect(first.map((entry) => entry.article.id)).toEqual(["a", "b"]);
    expect(app.historyEntries).toBe(first);
    expect(find).not.toHaveBeenCalled();

    app.section = "sources";
    expect(app.historyEntries).toBe(first);

    app.articles = [...app.articles];
    const second = app.historyEntries;
    expect(second).not.toBe(first);
    expect(second.map((entry) => entry.article.id)).toEqual(["a", "b"]);

    app.openedAt = new Map([["a", 30]]);
    const third = app.historyEntries;
    expect(third).not.toBe(second);
    expect(third.map((entry) => entry.article.id)).toEqual(["a"]);

    expect(find).not.toHaveBeenCalled();
    find.mockRestore();
  });

  it("builds the history index once per article change", () => {
    const a = article("a", "2025-01-01");
    const b = article("b", "2025-01-02");
    let reads = 0;
    for (const item of [a, b]) {
      const id = item.id;
      Object.defineProperty(item, "id", {
        get() {
          reads += 1;
          return id;
        },
      });
    }

    const app = makeApp();
    app.articles = [a, b];
    app.openedAt = new Map([
      ["a", 1],
      ["b", 2],
    ]);

    const first = app.historyEntries;
    expect(first[0]?.article).toBe(b);
    expect(first[1]?.article).toBe(a);
    expect(reads).toBe(2);

    app.section = "sources";
    expect(app.historyEntries).toBe(first);
    expect(reads).toBe(2);

    app.articles = [a, b];
    expect(app.historyEntries).not.toBe(first);
    expect(reads).toBe(4);
  });

  it("counts unread articles once per article change", () => {
    const tracked = article("a", "2025-01-01");
    let reads = 0;
    Object.defineProperty(tracked, "unread", {
      get() {
        reads += 1;
        return true;
      },
    });

    const app = makeApp();
    app.articles = [tracked];

    expect(app.unreadCount).toBe(1);
    expect(app.unreadCount).toBe(1);
    expect(reads).toBe(1);

    app.section = "sources";
    expect(app.unreadCount).toBe(1);
    expect(reads).toBe(1);

    app.articles = [tracked];
    expect(app.unreadCount).toBe(1);
    expect(reads).toBe(2);
  });

  it("memoizes journal ids and the filter label", () => {
    const app = makeApp();
    app.scope = "unread";

    const ids = app.journalIds;
    const label = app.filterLabel;
    expect(label).toBe("Unread");

    app.journalInfoOpen = true;
    expect(app.journalIds).toBe(ids);
    expect(app.filterLabel).toBe(label);

    app.journalEntries = [journalEntry("e1", "a")];
    expect(app.journalIds).not.toBe(ids);

    app.scope = "read";
    expect(app.filterLabel).not.toBe(label);
    expect(app.filterLabel).toBe("Read");

    app.section = "saved";
    expect(app.filterLabel).toBe("All");

    app.savedFilter = "journal";
    expect(app.filterLabel).toBe("Journals");
  });
});

describe("grace card", () => {
  it("keeps an opened read card visible in Unread", () => {
    const app = makeApp();
    app.scope = "unread";
    app.graceId = "a";

    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["a"] }));

    const visible = app.visible;
    expect(visible.map((item) => item.id)).toContain("a");
    expect(byId(visible, "a").unread).toBe(false);
  });

  it("replaces the grace card without accumulating", () => {
    const app = makeApp();
    app.scope = "unread";
    app.graceId = "a";
    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["a"] }));

    app.graceId = "b";
    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["b"] }));

    expect(app.visible.map((item) => item.id)).toEqual(["b"]);
  });

  it("keeps a starred post in Saved after it is read", () => {
    const app = makeApp();
    app.onToggleSave(
      new CustomEvent("ik-toggle-save", {
        detail: { id: "a", starred: true },
      }),
    );
    app.graceId = "a";

    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["a"] }));

    const saved = app.savedCollection;
    expect(saved.map((item) => item.id)).toEqual(["a"]);
    expect(byId(saved, "a").unread).toBe(false);
  });

  it("clears on a scope change", () => {
    const app = makeApp();
    app.graceId = "a";

    app.setScope("read");

    expect(app.graceId).toBeNull();
  });

  it("clears on a source change", () => {
    const app = makeApp();
    app.graceId = "a";

    app.setSource("feed");

    expect(app.graceId).toBeNull();
  });

  it("clears on a section change", () => {
    const app = makeApp();
    app.graceId = "a";

    app.onSectionChange(
      new CustomEvent("valuechange", { detail: { value: "saved" } }),
    );

    expect(app.graceId).toBeNull();
  });

  it("clears on a cache rebuild", () => {
    const app = makeApp();
    app.graceId = "a";

    app.syncArticlesFromState();

    expect(app.graceId).toBeNull();
  });
});

describe("grace card during a refresh", () => {
  it("retains the opened article when a cache rebuild drops it", () => {
    const app = makeApp();
    app.scope = "unread";
    app.postOpen = true;
    app.graceId = "a";
    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["a"] }));
    const before = byId(app.articles, "a");

    app.cache = { feed: [article("b", "2025-01-02")] };
    app.syncArticlesFromState();

    expect(app.graceId).toBe("a");
    expect(app.graceClearPending).toBe(true);
    expect(byId(app.articles, "a")).toBe(before);
    expect(app.visible.map((item) => item.id)).toContain("a");
  });

  it("uses same-id refreshed content while the dialog is open", () => {
    const app = makeApp();
    app.scope = "unread";
    app.postOpen = true;
    app.graceId = "a";
    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["a"] }));

    app.cache = {
      feed: [
        article("a", "2025-01-01", { title: "Updated" }),
        article("b", "2025-01-02"),
      ],
    };
    app.syncArticlesFromState();

    expect(byId(app.articles, "a").title).toBe("Updated");
    expect(app.graceClearPending).toBe(true);
  });

  it("keeps the grace card on close start and clears it on completion", () => {
    const app = makeApp();
    app.scope = "unread";
    app.postOpen = true;
    app.graceId = "a";
    app.onMarkRead(new CustomEvent("ik-mark-read", { detail: ["a"] }));
    app.cache = { feed: [article("b", "2025-01-02")] };
    app.syncArticlesFromState();

    app.onPostClosed();

    expect(app.graceId).toBe("a");
    expect(app.graceClearPending).toBe(true);

    app.onPostClosedComplete();

    expect(app.graceId).toBeNull();
    expect(app.graceClearPending).toBe(false);
    expect(app.articles.map((item) => item.id)).toEqual(["b"]);
  });
});

describe("write failures", () => {
  it("rolls back a Journal entry when the write fails", async () => {
    const app = new IkApp() as unknown as TestApp;
    app.articles = [article("a", "2026-01-01")];
    app.journalEntries = [];

    vi.mocked(saveJournal).mockRejectedValueOnce(new Error("disk"));

    const saved = await app.addJournalFromDialog({
      articleId: "a",
      body: "note",
      submissionId: "s1",
    });

    expect(saved).toBe(false);
    expect(app.journalEntries).toHaveLength(0);
    expect(app.writeError).toBeNull();

    vi.mocked(saveJournal).mockResolvedValueOnce();
    const retried = await app.addJournalFromDialog({
      articleId: "a",
      body: "note",
      submissionId: "s2",
    });

    expect(retried).toBe(true);
    expect(app.journalEntries).toHaveLength(1);
  });

  it("surfaces a reading-state write failure and retries", async () => {
    const app = new IkApp() as unknown as TestApp;
    app.articles = [article("a", "2026-01-01")];

    vi.mocked(saveReadingState).mockRejectedValueOnce(new Error("disk"));
    app.markOpened(app.articles[0]!);

    await vi.waitFor(() => {
      expect(app.writeError?.kind).toBe("reading");
    });

    vi.mocked(saveReadingState).mockResolvedValueOnce();
    app.retryWrite();

    await vi.waitFor(() => {
      expect(app.writeError).toBeNull();
    });
  });
});

describe("mindful timer ticks", () => {
  it("does nothing while the board is paused", () => {
    const app = makeApp();
    delete (app as unknown as { pauseMindful?: unknown }).pauseMindful;
    app.mindful = createMindfulState(Date.now());
    app.section = "sources";
    const before = app.mindful;

    app.tickMindful();

    expect(app.mindful).toBe(before);
  });

  it("does nothing in Unlimited mode", () => {
    const app = makeApp();
    app.mindful = {
      ...createMindfulState(Date.now() - 60_000),
      mode: "unlimited",
    };
    app.section = "board";
    const before = app.mindful;

    app.tickMindful();

    expect(app.mindful).toBe(before);
  });

  it("resets the clock on the first active tick, then drains", () => {
    const app = makeApp();
    app.mindful = createMindfulState(Date.now());
    app.section = "board";
    const remaining = app.mindful.remainingMs;

    app.tickMindful();
    expect(app.mindful.remainingMs).toBe(remaining);

    app.mindful = { ...app.mindful, updatedAt: Date.now() - 5_000 };
    app.tickMindful();
    expect(app.mindful.remainingMs).toBeLessThan(remaining);
    expect(app.mindful.remainingMs).toBeGreaterThan(remaining - 6_000);
  });
});

describe("write flushing", () => {
  it("waits for the reading, Journal, and feed chains", async () => {
    const app = new IkApp() as unknown as TestApp;

    let releaseReading!: () => void;
    let releaseJournal!: () => void;
    let releasePersist!: () => void;
    app.readingChain = new Promise<void>((resolve) => {
      releaseReading = resolve;
    });
    app.persistChain = new Promise<void>((resolve) => {
      releasePersist = resolve;
    });
    app.journalWrite = new Promise<void>((resolve) => {
      releaseJournal = resolve;
    });

    let flushed = false;
    const flush = app.flushWrites().then(() => {
      flushed = true;
    });

    await Promise.resolve();
    expect(flushed).toBe(false);

    releaseReading();
    await Promise.resolve();
    expect(flushed).toBe(false);

    releaseJournal();
    await Promise.resolve();
    expect(flushed).toBe(false);

    releasePersist();
    await flush;
    expect(flushed).toBe(true);
  });

  it("flushes on visibilitychange and pagehide", async () => {
    const app = new IkApp();
    document.body.append(app);
    await app.updateComplete;

    const flush = vi
      .spyOn(
        app as unknown as { flushWrites: () => Promise<void> },
        "flushWrites",
      )
      .mockResolvedValue(undefined);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });

    document.dispatchEvent(new Event("visibilitychange"));
    expect(flush).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("pagehide"));
    expect(flush).toHaveBeenCalledTimes(2);

    flush.mockRestore();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    app.remove();
  });
});

describe("Journal deletion writes", () => {
  it("restores the entry when the write fails", async () => {
    const app = new IkApp() as unknown as TestApp;
    app.journalEntries = [
      {
        id: "e1",
        articleId: "a",
        body: "note",
        createdAt: "2026-01-01T00:00:00.000Z",
        articleTitle: "A",
        feedTitle: "Feed",
        articlePublishedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    vi.mocked(saveJournal).mockRejectedValueOnce(new Error("disk"));

    const saved = await app.deleteJournalFromDialog({
      entryId: "e1",
      operationId: "op1",
    });

    expect(saved).toBe(false);
    expect(app.journalEntries.map((entry) => entry.id)).toEqual(["e1"]);
  });

  it("removes the entry when the write succeeds", async () => {
    const app = new IkApp() as unknown as TestApp;
    app.journalEntries = [
      {
        id: "e1",
        articleId: "a",
        body: "note",
        createdAt: "2026-01-01T00:00:00.000Z",
        articleTitle: "A",
        feedTitle: "Feed",
        articlePublishedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const saved = await app.deleteJournalFromDialog({
      entryId: "e1",
      operationId: "op2",
    });

    expect(saved).toBe(true);
    expect(app.journalEntries).toHaveLength(0);
  });
});

describe("feed-state writes", () => {
  it("does not start the next write while a sibling is pending", async () => {
    const app = new IkApp() as unknown as TestApp;

    let releaseCache!: () => void;
    vi.mocked(saveFeeds).mockRejectedValueOnce(new Error("disk"));
    vi.mocked(saveArticleCache).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseCache = resolve;
        }),
    );

    app.persistState();
    await vi.waitFor(() => {
      expect(saveArticleCache).toHaveBeenCalledTimes(1);
    });

    app.persistState();
    let flushed = false;
    const flush = app.flushWrites().then(() => {
      flushed = true;
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saveArticleCache).toHaveBeenCalledTimes(1);
    expect(flushed).toBe(false);

    releaseCache();
    await flush;
    await vi.waitFor(() => {
      expect(saveArticleCache).toHaveBeenCalledTimes(2);
    });
  });

  it("surfaces the failure only after both siblings settle", async () => {
    const app = new IkApp() as unknown as TestApp;

    let releaseCache!: () => void;
    vi.mocked(saveFeeds).mockRejectedValueOnce(new Error("disk"));
    vi.mocked(saveArticleCache).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseCache = resolve;
        }),
    );

    app.persistState();
    await vi.waitFor(() => {
      expect(saveArticleCache).toHaveBeenCalledTimes(1);
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(app.writeError).toBeNull();

    releaseCache();
    await vi.waitFor(() => {
      expect(app.writeError?.kind).toBe("state");
    });
  });

  it("flushes after a rejected chain without leaking a rejection", async () => {
    const app = new IkApp() as unknown as TestApp;

    app.readingChain = Promise.reject(new Error("disk"));
    let releaseJournal!: () => void;
    app.journalWrite = new Promise<void>((resolve) => {
      releaseJournal = resolve;
    });

    let flushed = false;
    const flush = app.flushWrites().then(() => {
      flushed = true;
    });

    await Promise.resolve();
    expect(flushed).toBe(false);

    releaseJournal();
    await flush;
    expect(flushed).toBe(true);
  });
});

describe("announcements", () => {
  it("renders each queued message between clears", async () => {
    const app = new IkApp() as unknown as HTMLElement & {
      updateComplete: Promise<unknown>;
      announce: (kind: "status" | "alert", message: string) => void;
      announceQueue: Promise<void>;
    };
    document.body.append(app);
    await app.updateComplete;

    const region = app.querySelector(".ik-live--alert");
    expect(region).not.toBeNull();

    const seen: string[] = [];
    const observer = new MutationObserver(() => {
      seen.push((region?.textContent ?? "").trim());
    });
    observer.observe(region!, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    app.announce("alert", "same message");
    app.announce("alert", "same message");
    await app.announceQueue;
    await app.updateComplete;
    observer.disconnect();

    // Exact cycle: first message, clear, repeated message.
    expect(seen).toEqual(["same message", "", "same message"]);
    app.remove();
  });
});

describe("feed avatar persistence", () => {
  const feed = (): Feed => ({
    id: "f1",
    url: "https://example.com/feed.xml",
    title: "Example",
    color: "#f1d80a",
    addedAt: "2025-01-01T00:00:00.000Z",
  });

  it("settles only after the feed write completes", async () => {
    const app = makeApp();
    app.feeds = [feed()];

    let release: (() => void) | undefined;
    vi.mocked(saveFeeds).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );

    const results: Array<{ ok: boolean; error?: string }> = [];
    const pending = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,abc",
      settle: (result) => results.push(result),
    });

    expect(app.feeds[0].customIcon).toBe("data:image/webp;base64,abc");
    await vi.waitFor(() => expect(release).toBeDefined());
    expect(results).toEqual([]);

    release?.();
    await pending;
    expect(results).toEqual([{ ok: true }]);
  });

  it("reverts and reports when the feed write fails", async () => {
    const app = makeApp();
    app.feeds = [feed()];
    vi.mocked(saveFeeds).mockRejectedValueOnce(new Error("quota exceeded"));

    const results: Array<{ ok: boolean; error?: string }> = [];
    await app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,abc",
      settle: (result) => results.push(result),
    });

    expect(app.feeds[0].customIcon).toBeUndefined();
    expect(results).toEqual([{ ok: false, error: "quota exceeded" }]);
  });

  it("rolls two failed writes back to the last committed avatar", async () => {
    const app = makeApp();
    app.feeds = [feed()];
    (
      app as unknown as {
        committedIcons: Map<string, string | undefined>;
      }
    ).committedIcons.set("f1", "data:image/webp;base64,committed");
    vi.mocked(saveFeeds)
      .mockRejectedValueOnce(new Error("one"))
      .mockRejectedValueOnce(new Error("two"));

    const one = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,one",
      opId: 1,
    });
    const two = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,two",
      opId: 2,
    });
    await one;
    await two;

    expect(app.feeds[0].customIcon).toBe("data:image/webp;base64,committed");
  });

  it("does not let a full save queued before the avatar write optimistic state", async () => {
    const app = makeApp();
    app.feeds = [feed()];
    const committed = "data:image/webp;base64,committed";
    (
      app as unknown as {
        committedIcons: Map<string, string | undefined>;
      }
    ).committedIcons.set("f1", committed);

    const optimistic = "data:image/webp;base64,optimistic";
    const fullSaves: Feed[][] = [];
    let pendingFeeds: Feed[] | undefined;
    let releaseFirst: (() => void) | undefined;
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      pendingFeeds = feeds;
      if (releaseFirst === undefined) {
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      return feeds[0]?.customIcon === optimistic
        ? Promise.reject(new Error("avatar write failed"))
        : Promise.resolve();
    });
    vi.mocked(saveArticleCache).mockImplementation(async () => {
      // persistState invokes the feed and cache writes together; the pair
      // identifies a full save, as opposed to an avatar-only feed write.
      if (pendingFeeds) {
        fullSaves.push(pendingFeeds);
        pendingFeeds = undefined;
      }
    });

    const first = app.persistState();
    await vi.waitFor(() => expect(releaseFirst).toBeDefined());

    const queued = app.persistState();
    const avatar = app.setFeedAvatar({
      id: "f1",
      avatar: optimistic,
      opId: 1,
    });

    releaseFirst?.();
    await first;
    await queued.catch(() => undefined);
    await avatar;
    await app.persistChain;

    expect(fullSaves.map((feeds) => feeds[0]?.customIcon)).not.toContain(
      optimistic,
    );
    expect(fullSaves.at(-1)?.[0]?.customIcon).toBe(committed);
    expect(app.feeds[0]?.customIcon).toBe(committed);
  });

  it("rolls back before a queued full save reads state", async () => {
    const app = makeApp();
    app.feeds = [feed()];
    (
      app as unknown as {
        committedIcons: Map<string, string | undefined>;
      }
    ).committedIcons.set("f1", "data:image/webp;base64,committed");
    const saved: Feed[][] = [];
    vi.mocked(saveFeeds)
      .mockRejectedValueOnce(new Error("fail"))
      .mockImplementationOnce(async (feeds: Feed[]) => {
        saved.push(feeds);
      });

    const avatar = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,optimistic",
      opId: 1,
    });
    const queued = app.persistState().catch(() => undefined);
    await avatar;
    await queued;

    expect(saved[0]?.[0]?.customIcon).toBe("data:image/webp;base64,committed");
  });

  it("keeps a failed icon reset from being persisted by a queued full save", async () => {
    const app = makeApp();
    const committed = "data:image/webp;base64,committed";
    app.feeds = [{ ...feed(), customIcon: committed, avatarRevision: 1 }];
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      resetFeedIcon: (id: string) => Promise<void>;
      refreshFeedWithResult: (
        feed: Feed,
        options?: { awaitIcon?: boolean },
      ) => Promise<{ feed: Feed; discoveredIcon?: string }>;
    };
    internal.committedIcons.set("f1", committed);
    internal.refreshFeedWithResult = async () => ({
      feed: app.feeds[0]!,
      discoveredIcon: "https://example.com/icon.png",
    });

    const saved: Feed[][] = [];
    let releaseFirst: (() => void) | undefined;
    let call = 0;
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      call += 1;
      if (call === 1) {
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      // The reset's own write fails; a later full save must not persist the
      // optimistic removal in the meantime.
      if (call === 2) return Promise.reject(new Error("reset write failed"));
      saved.push(feeds);
      return Promise.resolve();
    });

    const first = app.persistState();
    await vi.waitFor(() => expect(releaseFirst).toBeDefined());

    const reset = internal.resetFeedIcon("f1");
    await vi.waitFor(() => expect(app.feeds[0]?.customIcon).toBeUndefined());
    const queued = app.persistState();

    releaseFirst?.();
    await first;
    await reset;
    await queued.catch(() => undefined);
    await app.persistChain;

    expect(saved.at(-1)?.[0]?.customIcon).toBe(committed);
    expect(app.feeds[0]?.customIcon).toBe(committed);
  });

  it("keeps a reset write from carrying a newer optimistic avatar", async () => {
    const app = makeApp();
    const committed = "data:image/webp;base64,committed";
    app.feeds = [{ ...feed(), customIcon: committed, avatarRevision: 1 }];
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      resetFeedIcon: (id: string) => Promise<void>;
      refreshFeedWithResult: (
        feed: Feed,
        options?: { awaitIcon?: boolean },
      ) => Promise<{ feed: Feed; discoveredIcon?: string }>;
    };
    internal.committedIcons.set("f1", committed);
    internal.refreshFeedWithResult = async () => ({
      feed: app.feeds[0]!,
      discoveredIcon: "https://example.com/icon.png",
    });

    const saved: Feed[][] = [];
    let releaseFirst: (() => void) | undefined;
    let call = 0;
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      call += 1;
      if (call === 1) {
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      if (call === 3) return Promise.reject(new Error("avatar failed"));
      saved.push(feeds);
      return Promise.resolve();
    });

    const first = app.persistState();
    await vi.waitFor(() => expect(releaseFirst).toBeDefined());

    const reset = internal.resetFeedIcon("f1");
    await vi.waitFor(() => expect(app.feeds[0]?.customIcon).toBeUndefined());
    const avatar = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,newer",
      opId: 1,
    });

    releaseFirst?.();
    await first;
    await reset;
    await avatar;
    await app.persistChain;

    expect(saved.map((feeds) => feeds[0]?.customIcon)).not.toContain(
      "data:image/webp;base64,newer",
    );
    expect(app.feeds[0]?.customIcon).toBeUndefined();
  });

  it("does not let overlapping avatars persist a failed newer value", async () => {
    const app = makeApp();
    const committed = "data:image/webp;base64,committed";
    app.feeds = [{ ...feed(), customIcon: committed, avatarRevision: 1 }];
    (
      app as unknown as {
        committedIcons: Map<string, string | undefined>;
      }
    ).committedIcons.set("f1", committed);

    const saved: Feed[][] = [];
    let releaseFirst: (() => void) | undefined;
    let call = 0;
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      call += 1;
      if (call === 1) {
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      if (call === 3) return Promise.reject(new Error("newer failed"));
      saved.push(feeds);
      return Promise.resolve();
    });

    const first = app.persistState();
    await vi.waitFor(() => expect(releaseFirst).toBeDefined());

    const one = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,one",
      opId: 1,
    });
    const two = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,two",
      opId: 2,
    });

    releaseFirst?.();
    await first;
    await one;
    await two;
    await app.persistChain;

    expect(saved.map((feeds) => feeds[0]?.customIcon)).not.toContain(
      "data:image/webp;base64,two",
    );
    expect(app.feeds[0]?.customIcon).toBe("data:image/webp;base64,one");
  });

  it("masks another feed's pending avatar in a feed write", async () => {
    const app = makeApp();
    const oneCommitted = "data:image/webp;base64,one-committed";
    const twoCommitted = "data:image/webp;base64,two-committed";
    app.feeds = [
      { ...feed(), id: "f1", customIcon: oneCommitted, avatarRevision: 1 },
      {
        ...feed(),
        id: "f2",
        title: "Second",
        url: "https://example.com/second.xml",
        customIcon: twoCommitted,
        avatarRevision: 1,
      },
    ];
    (
      app as unknown as {
        committedIcons: Map<string, string | undefined>;
      }
    ).committedIcons.set("f1", oneCommitted);
    (
      app as unknown as {
        committedIcons: Map<string, string | undefined>;
      }
    ).committedIcons.set("f2", twoCommitted);

    const saved: Feed[][] = [];
    let releaseFirst: (() => void) | undefined;
    let call = 0;
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      call += 1;
      if (call === 1) {
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      if (call === 3) return Promise.reject(new Error("second failed"));
      saved.push(feeds);
      return Promise.resolve();
    });

    const first = app.persistState();
    await vi.waitFor(() => expect(releaseFirst).toBeDefined());

    const one = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,one",
      opId: 1,
    });
    const two = app.setFeedAvatar({
      id: "f2",
      avatar: "data:image/webp;base64,two",
      opId: 1,
    });

    releaseFirst?.();
    await first;
    await one;
    await two;
    await app.persistChain;

    const written = saved[0] ?? [];
    expect(written.find((feed) => feed.id === "f1")?.customIcon).toBe(
      "data:image/webp;base64,one",
    );
    expect(written.find((feed) => feed.id === "f2")?.customIcon).toBe(
      twoCommitted,
    );
    expect(app.feeds.find((feed) => feed.id === "f2")?.customIcon).toBe(
      twoCommitted,
    );
  });

  it("keeps both cross-feed avatars when overlapping writes succeed", async () => {
    const app = makeApp();
    const oneCommitted = "data:image/webp;base64,one-committed";
    const twoCommitted = "data:image/webp;base64,two-committed";
    app.feeds = [
      { ...feed(), id: "f1", customIcon: oneCommitted, avatarRevision: 1 },
      {
        ...feed(),
        id: "f2",
        title: "Second",
        url: "https://example.com/second.xml",
        customIcon: twoCommitted,
        avatarRevision: 1,
      },
    ];
    (
      app as unknown as {
        committedIcons: Map<string, string | undefined>;
      }
    ).committedIcons.set("f1", oneCommitted);
    (
      app as unknown as {
        committedIcons: Map<string, string | undefined>;
      }
    ).committedIcons.set("f2", twoCommitted);

    const saved: Feed[][] = [];
    vi.mocked(saveFeeds).mockImplementation(async (feeds: Feed[]) => {
      saved.push(feeds);
    });

    // f2 lands first; f1's snapshot must not revert it to the old value.
    const two = app.setFeedAvatar({
      id: "f2",
      avatar: "data:image/webp;base64,two",
      opId: 1,
    });
    const one = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,one",
      opId: 1,
    });
    await Promise.all([two, one]);
    await app.persistChain;

    const last = saved.at(-1) ?? [];
    expect(last.find((feed) => feed.id === "f2")?.customIcon).toBe(
      "data:image/webp;base64,two",
    );
    expect(app.feeds.find((feed) => feed.id === "f2")?.customIcon).toBe(
      "data:image/webp;base64,two",
    );
  });

  it("does not let a sibling write restore a reset avatar", async () => {
    const app = makeApp();
    const committed = "data:image/webp;base64,committed";
    const secondCommitted = "data:image/webp;base64,second-committed";
    app.feeds = [
      { ...feed(), id: "f1", customIcon: committed, avatarRevision: 1 },
      {
        ...feed(),
        id: "f2",
        title: "Second",
        url: "https://example.com/second.xml",
        customIcon: secondCommitted,
        avatarRevision: 1,
      },
    ];
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      resetFeedIcon: (id: string) => Promise<void>;
      refreshFeedWithResult: (
        feed: Feed,
        options?: { awaitIcon?: boolean },
      ) => Promise<{ feed: Feed; discoveredIcon?: string }>;
    };
    internal.committedIcons.set("f1", committed);
    internal.committedIcons.set("f2", secondCommitted);
    internal.refreshFeedWithResult = async () => ({
      feed: app.feeds[0]!,
      discoveredIcon: "https://example.com/icon.png",
    });

    const saved: Feed[][] = [];
    let releaseReset: (() => void) | undefined;
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      saved.push(feeds);
      if (releaseReset === undefined) {
        return new Promise<void>((resolve) => {
          releaseReset = resolve;
        });
      }
      return Promise.resolve();
    });

    const reset = internal.resetFeedIcon("f1");
    await vi.waitFor(() => expect(releaseReset).toBeDefined());
    const two = app.setFeedAvatar({
      id: "f2",
      avatar: "data:image/webp;base64,two",
      opId: 1,
    });
    releaseReset?.();
    await reset;
    await two;
    await app.persistChain;

    const last = saved.at(-1) ?? [];
    expect(last.find((feed) => feed.id === "f1")?.customIcon).toBeUndefined();
    expect(
      app.feeds.find((feed) => feed.id === "f1")?.customIcon,
    ).toBeUndefined();
  });

  it("masks every committed icon field for a pending sibling", () => {
    const app = makeApp();
    const committedAvatar = "data:image/webp;base64,committed";
    app.feeds = [
      {
        ...feed(),
        icon: "https://example.com/new.png",
        iconVersion: 8,
        avatarRevision: 3,
      },
    ];
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      pendingAvatarFeeds: Map<
        string,
        {
          token: symbol;
          baseline: string | undefined;
          committed: {
            icon?: string;
            iconVersion?: number;
            avatarRevision?: number;
          };
        }
      >;
      feedWriteSnapshot: () => Feed[];
    };
    internal.committedIcons.set("f1", committedAvatar);
    internal.pendingAvatarFeeds.set("f1", {
      token: Symbol("reset"),
      baseline: committedAvatar,
      committed: {
        icon: "https://example.com/old.png",
        iconVersion: 2,
        avatarRevision: 1,
      },
    });

    const snapshot = internal.feedWriteSnapshot()[0]!;
    expect(snapshot.icon).toBe("https://example.com/old.png");
    expect(snapshot.iconVersion).toBe(2);
    expect(snapshot.avatarRevision).toBe(1);
    expect(snapshot.customIcon).toBe(committedAvatar);
  });

  it("queues a corrective full save after a masked transaction", async () => {
    const app = makeApp();
    const committed = "data:image/webp;base64,committed";
    const token = Symbol("reset");
    app.feeds = [
      {
        ...feed(),
        customIcon: committed,
        icon: "https://example.com/new-icon.png",
        iconVersion: 3,
        avatarRevision: 2,
      },
    ];
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      pendingAvatarFeeds: Map<
        string,
        {
          token: symbol;
          baseline: string | undefined;
          committed: {
            icon?: string;
            iconVersion?: number;
            avatarRevision?: number;
          };
        }
      >;
      queueCorrectiveSave: () => void;
      finishAvatarTransaction: (id: string, token: symbol) => void;
    };
    internal.committedIcons.set("f1", committed);
    internal.pendingAvatarFeeds.set("f1", {
      token,
      baseline: committed,
      committed: {
        icon: "https://example.com/old-icon.png",
        iconVersion: 2,
        avatarRevision: 1,
      },
    });

    const saved: Feed[][] = [];
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      saved.push(feeds.map((item) => ({ ...item })));
      return Promise.resolve();
    });

    internal.queueCorrectiveSave();
    // The failed transaction rolls back before the corrective save runs.
    app.feeds = app.feeds.map((item) =>
      item.id === "f1"
        ? {
            ...item,
            customIcon: committed,
            icon: "https://example.com/old-icon.png",
            iconVersion: 2,
            avatarRevision: 1,
          }
        : item,
    );
    internal.finishAvatarTransaction("f1", token);
    await app.persistChain;

    const last = saved.at(-1) ?? [];
    expect(last.find((item) => item.id === "f1")?.customIcon).toBe(committed);
    expect(last.find((item) => item.id === "f1")?.icon).toBe(
      "https://example.com/old-icon.png",
    );
    expect(last.find((item) => item.id === "f1")?.iconVersion).toBe(2);
    expect(last.find((item) => item.id === "f1")?.avatarRevision).toBe(1);
  });

  it("does not announce an avatar the editor discarded", async () => {
    const app = makeApp();
    app.feeds = [feed()];

    await app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,discarded",
      opId: 1,
      settle: () => false,
    });
    await (app as unknown as { announceQueue: Promise<void> }).announceQueue;

    const liveStatus = (app as unknown as { liveStatus: string }).liveStatus;
    expect(liveStatus).not.toContain("Source avatar updated.");
  });

  it("restores the avatar when a failed reset loses the icon race", async () => {
    const app = makeApp();
    const committed = "data:image/webp;base64,committed";
    app.feeds = [{ ...feed(), customIcon: committed, avatarRevision: 1 }];
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      resetFeedIcon: (id: string) => Promise<void>;
      refreshFeedWithResult: (
        feed: Feed,
        options?: { awaitIcon?: boolean },
      ) => Promise<{ feed: Feed; discoveredIcon?: string }>;
    };
    internal.committedIcons.set("f1", committed);
    internal.refreshFeedWithResult = async () => ({
      feed: app.feeds[0]!,
      discoveredIcon: "https://example.com/icon.png",
    });

    let rejectReset: ((error: Error) => void) | undefined;
    vi.mocked(saveFeeds).mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectReset = reject;
        }),
    );

    const reset = internal.resetFeedIcon("f1");
    await vi.waitFor(() => expect(rejectReset).toBeDefined());

    // A concurrent refresh wins the icon fields while the reset write is open.
    app.feeds = app.feeds.map((feed) =>
      feed.id === "f1"
        ? { ...feed, icon: "https://example.com/new.png", iconVersion: 99 }
        : feed,
    );
    rejectReset?.(new Error("disk"));
    await reset;

    expect(app.feeds[0]?.customIcon).toBe(committed);
    expect(app.feeds[0]?.icon).toBe("https://example.com/new.png");
  });

  it("restores the last committed avatar when an avatar and reset both fail", async () => {
    const app = makeApp();
    const committed = "data:image/webp;base64,committed";
    app.feeds = [{ ...feed(), customIcon: committed, avatarRevision: 1 }];
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      resetFeedIcon: (id: string) => Promise<void>;
      refreshFeedWithResult: (
        feed: Feed,
        options?: { awaitIcon?: boolean },
      ) => Promise<{ feed: Feed; discoveredIcon?: string }>;
    };
    internal.committedIcons.set("f1", committed);
    internal.refreshFeedWithResult = async () => ({
      feed: app.feeds[0]!,
      discoveredIcon: "https://example.com/icon.png",
    });

    let rejectAvatar: ((error: Error) => void) | undefined;
    let rejectReset: ((error: Error) => void) | undefined;
    let call = 0;
    vi.mocked(saveFeeds).mockImplementation(() => {
      call += 1;
      if (call === 1) {
        return new Promise<void>((_, reject) => {
          rejectAvatar = reject;
        });
      }
      return new Promise<void>((_, reject) => {
        rejectReset = reject;
      });
    });

    const avatar = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,newer",
      opId: 1,
    });
    await vi.waitFor(() => expect(rejectAvatar).toBeDefined());

    const reset = internal.resetFeedIcon("f1");
    await vi.waitFor(() => expect(app.feeds[0]?.customIcon).toBeUndefined());
    rejectAvatar?.(new Error("avatar failed"));
    await avatar;
    await vi.waitFor(() => expect(rejectReset).toBeDefined());
    rejectReset?.(new Error("reset failed"));
    await reset;
    await app.persistChain;

    expect(app.feeds[0]?.customIcon).toBe(committed);
  });

  it("keeps the last successful write after a later failure", async () => {
    const app = makeApp();
    app.feeds = [feed()];
    vi.mocked(saveFeeds)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("late"));

    await app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,kept",
      opId: 1,
    });
    await app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,lost",
      opId: 2,
    });

    expect(app.feeds[0].customIcon).toBe("data:image/webp;base64,kept");
  });

  it("keeps an article-cache failure after a feed-only avatar save", async () => {
    const app = makeApp();
    app.feeds = [feed()];
    vi.mocked(saveArticleCache).mockRejectedValueOnce(new Error("cache full"));

    await app.persistState().catch(() => undefined);
    expect(app.writeError?.message).toBe("Article data could not be saved.");

    await app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,abc",
      settle: () => true,
    });
    expect(app.writeError?.message).toBe("Article data could not be saved.");

    vi.mocked(saveArticleCache).mockResolvedValue(undefined);
    app.retryWrite();
    await app.persistChain;
    expect(app.writeError).toBeNull();
  });

  it("ignores a stale avatar write after remove and re-add", async () => {
    const app = makeApp();
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      feedInstances: Map<string, number>;
      iconSeq: Map<string, number>;
      iconSequence: number;
      removeFeed: (id: string) => void;
      createFeed: (seed: { title: string; xmlUrl: string }) => Feed;
    };
    const first = internal.createFeed({
      title: "First",
      xmlUrl: "https://example.com/feed.xml",
    });
    app.feeds = [first];
    internal.feedInstances.set(first.id, 1);
    internal.committedIcons.set(first.id, undefined);
    internal.iconSeq.set(first.id, 7);
    internal.iconSequence = 7;

    const writes: Feed[][] = [];
    let release: (() => void) | undefined;
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      writes.push(feeds);
      if (release === undefined) {
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return Promise.resolve();
    });

    const pending = app.setFeedAvatar({
      id: first.id,
      avatar: "data:image/webp;base64,old",
      opId: 1,
    });
    await vi.waitFor(() => expect(release).toBeDefined());

    internal.removeFeed(first.id);
    const readded = internal.createFeed({
      title: "Re-added",
      xmlUrl: "https://example.com/feed.xml",
    });
    app.feeds = [readded];
    internal.feedInstances.set(
      readded.id,
      (internal.feedInstances.get(readded.id) ?? 0) + 1,
    );
    release?.();
    await pending;
    await app.persistChain;

    // The in-flight write may carry the old instance, but the follow-up must
    // persist the re-added source.
    expect(writes.at(-1)?.[0]?.id).toBe(readded.id);
    expect(writes.at(-1)?.[0]?.title).toBe("Re-added");
    expect(writes.at(-1)?.[0]?.customIcon).toBeUndefined();
    expect(app.feeds[0]?.id).toBe(readded.id);
    expect(app.feeds[0]?.customIcon).toBeUndefined();
    expect(internal.feedInstances.get(readded.id)).toBeGreaterThan(1);
    expect(internal.iconSeq.get(readded.id)).toBe(7);
    expect(internal.iconSequence).toBe(7);

    // A later failed write must not resurrect the old instance's committed icon.
    vi.mocked(saveFeeds).mockRejectedValueOnce(new Error("later"));
    await app.setFeedAvatar({
      id: readded.id,
      avatar: "data:image/webp;base64,new",
      opId: 2,
    });
    expect(app.feeds[0]?.customIcon).toBeUndefined();
  });

  it("does not let a removed failed source resurrect its committed icon", async () => {
    const app = makeApp();
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      feedInstances: Map<string, number>;
      createFeed: (seed: { title: string; xmlUrl: string }) => Feed;
      onRemoveFailed: () => void;
    };
    const first = internal.createFeed({
      title: "First",
      xmlUrl: "https://example.com/feed.xml",
    });
    app.feeds = [
      {
        ...first,
        lastError: {
          code: "network",
          message: "down",
          at: "2025-01-01T00:00:00.000Z",
        },
      },
    ];
    internal.feedInstances.set(first.id, 1);
    internal.committedIcons.set(first.id, undefined);

    let release: (() => void) | undefined;
    vi.mocked(saveFeeds).mockImplementation((feeds: Feed[]) => {
      if (release === undefined) {
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return Promise.resolve();
    });

    const pending = app.setFeedAvatar({
      id: first.id,
      avatar: "data:image/webp;base64,old",
      opId: 1,
    });
    await vi.waitFor(() => expect(release).toBeDefined());

    internal.onRemoveFailed();
    release?.();
    await pending;
    await app.persistChain;

    const readded = internal.createFeed({
      title: "Re-added",
      xmlUrl: "https://example.com/feed.xml",
    });
    app.feeds = [readded];
    internal.feedInstances.set(
      readded.id,
      (internal.feedInstances.get(readded.id) ?? 0) + 1,
    );

    vi.mocked(saveFeeds).mockRejectedValueOnce(new Error("later"));
    await app.setFeedAvatar({
      id: readded.id,
      avatar: "data:image/webp;base64,new",
      opId: 2,
    });
    expect(app.feeds[0]?.customIcon).toBeUndefined();
  });

  it("does not invalidate an avatar write for a duplicate OPML seed", async () => {
    const app = makeApp();
    const internal = app as unknown as {
      committedIcons: Map<string, string | undefined>;
      feedInstances: Map<string, number>;
      importOpml: (result: {
        feeds: Array<{ title: string; xmlUrl: string }>;
        duplicates: number;
        invalid: number;
        skipped: number;
      }) => Promise<void>;
      createFeed: (seed: { title: string; xmlUrl: string }) => Feed;
    };
    const existing = internal.createFeed({
      title: "Example",
      xmlUrl: "https://example.com/feed.xml",
    });
    app.feeds = [existing];
    internal.feedInstances.set(existing.id, 1);
    internal.committedIcons.set(existing.id, undefined);

    let rejectFirst: ((error: Error) => void) | undefined;
    vi.mocked(saveFeeds).mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectFirst = reject;
        }),
    );

    const pending = app.setFeedAvatar({
      id: existing.id,
      avatar: "data:image/webp;base64,optimistic",
      opId: 1,
    });
    await vi.waitFor(() => expect(rejectFirst).toBeDefined());

    await internal.importOpml({
      feeds: [{ title: "Duplicate", xmlUrl: "https://example.com/feed.xml" }],
      duplicates: 0,
      invalid: 0,
      skipped: 0,
    });

    rejectFirst?.(new Error("disk"));
    await pending;

    expect(app.feeds[0]?.customIcon).toBeUndefined();
  });

  it("keeps reading and cache failures independently retryable", async () => {
    const app = makeApp();
    app.feeds = [feed()];
    vi.mocked(saveReadingState).mockRejectedValueOnce(new Error("read"));
    delete (app as unknown as { persistReading?: () => void }).persistReading;
    app.persistReading();
    await app.readingChain;
    await vi.waitFor(() =>
      expect(app.writeError?.message).toContain("Reading state"),
    );

    vi.mocked(saveArticleCache).mockRejectedValueOnce(new Error("cache"));
    await app.persistState().catch(() => undefined);

    expect(app.writeError?.message).toContain("Reading state");
    expect(app.writeError?.message).toContain("Article data");

    vi.mocked(saveReadingState).mockResolvedValue(undefined);
    vi.mocked(saveArticleCache).mockResolvedValue(undefined);
    app.retryWrite();
    await app.readingChain;
    await app.persistChain;

    expect(app.writeError).toBeNull();
  });

  it("does not let a stale failed write revert a newer avatar", async () => {
    const app = makeApp();
    app.feeds = [feed()];

    let rejectFirst: ((error: Error) => void) | undefined;
    let resolveSecond: (() => void) | undefined;
    vi.mocked(saveFeeds)
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveSecond = resolve;
          }),
      );

    const first: Array<{ ok: boolean; error?: string }> = [];
    const second: Array<{ ok: boolean; error?: string }> = [];
    const one = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,one",
      opId: 1,
      settle: (result) => first.push(result),
    });
    const two = app.setFeedAvatar({
      id: "f1",
      avatar: "data:image/webp;base64,two",
      opId: 2,
      settle: (result) => second.push(result),
    });

    expect(app.feeds[0].customIcon).toBe("data:image/webp;base64,two");
    await vi.waitFor(() => expect(rejectFirst).toBeDefined());
    rejectFirst?.(new Error("quota exceeded"));
    await one;
    expect(app.feeds[0].customIcon).toBe("data:image/webp;base64,two");

    await vi.waitFor(() => expect(resolveSecond).toBeDefined());
    resolveSecond?.();
    await two;

    expect(app.feeds[0].customIcon).toBe("data:image/webp;base64,two");
    expect(first).toEqual([{ ok: false, error: "quota exceeded" }]);
    expect(second).toEqual([{ ok: true }]);
  });

  it("ignores a stale failure even when the newer value is identical", async () => {
    const app = makeApp();
    app.feeds = [feed()];

    let rejectFirst: ((error: Error) => void) | undefined;
    let resolveSecond: (() => void) | undefined;
    vi.mocked(saveFeeds)
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveSecond = resolve;
          }),
      );

    const same = "data:image/webp;base64,same";
    const one = app.setFeedAvatar({ id: "f1", avatar: same, opId: 1 });
    const two = app.setFeedAvatar({ id: "f1", avatar: same, opId: 2 });

    await vi.waitFor(() => expect(rejectFirst).toBeDefined());
    rejectFirst?.(new Error("quota exceeded"));
    await one;
    expect(app.feeds[0].customIcon).toBe(same);

    await vi.waitFor(() => expect(resolveSecond).toBeDefined());
    resolveSecond?.();
    await two;
    expect(app.feeds[0].customIcon).toBe(same);
  });
});

describe("feed display names", () => {
  const source = (): Feed => ({
    id: "f1",
    url: "https://example.com/feed.xml",
    title: "Example",
    color: "#f1d80a",
    addedAt: "2025-01-01T00:00:00.000Z",
  });

  const withCachedArticle = (app: TestApp): void => {
    app.cache = {
      f1: [
        article("a", "2025-01-01", {
          feedId: "f1",
          feedTitle: "Example",
          author: "Example",
          authorColor: "#b18cff",
        }),
      ],
    };
    app.articles = applyReadingState(flattenCache(app.cache), app.reading);
  };

  const rename = (app: TestApp, title: string | null): Promise<void> =>
    (
      app as unknown as {
        renameFeed: (detail: {
          id: string;
          title: string | null;
          settle?: (result: { ok: boolean; error?: string }) => boolean;
        }) => Promise<void>;
      }
    ).renameFeed({
      id: "f1",
      title,
      settle: () => true,
    });

  it("renames a source and updates cached labels", async () => {
    const app = makeApp();
    app.feeds = [source()];
    withCachedArticle(app);

    await rename(app, "  My   source  ");

    expect(app.feeds[0]?.customTitle).toBe("My source");
    expect(app.cache.f1?.[0]?.feedTitle).toBe("My source");
    expect(app.cache.f1?.[0]?.author).toBe("My source");
    expect(app.articles[0]?.feedTitle).toBe("My source");
    expect(app.articles[0]?.author).toBe("My source");
  });

  it("clears back to the feed title", async () => {
    const app = makeApp();
    app.feeds = [{ ...source(), customTitle: "My source" }];
    withCachedArticle(app);

    await rename(app, null);

    expect(app.feeds[0]?.customTitle).toBeUndefined();
    expect(app.cache.f1?.[0]?.feedTitle).toBe("Example");
    expect(app.articles[0]?.feedTitle).toBe("Example");
  });

  it("rolls back when the rename cannot be saved", async () => {
    const app = makeApp();
    app.feeds = [source()];
    withCachedArticle(app);
    vi.mocked(saveFeeds).mockRejectedValueOnce(new Error("disk"));

    const results: Array<{ ok: boolean; error?: string }> = [];
    await (
      app as unknown as {
        renameFeed: (detail: {
          id: string;
          title: string | null;
          settle?: (result: { ok: boolean; error?: string }) => boolean;
        }) => Promise<void>;
      }
    ).renameFeed({
      id: "f1",
      title: "My source",
      settle: (result) => {
        results.push(result);
        return true;
      },
    });

    expect(app.feeds[0]?.customTitle).toBeUndefined();
    expect(app.cache.f1?.[0]?.feedTitle).toBe("Example");
    expect(results).toEqual([{ ok: false, error: "disk" }]);
  });

  it("persists the reverted labels after a partial rename failure", async () => {
    const app = makeApp();
    app.feeds = [source()];
    withCachedArticle(app);
    vi.mocked(saveFeeds).mockRejectedValueOnce(new Error("disk"));

    await rename(app, "My source");
    await app.persistChain;

    const lastCache = vi.mocked(saveArticleCache).mock.calls.at(-1)?.[0];
    expect(lastCache?.f1?.[0]?.feedTitle).toBe("Example");
    expect(lastCache?.f1?.[0]?.author).toBe("Example");
    expect(app.feeds[0]?.customTitle).toBeUndefined();
  });

  it("does not let a stale rename failure roll back a newer name", async () => {
    const app = makeApp();
    app.feeds = [source()];
    let rejectFirst: ((error: Error) => void) | undefined;
    vi.mocked(saveFeeds).mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectFirst = reject;
        }),
    );

    const first = rename(app, "First");
    await vi.waitFor(() => expect(rejectFirst).toBeDefined());
    const second = rename(app, "Second");
    rejectFirst?.(new Error("disk"));
    await first;
    await second;
    await app.persistChain;

    expect(app.feeds[0]?.customTitle).toBe("Second");
  });

  it("keeps an explicit author that matches the old feed name", async () => {
    const app = makeApp();
    app.feeds = [{ ...source(), customTitle: "My source" }];
    app.cache = {
      f1: [
        article("a", "2025-01-01", {
          feedId: "f1",
          feedTitle: "My source",
          author: "My source",
          authorIsFallback: false,
        }),
      ],
    };
    app.articles = applyReadingState(flattenCache(app.cache), app.reading);

    await rename(app, "New name");

    expect(app.cache.f1?.[0]?.feedTitle).toBe("New name");
    expect(app.cache.f1?.[0]?.author).toBe("My source");
  });

  it("keeps the custom name across refresh and labels new posts with it", async () => {
    const app = makeApp();
    app.feeds = [
      {
        ...source(),
        customTitle: "My source",
        customIcon: "data:image/png;base64,abc",
      },
    ];
    vi.mocked(fetchFeed).mockResolvedValueOnce({
      body: `<?xml version="1.0"?><rss version="2.0"><channel><title>Fetched title</title><link>https://example.com/</link><description>Feed</description><item><title>Post</title><link>https://example.com/post</link><guid>p1</guid><pubDate>Sun, 29 Nov 2026 12:00:00 +0000</pubDate><description>Body</description></item></channel></rss>`,
      contentType: "application/rss+xml",
      finalUrl: "https://example.com/feed.xml",
      fetchedAt: "2025-01-01T00:00:00.000Z",
    });

    const result = await (
      app as unknown as {
        refreshFeedWithResult: (
          feed: Feed,
          options?: { awaitIcon?: boolean },
        ) => Promise<{ feed: Feed }>;
      }
    ).refreshFeedWithResult(app.feeds[0]!);

    expect(result.feed.customTitle).toBe("My source");
    expect(result.feed.title).toBe("Fetched title");
    expect(app.cache.f1?.[0]?.feedTitle).toBe("My source");
    expect(app.cache.f1?.[0]?.author).toBe("My source");
  });

  it("does not roll a rename into a re-added source", async () => {
    const app = makeApp();
    const internal = app as unknown as {
      createFeed: (seed: { title: string; xmlUrl: string }) => Feed;
      feedInstances: Map<string, number>;
      registerFeedInstance: (id: string) => void;
      removeFeed: (id: string) => void;
      renameFeed: (detail: {
        id: string;
        title: string | null;
        settle?: (result: { ok: boolean; error?: string }) => boolean;
      }) => Promise<void>;
    };
    const first = internal.createFeed({
      title: "First",
      xmlUrl: "https://example.com/feed.xml",
    });
    app.feeds = [first];
    internal.registerFeedInstance(first.id);

    let release: (() => void) | undefined;
    vi.mocked(saveFeeds).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );

    const results: Array<{ ok: boolean; error?: string }> = [];
    const pending = internal.renameFeed({
      id: first.id,
      title: "Renamed",
      settle: (result) => {
        results.push(result);
        return true;
      },
    });
    await vi.waitFor(() => expect(release).toBeDefined());

    internal.removeFeed(first.id);
    const readded = internal.createFeed({
      title: "Readded",
      xmlUrl: "https://example.com/feed.xml",
    });
    app.feeds = [{ ...readded, customTitle: "Readded Name" }];
    internal.registerFeedInstance(readded.id);
    release?.();
    await pending;
    await app.persistChain;

    expect(app.feeds[0]?.customTitle).toBe("Readded Name");
    expect(results[0]?.ok).toBe(false);
  });

  it("keeps OPML outline names as custom titles", async () => {
    const app = makeApp();

    await (
      app as unknown as {
        importOpml: (result: {
          feeds: Array<{
            title: string;
            xmlUrl: string;
            hasTitle?: boolean;
          }>;
          duplicates: number;
          invalid: number;
          skipped: number;
        }) => Promise<void>;
      }
    ).importOpml({
      feeds: [
        {
          title: "Curated name",
          xmlUrl: "https://example.com/feed.xml",
          hasTitle: true,
        },
      ],
      duplicates: 0,
      invalid: 0,
      skipped: 0,
    });

    expect(app.feeds[0]?.customTitle).toBe("Curated name");
  });

  it("does not invent a custom name for a nameless OPML outline", async () => {
    const app = makeApp();

    await (
      app as unknown as {
        importOpml: (result: {
          feeds: Array<{ title: string; xmlUrl: string; hasTitle?: boolean }>;
          duplicates: number;
          invalid: number;
          skipped: number;
        }) => Promise<void>;
      }
    ).importOpml({
      feeds: [
        {
          title: "fixtures.test",
          xmlUrl: "https://example.com/feed.xml",
          hasTitle: false,
        },
      ],
      duplicates: 0,
      invalid: 0,
      skipped: 0,
    });

    expect(app.feeds[0]?.customTitle).toBeUndefined();
  });
});

describe("source filter listbox", () => {
  const feed = (id: string, title: string): Feed => ({
    id,
    url: `https://example.com/${id}.xml`,
    title,
    color: "#f1d80a",
    addedAt: "2026-01-01T00:00:00.000Z",
  });

  const renderFilter = async () => {
    const app = makeApp() as TestApp & {
      feeds: Feed[];
      loading: boolean;
      renderFilter: () => unknown;
    };
    app.feeds = [feed("feed", "Release Smoke Feed"), feed("other", "Other")];
    app.loading = false;

    const container = document.createElement("div");
    document.body.append(container);
    render(app.renderFilter(), container);

    return { app, container };
  };

  it("keeps the label outside the listbox and keys options by source id", async () => {
    const { container } = await renderFilter();
    const listbox = container.querySelector("ui-listbox");

    expect(listbox?.getAttribute("aria-label")).toBe("Filter by source");
    expect(listbox?.querySelector(".ik-filter__label")).toBeNull();
    expect(
      [...container.querySelectorAll("ui-listbox-item")].map((item) =>
        item.getAttribute("value"),
      ),
    ).toEqual(["all", "other", "feed"]);

    container.remove();
  });

  it("applies a source selection and All Feeds", async () => {
    const { app, container } = await renderFilter();
    const listbox = container.querySelector("ui-listbox")!;

    listbox.dispatchEvent(
      new CustomEvent("valuechange", { detail: { value: "feed" } }),
    );
    expect(app.sourceFilter).toBe("feed");

    listbox.dispatchEvent(
      new CustomEvent("valuechange", { detail: { value: "all" } }),
    );
    expect(app.sourceFilter).toBeNull();

    container.remove();
  });
});

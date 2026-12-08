// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Article } from "../data/types";
import { READ_ON_SCROLL_DWELL_MS } from "../lib/read-on-scroll";
import { IkBoard } from "./ik-board";
import type { IkCard } from "./ik-card";

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];

  readonly observe = vi.fn();
  readonly unobserve = vi.fn();
  readonly disconnect = vi.fn();

  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    FakeIntersectionObserver.instances.push(this);
  }
}

class FakeResizeObserver {
  observe = vi.fn();
  disconnect = vi.fn();
}

interface BoardInternals {
  layout(): void;
  syncReadObserver(): void;
  onIntersection(entries: IntersectionObserverEntry[]): void;
  readTargets: Map<Element, string>;
  readTimers: Map<Element, { timer: number; articleId: string }>;
  interacted: boolean;
}

const article = (id: string): Article =>
  ({
    id,
    feedId: "feed",
    feedTitle: "Feed",
    feedColor: "#f1d80a",
    author: "Author",
    authorColor: "#f1d80a",
    title: id,
    excerpt: id,
    content: [id],
    tag: "Notice",
    publishedAt: "2026-01-01T00:00:00.000Z",
    unread: true,
    starred: false,
    aspect: 1.2,
    minutes: 1,
    image: "https://example.com/a.jpg",
  }) as Article;

const entryFor = (target: Element): IntersectionObserverEntry =>
  ({
    target,
    isIntersecting: true,
    boundingClientRect: { height: 400 },
    intersectionRect: { height: 400 },
    rootBounds: { height: 800 },
  }) as unknown as IntersectionObserverEntry;

function createBoard(
  articles: Article[],
  readOnScroll = true,
): { board: IkBoard; internals: BoardInternals } {
  const board = new IkBoard();
  board.articles = articles;
  board.readOnScroll = readOnScroll;
  (board as unknown as { contentMetrics: () => unknown }).contentMetrics =
    () => ({ width: 1000, gap: 20 });
  document.body.append(board);
  return { board, internals: board as unknown as BoardInternals };
}

async function settle(board: IkBoard): Promise<void> {
  await board.updateComplete;
  const internals = board as unknown as BoardInternals;
  internals.layout();
  await board.updateComplete;
  await Promise.all(
    [...board.querySelectorAll<IkCard>("ik-card")].map(
      (card) => card.updateComplete,
    ),
  );
}

async function cards(board: IkBoard): Promise<Element[]> {
  await settle(board);
  return [...board.querySelectorAll(".ik-card")];
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  FakeIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("read-on-scroll observer", () => {
  it("keeps one observer and its dwell timers across an equal article list", async () => {
    const first = article("a");
    const second = article("b");
    const { board, internals } = createBoard([first, second]);
    const rendered = await cards(board);
    internals.syncReadObserver();

    const observer = FakeIntersectionObserver.instances[0]!;
    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    expect(internals.readTargets.size).toBe(2);

    internals.interacted = true;
    internals.onIntersection([entryFor(rendered[0]!)]);
    const pending = internals.readTimers.get(rendered[0]!);
    expect(pending).toBeDefined();

    board.articles = [first, second];
    await board.updateComplete;
    internals.syncReadObserver();

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    expect(observer.disconnect).not.toHaveBeenCalled();
    expect(observer.observe).toHaveBeenCalledTimes(2);
    expect(internals.readTimers.get(rendered[0]!)).toBe(pending);
  });

  it("skips observer sync when a re-render passes the same articles", async () => {
    const articles = [article("a"), article("b")];
    const { board, internals } = createBoard(articles);
    await cards(board);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const sync = vi.spyOn(internals, "syncReadObserver");

    board.articles = [...articles];
    await board.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(sync).not.toHaveBeenCalled();
    expect(FakeIntersectionObserver.instances).toHaveLength(1);
  });

  it("keeps the star observer when a re-render passes the same articles", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const articles = [article("a"), article("b")];
    const { board } = createBoard(articles);
    await cards(board);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const created = FakeIntersectionObserver.instances.length;

    board.articles = [...articles];
    await board.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(FakeIntersectionObserver.instances).toHaveLength(created);
  });

  it("observes only the new card and keeps the existing timer", async () => {
    const first = article("a");
    const { board, internals } = createBoard([first]);
    const [rendered] = await cards(board);
    internals.syncReadObserver();
    const observer = FakeIntersectionObserver.instances[0]!;

    internals.interacted = true;
    internals.onIntersection([entryFor(rendered!)]);
    const pending = internals.readTimers.get(rendered!);

    board.articles = [first, article("b")];
    await settle(board);
    internals.syncReadObserver();

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    expect(observer.disconnect).not.toHaveBeenCalled();
    expect(observer.observe).toHaveBeenCalledTimes(2);
    expect(internals.readTimers.get(rendered!)).toBe(pending);
  });

  it("unobserves removed cards and clears their timers", async () => {
    const articles = ["a", "b", "c", "d"].map(article);
    const { board, internals } = createBoard(articles);
    const rendered = await cards(board);
    internals.syncReadObserver();
    const observer = FakeIntersectionObserver.instances[0]!;

    internals.interacted = true;
    internals.onIntersection([entryFor(rendered[1]!)]);
    expect(internals.readTimers.size).toBe(1);

    board.articles = [{ ...articles[0]!, id: "a" }];
    const [remaining] = await cards(board);
    internals.syncReadObserver();

    expect(observer.unobserve).toHaveBeenCalledWith(rendered[1]!);
    expect(internals.readTargets.has(rendered[1]!)).toBe(false);
    expect(internals.readTimers.size).toBe(0);
    expect(internals.readTargets.has(remaining!)).toBe(true);
  });

  it("clears a timer when a retained target switches article", async () => {
    const first = article("a");
    const { board, internals } = createBoard([first, article("b")]);
    const rendered = await cards(board);
    internals.syncReadObserver();

    internals.interacted = true;
    internals.onIntersection([entryFor(rendered[0]!)]);
    expect(internals.readTimers.has(rendered[0]!)).toBe(true);

    const observer = FakeIntersectionObserver.instances[0]!;
    board.articles = [{ ...first, id: "z" }];
    await cards(board);
    internals.syncReadObserver();

    expect(internals.readTimers.size).toBe(0);
    expect(observer.unobserve).toHaveBeenCalledWith(rendered[0]!);
    expect(observer.observe).toHaveBeenLastCalledWith(rendered[0]!);
    expect(internals.readTargets.get(rendered[0]!)).toBe("z");

    internals.onIntersection([entryFor(rendered[0]!)]);
    expect(internals.readTimers.has(rendered[0]!)).toBe(true);
  });

  it("disconnects and clears timers when read-on-scroll turns off", async () => {
    const { board, internals } = createBoard([article("a")]);
    const [rendered] = await cards(board);
    internals.syncReadObserver();
    const observer = FakeIntersectionObserver.instances[0]!;

    internals.interacted = true;
    internals.onIntersection([entryFor(rendered!)]);
    expect(internals.readTimers.size).toBe(1);

    board.readOnScroll = false;
    await board.updateComplete;
    internals.syncReadObserver();

    expect(observer.disconnect).toHaveBeenCalledTimes(1);
    expect(internals.readTargets.size).toBe(0);
    expect(internals.readTimers.size).toBe(0);
  });

  it("marks a fully visible card read after the dwell", async () => {
    const { board, internals } = createBoard([article("a")]);
    const [rendered] = await cards(board);
    internals.syncReadObserver();
    internals.interacted = true;

    const seen: string[][] = [];
    board.addEventListener("ik-mark-read", (event) => {
      seen.push((event as CustomEvent<string[]>).detail);
    });

    vi.useFakeTimers();
    internals.onIntersection([entryFor(rendered!)]);
    vi.advanceTimersByTime(READ_ON_SCROLL_DWELL_MS - 1);
    expect(seen).toEqual([]);

    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(120);
    expect(seen).toEqual([["a"]]);
  });
});

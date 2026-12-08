// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Article } from "../data/types";
import { IkBoard } from "./ik-board";
import type { IkCard } from "./ik-card";

class FakeResizeObserver {
  observe = vi.fn();
  disconnect = vi.fn();
}

interface BoardInternals {
  layout(): void;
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

async function settle(board: IkBoard): Promise<void> {
  await board.updateComplete;
  (board as unknown as BoardInternals).layout();
  await board.updateComplete;
  await Promise.all(
    [...board.querySelectorAll<IkCard>("ik-card")].map(
      (card) => card.updateComplete,
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("layout", () => {
  it("refreshes the intrinsic card size on a width-only resize", async () => {
    let width = 1000;
    const board = new IkBoard();
    board.articles = [article("a"), article("b"), article("c")];
    (board as unknown as { contentMetrics: () => unknown }).contentMetrics =
      () => ({ width, gap: 20 });
    document.body.append(board);
    await settle(board);

    const host = board.querySelector<HTMLElement>("ik-card")!;
    const before = host.getAttribute("style");

    width = 1100;
    (board as unknown as BoardInternals).layout();
    await board.updateComplete;

    expect(host.getAttribute("style")).not.toBe(before);
  });
});

describe("batch sizing", () => {
  it("reuses the batch size until the content width changes", () => {
    const board = new IkBoard();
    let width = 900;
    (board as unknown as { contentMetrics: () => unknown }).contentMetrics =
      () => ({ width, gap: 20 });

    const host = document.createElement("ik-card");
    const rect = vi
      .spyOn(host, "getBoundingClientRect")
      .mockReturnValue({ height: 400 } as DOMRect);
    board.append(host);

    const first = board.getBatchSize();
    rect.mockClear();
    expect(board.getBatchSize()).toBe(first);
    expect(rect).not.toHaveBeenCalled();

    width = 1300;
    board.getBatchSize();
    expect(rect).toHaveBeenCalledTimes(1);
  });

  it("remeasures when compact toggles", () => {
    const board = new IkBoard();
    (board as unknown as { contentMetrics: () => unknown }).contentMetrics =
      () => ({ width: 900, gap: 20 });

    const host = document.createElement("ik-card");
    const rect = vi
      .spyOn(host, "getBoundingClientRect")
      .mockReturnValue({ height: 400 } as DOMRect);
    board.append(host);

    board.getBatchSize();
    rect.mockClear();
    board.getBatchSize();
    expect(rect).not.toHaveBeenCalled();

    board.compact = true;
    board.getBatchSize();
    expect(rect).toHaveBeenCalledTimes(1);
  });

  it("remeasures when the viewport height changes", () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, "innerHeight");
    const original = window.innerHeight;
    try {
      const board = new IkBoard();
      (board as unknown as { contentMetrics: () => unknown }).contentMetrics =
        () => ({ width: 900, gap: 20 });

      const host = document.createElement("ik-card");
      const rect = vi
        .spyOn(host, "getBoundingClientRect")
        .mockReturnValue({ height: 400 } as DOMRect);
      board.append(host);

      board.getBatchSize();
      rect.mockClear();
      board.getBatchSize();
      expect(rect).not.toHaveBeenCalled();

      Object.defineProperty(window, "innerHeight", {
        configurable: true,
        value: original + 200,
      });
      board.getBatchSize();
      expect(rect).toHaveBeenCalledTimes(1);
    } finally {
      if (descriptor) {
        Object.defineProperty(window, "innerHeight", descriptor);
      }
    }
  });
});

import { html, type TemplateResult } from "lit";
import type { Article } from "../data/types";
import {
  columnCountForWidth,
  contentWidthChanged,
  estimateCardHeight,
  sameArticleLayout,
  sameArticleSequence,
} from "../lib/board-layout";
import {
  computeBatchSize,
  DEFAULT_SCREENS,
  MAX_BATCH,
  MIN_BATCH,
} from "../lib/pagination";
import {
  isCardFullyVisible,
  isCardMostlyVisible,
  READ_ON_SCROLL_DWELL_MS,
} from "../lib/read-on-scroll";
import { IkElement } from "../ui/base";
import "./ik-card";

export class IkBoard extends IkElement {
  static properties = {
    articles: { attribute: false },
    feedAvatars: { attribute: false },
    journaledIds: { attribute: false },
    readOnScroll: { type: Boolean },
    compact: { type: Boolean },
    columns: { state: true },
    activeId: { state: true },
    cardWidth: { state: true },
  };

  articles: Article[] = [];
  feedAvatars: Record<string, string> = {};
  journaledIds: ReadonlySet<string> = new Set();
  readOnScroll = false;
  compact = false;
  columns: Article[][] = [];
  activeId: string | null = null;
  cardWidth = 0;

  private observer?: ResizeObserver;
  private readObserver?: IntersectionObserver;
  private starObserver?: IntersectionObserver;
  private coarsePointer?: MediaQueryList;
  private readTargets = new Map<Element, string>();
  private readTimers = new Map<Element, { timer: number; articleId: string }>();
  private pendingRead = new Set<string>();
  private readFrame = 0;
  private readFlush = 0;
  private starFrame = 0;
  private interacted = false;
  private frame = 0;
  private focusWithin = false;
  private batchWidth: number | null = null;
  private batchScreens = 0;
  private batchHeight = 0;
  private batchCompact = false;
  private batchSize = 0;

  connectedCallback(): void {
    super.connectedCallback();
    this.observer = new ResizeObserver(() => this.scheduleLayout());
    this.observer.observe(this);
    this.coarsePointer = window.matchMedia("(pointer: coarse)");
    this.coarsePointer.addEventListener("change", this.onPointerChange);
    window.addEventListener("scroll", this.onUserActivity, { passive: true });
    window.addEventListener("keydown", this.onUserActivity);
  }

  disconnectedCallback(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.stopReadObserver();
    this.stopStarObserver();
    this.coarsePointer?.removeEventListener("change", this.onPointerChange);
    this.coarsePointer = undefined;
    window.removeEventListener("scroll", this.onUserActivity);
    window.removeEventListener("keydown", this.onUserActivity);
    if (this.frame) cancelAnimationFrame(this.frame);
    if (this.readFrame) cancelAnimationFrame(this.readFrame);
    if (this.readFlush) window.clearTimeout(this.readFlush);
    this.pendingRead.clear();
    this.readFlush = 0;
    this.frame = 0;
    this.readFrame = 0;
    super.disconnectedCallback();
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    const previous = changed.get("articles") as Article[] | undefined;
    const articlesChanged =
      changed.has("articles") &&
      !sameArticleSequence(previous ?? [], this.articles);

    if (articlesChanged || changed.has("compact")) {
      this.scheduleLayout();
    }
    if (
      articlesChanged ||
      changed.has("columns") ||
      changed.has("readOnScroll")
    ) {
      this.scheduleReadObserver();
    }
    if (articlesChanged || changed.has("columns")) {
      this.scheduleStarObserver();
    }
    if (changed.has("articles") || changed.has("columns")) {
      const ids = new Set(this.columns.flat().map((article) => article.id));
      const activeRemoved = Boolean(this.activeId && !ids.has(this.activeId));
      if (!this.activeId || activeRemoved) {
        this.activeId = this.columns[0]?.[0]?.id ?? null;
      }
      // Reading-state updates rebuild `articles` without removing the focused
      // card. Restore only when the update actually displaced focus: a passive
      // update leaves the focused card mounted and must not move the reader.
      if (this.focusWithin && this.activeId) {
        const id = this.activeId;
        void this.updateComplete.then(() => {
          const active = document.activeElement as HTMLElement | null;
          if (active && this.contains(active)) return;
          this.focusCard(id, true);
        });
      }
    }
  }

  render(): TemplateResult {
    if (this.articles.length === 0) {
      return html`
        <div class="ik-board ik-board--empty">
          <div class="ik-empty">
            <span class="ik-empty__mark">[ EMPTY ]</span>
            <h2>Nothing on this board yet</h2>
            <p>Add a feed in Sources to start reading.</p>
          </div>
        </div>
      `;
    }

    const activeId = this.activeId ?? this.columns[0]?.[0]?.id ?? null;

    return html`
      <div
        class="ik-board"
        role="list"
        @focusin=${this.onFocusIn}
        @focusout=${this.onFocusOut}
        @keydown=${this.onKeydown}
      >
        ${this.columns.map(
          (column) => html`
            <div class="ik-board__col" role="presentation">
              ${column.map((article) => {
                const estimate = Math.max(
                  1,
                  Math.round(this.estimate(article, this.cardWidth || 320)),
                );
                return html`
                  <ik-card
                    role="listitem"
                    .article=${article}
                    .feedAvatar=${this.feedAvatars[article.feedId]}
                    .journaled=${this.journaledIds.has(article.id)}
                    .tabIndex=${article.id === activeId ? 0 : -1}
                    style=${`--ik-card-size:${estimate}px`}
                  ></ik-card>
                `;
              })}
            </div>
          `,
        )}
      </div>
    `;
  }

  private onFocusIn = (event: FocusEvent): void => {
    const host = (event.target as Element | null)?.closest?.("ik-card");
    const id = host
      ?.querySelector<HTMLElement>(".ik-card")
      ?.getAttribute("data-article-id");
    if (!id) return;
    this.focusWithin = true;
    if (this.activeId !== id) this.activeId = id;
  };

  private onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget as Node | null;
    if (!next || !this.contains(next)) this.focusWithin = false;
  };

  private onKeydown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target?.classList.contains("ik-card__open")) return;
    const host = target.closest("ik-card");
    const id = host
      ?.querySelector<HTMLElement>(".ik-card")
      ?.getAttribute("data-article-id");
    if (!id) return;

    const position = this.findPosition(id);
    if (!position) return;

    let next: Article | undefined;
    switch (event.key) {
      case "ArrowDown":
        next = this.columns[position.column]?.[position.row + 1];
        break;
      case "ArrowUp":
        next = this.columns[position.column]?.[position.row - 1];
        break;
      case "ArrowRight":
        next = this.nearestInDirection(id, "right");
        break;
      case "ArrowLeft":
        next = this.nearestInDirection(id, "left");
        break;
      case "Home":
        next = this.columns[position.column]?.[0];
        break;
      case "End": {
        const column = this.columns[position.column];
        next = column?.[column.length - 1];
        break;
      }
      default:
        return;
    }

    if (!next || next.id === id) return;
    event.preventDefault();
    this.activeId = next.id;
    const nextId = next.id;
    void this.updateComplete.then(() => this.focusCard(nextId));
  };

  /**
   * Masonry columns have unequal heights, so the same row index can be far
   * away from the card beside the focused one. Pick the nearest rendered card
   * in the requested direction, preferring vertical overlap.
   */
  private nearestInDirection(
    id: string,
    direction: "left" | "right",
  ): Article | undefined {
    const cards = Array.from(this.querySelectorAll<HTMLElement>("ik-card"));
    const current = cards.find(
      (host) =>
        host
          .querySelector<HTMLElement>(".ik-card")
          ?.getAttribute("data-article-id") === id,
    );
    if (!current) return undefined;
    const origin = current.getBoundingClientRect();

    let best: Article | undefined;
    let bestOverlap = -1;
    let bestDistance = Infinity;
    for (const host of cards) {
      const cardId = host
        .querySelector<HTMLElement>(".ik-card")
        ?.getAttribute("data-article-id");
      if (!cardId || cardId === id) continue;
      const rect = host.getBoundingClientRect();
      const ahead =
        direction === "right"
          ? rect.left >= origin.right - 1
          : rect.right <= origin.left + 1;
      if (!ahead) continue;
      const overlap = Math.max(
        0,
        Math.min(origin.bottom, rect.bottom) - Math.max(origin.top, rect.top),
      );
      const distance =
        direction === "right"
          ? rect.left - origin.right
          : origin.left - rect.right;
      if (
        overlap > bestOverlap ||
        (overlap === bestOverlap && distance < bestDistance)
      ) {
        best = this.articles.find((article) => article.id === cardId);
        bestOverlap = overlap;
        bestDistance = distance;
      }
    }
    return best;
  }

  private findPosition(id: string): { column: number; row: number } | null {
    for (let column = 0; column < this.columns.length; column += 1) {
      const row = this.columns[column]!.findIndex(
        (article) => article.id === id,
      );
      if (row >= 0) return { column, row };
    }
    return null;
  }

  private focusCard(id: string, preventScroll = false): void {
    this.querySelector<HTMLElement>(
      `.ik-card[data-article-id="${CSS.escape(id)}"] .ik-card__open`,
    )?.focus({ preventScroll });
  }

  private scheduleLayout(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.layout();
    });
  }

  /**
   * How many cards make roughly five screens at the current column count.
   * The app uses this for both the first page and each Load more click.
   * Card hosts are measured instead of the inner cards: a skipped host reports
   * its intrinsic-size estimate, while reading an inner card would force the
   * offscreen subtree to lay out.
   */
  getBatchSize(screens = DEFAULT_SCREENS): number {
    const { width, gap } = this.contentMetrics();
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    if (
      this.batchSize > 0 &&
      this.batchScreens === screens &&
      this.batchCompact === this.compact &&
      this.batchHeight === viewportHeight &&
      !contentWidthChanged(this.batchWidth, width)
    ) {
      return this.batchSize;
    }

    const columns = columnCountForWidth(width, gap);
    const cardWidth = (width - (columns - 1) * gap) / columns;
    const viewport = Math.max(360, viewportHeight - 110);
    const cards = [...this.querySelectorAll<HTMLElement>("ik-card")];
    const heights = cards
      .map((card) => card.getBoundingClientRect().height)
      .filter((height) => height > 0);
    const averageCardHeight =
      heights.length > 0
        ? heights.reduce((sum, height) => sum + height, 0) / heights.length
        : this.articles[0]
          ? this.estimate(this.articles[0], cardWidth)
          : 420;

    const size = computeBatchSize({
      columns,
      viewportHeight: viewport,
      averageCardHeight,
      gap,
      screens,
      min: MIN_BATCH,
      max: MAX_BATCH,
    });

    this.batchWidth = width;
    this.batchScreens = screens;
    this.batchHeight = viewportHeight;
    this.batchCompact = this.compact;
    this.batchSize = size;
    return size;
  }

  private contentMetrics(): { width: number; gap: number } {
    const board = this.querySelector<HTMLElement>(".ik-board");
    if (!board) {
      return { width: this.clientWidth || window.innerWidth, gap: 24 };
    }

    const style = getComputedStyle(board);
    const width =
      board.clientWidth -
      (parseFloat(style.paddingLeft) || 0) -
      (parseFloat(style.paddingRight) || 0);

    return {
      width: Math.max(0, width),
      gap: parseFloat(style.columnGap) || 24,
    };
  }

  private layout(): void {
    const { width, gap } = this.contentMetrics();
    if (!width || this.articles.length === 0) return;

    const count = columnCountForWidth(width, gap);
    const cardWidth = (width - (count - 1) * gap) / count;
    this.cardWidth = cardWidth;
    const columns = Array.from({ length: count }, (): Article[] => []);
    const heights = new Array<number>(count).fill(0);

    // Keep the first two bands in feed order, then balance the rest.
    const seed = Math.min(count * 2, this.articles.length);
    for (let index = 0; index < seed; index += 1) {
      const column = index % count;
      const article = this.articles[index]!;
      columns[column]!.push(article);
      heights[column]! += this.estimate(article, cardWidth);
    }

    for (let index = seed; index < this.articles.length; index += 1) {
      let target = 0;
      for (let column = 1; column < count; column += 1) {
        if (heights[column]! < heights[target]!) target = column;
      }
      const article = this.articles[index]!;
      columns[target]!.push(article);
      heights[target]! += this.estimate(article, cardWidth);
    }

    if (sameArticleLayout(this.columns, columns)) return;
    this.columns = columns;
  }

  private estimate(article: Article, cardWidth: number): number {
    return estimateCardHeight(article, cardWidth, { compact: this.compact });
  }

  private onUserActivity = (): void => {
    this.interacted = true;
  };

  keyboardTargetId(): string | null {
    const hovered = this.querySelector<HTMLElement>(".ik-card:hover");
    if (hovered) return hovered.dataset.articleId ?? null;
    return this.focusWithin ? this.activeId : null;
  }

  private onPointerChange = (event: MediaQueryListEvent): void => {
    if (!event.matches) {
      this.stopStarObserver();
      return;
    }
    this.scheduleStarObserver();
  };

  private scheduleStarObserver(): void {
    if (this.starFrame || !this.coarsePointer?.matches) return;
    this.starFrame = requestAnimationFrame(() => {
      this.starFrame = 0;
      this.syncStarObserver();
    });
  }

  private syncStarObserver(): void {
    if (!this.coarsePointer?.matches) return;
    this.starObserver?.disconnect();
    this.starObserver = new IntersectionObserver(this.onStarIntersection, {
      threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.98, 1],
      rootMargin: "-84px 0px -40px 0px",
    });
    for (const card of this.querySelectorAll("ik-card")) {
      this.starObserver.observe(card);
    }
  }

  private stopStarObserver(): void {
    this.starObserver?.disconnect();
    this.starObserver = undefined;
    if (this.starFrame) cancelAnimationFrame(this.starFrame);
    this.starFrame = 0;
  }

  private onStarIntersection = (entries: IntersectionObserverEntry[]): void => {
    for (const entry of entries) {
      const card = entry.target as HTMLElement & { starVisible?: boolean };
      card.starVisible = isCardMostlyVisible({
        cardHeight: entry.boundingClientRect.height,
        visibleHeight: entry.intersectionRect.height,
        rootHeight: entry.rootBounds?.height ?? window.innerHeight,
      });
    }
  };

  private scheduleReadObserver(): void {
    if (this.readFrame) return;
    this.readFrame = requestAnimationFrame(() => {
      this.readFrame = 0;
      this.syncReadObserver();
    });
  }

  private syncReadObserver(): void {
    if (!this.readOnScroll || this.articles.length === 0) {
      this.stopReadObserver();
      return;
    }

    this.readObserver ??= new IntersectionObserver(this.onIntersection, {
      threshold: [0, 0.5, 0.98, 1],
      rootMargin: "-84px 0px -40px 0px",
    });

    const cards = new Set(this.querySelectorAll(".ik-card"));

    for (const target of [...this.readTargets.keys()]) {
      if (cards.has(target)) continue;
      this.readObserver.unobserve(target);
      this.readTargets.delete(target);
      this.clearReadTimer(target);
    }

    for (const target of cards) {
      const id = target.getAttribute("data-article-id") ?? "";
      const observedId = this.readTargets.get(target);
      if (observedId === undefined) {
        this.readObserver.observe(target);
        this.readTargets.set(target, id);
        continue;
      }
      if (observedId === id) continue;

      this.clearReadTimer(target);
      this.readObserver.unobserve(target);
      this.readObserver.observe(target);
      this.readTargets.set(target, id);
    }
  }

  private stopReadObserver(): void {
    this.readObserver?.disconnect();
    this.readObserver = undefined;
    this.readTargets.clear();
    for (const { timer } of this.readTimers.values()) {
      window.clearTimeout(timer);
    }
    this.readTimers.clear();
  }

  private clearReadTimer(target: Element): void {
    const pending = this.readTimers.get(target);
    if (!pending) return;
    window.clearTimeout(pending.timer);
    this.readTimers.delete(target);
  }

  private onIntersection = (entries: IntersectionObserverEntry[]): void => {
    if (!this.readOnScroll || document.visibilityState !== "visible") return;

    for (const entry of entries) {
      const card = entry.target;
      const id = card.getAttribute("data-article-id");
      if (!id) continue;

      const fullyVisible = isCardFullyVisible({
        cardHeight: entry.boundingClientRect.height,
        visibleHeight: entry.intersectionRect.height,
        rootHeight: entry.rootBounds?.height ?? window.innerHeight,
      });

      if (!entry.isIntersecting || !fullyVisible || !this.interacted) {
        this.clearReadTimer(card);
        continue;
      }

      if (this.readTimers.has(card)) continue;

      const timer = window.setTimeout(() => {
        this.readTimers.delete(card);
        this.queueRead(id);
      }, READ_ON_SCROLL_DWELL_MS);
      this.readTimers.set(card, { timer, articleId: id });
    }
  };

  private queueRead(id: string): void {
    const article = this.articles.find((item) => item.id === id);
    if (!article || !article.unread) return;

    this.pendingRead.add(id);
    if (this.readFlush) window.clearTimeout(this.readFlush);
    this.readFlush = window.setTimeout(() => {
      this.readFlush = 0;
      if (this.pendingRead.size === 0) return;
      const ids = [...this.pendingRead];
      this.pendingRead.clear();
      this.dispatchEvent(
        new CustomEvent<string[]>("ik-mark-read", {
          detail: ids,
          bubbles: true,
          composed: true,
        }),
      );
    }, 120);
  }
}

customElements.define("ik-board", IkBoard);

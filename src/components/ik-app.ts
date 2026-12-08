import { html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import type { Article, Feed, JournalEntry } from "../data/types";
import {
  filterArticles,
  matchesSavedFilter,
  type SavedFilter,
  type Scope,
} from "../lib/article-filter";
import {
  FeedError,
  errorCode,
  errorMessage,
  statusOf,
} from "../lib/feed/errors";
import { normalizeFeed } from "../lib/feed/normalize";
import { ICON_RULES_VERSION, discoverFeedIcon } from "../lib/feed/icon";
import type { OpmlResult } from "../lib/feed/opml";
import { parseFeed } from "../lib/feed/parse";
import { feedDisplayTitle, normalizeFeedTitle } from "../lib/feed/title";
import type { ParsedFeed } from "../lib/feed/parse-types";
import {
  isFeedStale,
  mapWithConcurrency,
  REFRESH_CONCURRENCY,
} from "../lib/feed/refresh";
import {
  applyReadingState,
  emptyReadingState,
  flattenCache,
  loadArticleCache,
  loadFeeds,
  loadReadingState,
  mergeArticles,
  saveArticleCache,
  saveFeeds,
  saveReadingState,
  type ArticleCache,
  type ReadingState,
} from "../lib/feed/store";
import { fetchFeed } from "../lib/feed/transport";
import {
  authorColorForName,
  feedColorForUrl,
  feedIdForUrl,
  feedTitleFromUrl,
  normalizeFeedUrl,
} from "../lib/feed/url";
import {
  JOURNAL_MAX_LENGTH,
  addJournalEntry,
  journalArticleIds,
  loadJournal,
  removeJournalEntry,
  saveJournal,
} from "../lib/journal-store";
import { memoizeOne } from "../lib/memoize";
import {
  MINDFUL_IDLE_MS,
  MINDFUL_TICK_MS,
  createMindfulState,
  drainMindful,
  isMindfulEmpty,
  rechargeMindful,
  setMindfulCap,
  setMindfulMode,
  type MindfulMode,
  type MindfulState,
} from "../lib/mindful";
import { loadMindfulState, saveMindfulState } from "../lib/mindful-storage";
import {
  loadCompact,
  loadReadOnScroll,
  saveCompact,
  saveReadOnScroll,
} from "../lib/preferences";
import { loadProfile, normalizeProfile, type Profile } from "../lib/profile";
import { IkElement } from "../ui/base";
import { infoIcon } from "../ui/icons";
import "./ik-board";
import "./ik-history";
import "./ik-post-dialog";
import "./ik-proxy";
import "./ik-sources";
import "./ik-topbar";
import type { IkBoard } from "./ik-board";
import type { HistoryEntry } from "./ik-history";
import type { IkPostDialog } from "./ik-post-dialog";
import type { IkProxy } from "./ik-proxy";
import type { IkSources, SourceSummary } from "./ik-sources";

type Section = "board" | "saved" | "sources" | "history";

interface ScopeOption {
  value: Scope;
  label: string;
}

interface SavedFilterOption {
  value: SavedFilter;
  label: string;
}

interface FeedSeed {
  title: string;
  xmlUrl: string;
  htmlUrl?: string;
  folder?: string;
}

const SCOPE_OPTIONS: ScopeOption[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
];

const SAVED_FILTER_OPTIONS: SavedFilterOption[] = [
  { value: "all", label: "All" },
  { value: "starred", label: "Starred" },
  { value: "journal", label: "Journals" },
];

type WriteKind = "reading" | "state" | "journal";

interface FeedAvatarUpdate {
  id: string;
  avatar: string | null;
  opId?: number;
  settle?: (result: { ok: boolean; error?: string }) => boolean;
}

interface FeedRenameUpdate {
  id: string;
  title: string | null;
  settle?: (result: { ok: boolean; error?: string }) => boolean;
}

/** Icon fields owned by an avatar transaction, before its optimistic change. */
interface CommittedIconFields {
  icon?: string;
  iconVersion?: number;
  avatarRevision?: number;
}

function withCustomIcon(feed: Feed, customIcon: string | undefined): Feed {
  const next = { ...feed };
  if (customIcon) next.customIcon = customIcon;
  else delete next.customIcon;
  return next;
}

function withCustomTitle(feed: Feed, customTitle: string | undefined): Feed {
  const next = { ...feed };
  if (customTitle) next.customTitle = customTitle;
  else delete next.customTitle;
  return next;
}

/** Legacy cached articles lack the provenance flag; fall back to name matching. */
function hasFallbackAuthor(article: Article, names: Set<string>): boolean {
  return article.authorIsFallback ?? names.has(article.author);
}

function withCommittedIconFields(
  feed: Feed,
  committed: CommittedIconFields,
): Feed {
  const next = { ...feed };
  if (committed.icon) next.icon = committed.icon;
  else delete next.icon;
  if (committed.iconVersion !== undefined) {
    next.iconVersion = committed.iconVersion;
  } else {
    delete next.iconVersion;
  }
  if (committed.avatarRevision !== undefined) {
    next.avatarRevision = committed.avatarRevision;
  } else {
    delete next.avatarRevision;
  }
  return next;
}

export class IkApp extends IkElement {
  static properties = {
    feeds: { state: true },
    feedAvatars: { state: true },
    articles: { state: true },
    journalEntries: { state: true },
    journalInfoOpen: { state: true },
    loading: { state: true },
    busyIds: { state: true },
    importing: { state: true },
    importStatus: { state: true },
    addError: { state: true },
    liveStatus: { state: true },
    liveAlert: { state: true },
    writeError: { state: true },
    section: { state: true },
    scope: { state: true },
    savedFilter: { state: true },
    sourceFilter: { state: true },
    openedAt: { state: true },
    mindful: { state: true },
    profile: { state: true },
    compact: { state: true },
    readOnScroll: { state: true },
    pageSize: { state: true },
    limit: { state: true },
    graceId: { state: true },
  };

  feeds: Feed[] = [];
  feedAvatars: Record<string, string> = {};
  articles: Article[] = [];
  journalEntries: JournalEntry[] = [];
  journalInfoOpen = false;
  loading = true;
  busyIds: string[] = [];
  importing = false;
  importStatus: string | null = null;
  addError: string | null = null;
  liveStatus = "";
  liveAlert = "";
  writeError: { kind: WriteKind; message: string } | null = null;
  private statePartsFailed = new Set<"feeds" | "cache">();
  section: Section = "board";
  scope: Scope = "all";
  savedFilter: SavedFilter = "all";
  sourceFilter: string | null = null;
  openedAt = new Map<string, number>();
  mindful: MindfulState = loadMindfulState();
  profile: Profile = loadProfile();
  compact = loadCompact();
  readOnScroll = loadReadOnScroll();
  pageSize = 24;
  limit = 0;

  private cache: ArticleCache = {};
  private reading: ReadingState = emptyReadingState();
  private persistChain: Promise<void> = Promise.resolve();
  /**
   * Avatar transactions whose feed write has not settled, keyed by feed. The
   * baseline and icon fields are the last committed values before the oldest
   * pending change, so a sibling write cannot carry optimistic state.
   */
  private pendingAvatarFeeds = new Map<
    string,
    {
      token: symbol;
      baseline: string | undefined;
      committed: CommittedIconFields;
    }
  >();
  /** A full save deferred its feed half behind an avatar transaction. */
  private feedSaveDeferred = false;
  private readingChain: Promise<void> = Promise.resolve();
  private journalWrite: Promise<void> | null = null;
  private journalDirty = false;
  private addToken = 0;
  private importToken = 0;
  private announceQueue: Promise<void> = Promise.resolve();
  private timerId = 0;
  private iconJobs = new Map<string, Promise<string | undefined>>();
  private avatarOps = new Map<string, number>();
  private renameOps = new Map<string, number>();
  private committedIcons = new Map<string, string | undefined>();
  private feedInstances = new Map<string, number>();
  private iconSeq = new Map<string, number>();
  private iconSequence = 0;
  private mindfulPaused = true;
  private lastInteraction = Date.now();
  private hiddenAt = 0;
  private postOpen = false;
  private proxyOpen = false;
  /** The last opened article stays in the list until the next filter change. */
  private graceId: string | null = null;
  /** Clear the grace card after the dialog finishes closing, not mid-close. */
  private graceClearPending = false;

  private readonly journalIdsMemo = memoizeOne(
    (entries: JournalEntry[]): ReadonlySet<string> =>
      journalArticleIds(entries),
  );

  private readonly visibleMemo = memoizeOne(
    (
      articles: Article[],
      scope: Scope,
      sourceFilter: string | null,
      journalIds: ReadonlySet<string>,
      graceId: string | null,
    ): Article[] =>
      filterArticles(articles, scope, sourceFilter, journalIds, graceId),
  );

  private readonly pagedVisibleMemo = memoizeOne(
    (visible: Article[], limit: number, pageSize: number): Article[] =>
      visible.slice(0, limit || pageSize),
  );

  private readonly hasMoreMemo = memoizeOne(
    (visible: Article[], limit: number, pageSize: number): boolean =>
      visible.length > (limit || pageSize),
  );

  private readonly savedCollectionMemo = memoizeOne(
    (
      articles: Article[],
      savedFilter: SavedFilter,
      journalIds: ReadonlySet<string>,
    ): Article[] =>
      articles.filter((article) =>
        matchesSavedFilter(article, savedFilter, journalIds),
      ),
  );

  private readonly sourceSummariesMemo = memoizeOne(
    (feeds: Feed[], articles: Article[]): SourceSummary[] => {
      const sources = new Map<string, SourceSummary>();

      for (const feed of feeds) {
        sources.set(feed.id, {
          id: feed.id,
          title: feedDisplayTitle(feed),
          color: feed.color,
          unread: 0,
          total: 0,
        });
      }

      for (const article of articles) {
        const source = sources.get(article.feedId);
        if (!source) continue;
        source.total += 1;
        if (article.unread) source.unread += 1;
      }

      return [...sources.values()].sort((a, b) =>
        a.title.localeCompare(b.title),
      );
    },
  );

  private readonly historyIndexMemo = memoizeOne(
    (articles: Article[]): Map<string, Article> => {
      const index = new Map<string, Article>();
      for (const article of articles) {
        const id = article.id;
        if (!index.has(id)) index.set(id, article);
      }
      return index;
    },
  );

  private readonly historyEntriesMemo = memoizeOne(
    (openedAt: Map<string, number>, index: Map<string, Article>) =>
      [...openedAt.entries()]
        .map(([id, opened]) => {
          const article = index.get(id);
          return article ? { article, openedAt: opened } : null;
        })
        .filter((entry): entry is HistoryEntry => entry !== null)
        .sort((a, b) => b.openedAt - a.openedAt),
  );

  private readonly unreadCountMemo = memoizeOne(
    (articles: Article[]): number =>
      articles.filter((article) => article.unread).length,
  );

  private readonly filterLabelMemo = memoizeOne(
    (
      section: Section,
      savedFilter: SavedFilter,
      sourceFilter: string | null,
      feeds: Feed[],
      articles: Article[],
      scope: Scope,
    ): string => {
      if (section === "saved") {
        return (
          SAVED_FILTER_OPTIONS.find((option) => option.value === savedFilter)
            ?.label ?? "All"
        );
      }

      if (sourceFilter) {
        const feed = feeds.find((item) => item.id === sourceFilter);
        return (
          (feed ? feedDisplayTitle(feed) : undefined) ??
          articles.find((article) => article.feedId === sourceFilter)
            ?.feedTitle ??
          "Source"
        );
      }

      if (scope === "all") return "All Feeds";

      return (
        SCOPE_OPTIONS.find((option) => option.value === scope)?.label ??
        "All Feeds"
      );
    },
  );

  connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("click", this.onDocumentClick);
    document.addEventListener("keydown", this.onDocumentKeydown);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("pagehide", this.onPageHide);
    window.addEventListener("pointerdown", this.onActivity, { passive: true });
    window.addEventListener("wheel", this.onActivity, { passive: true });
    window.addEventListener("scroll", this.onActivity, { passive: true });
    this.classList.toggle("is-compact", this.compact);
    this.lastInteraction = Date.now();
    this.timerId = window.setInterval(this.tickMindful, MINDFUL_TICK_MS);
  }

  protected firstUpdated(): void {
    void this.bootstrap();
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("feeds")) {
      this.syncFeedAvatars();
    }
    if (changed.has("section") && this.section === "sources") {
      this.querySelector<IkSources>("ik-sources")?.probeCors();
    }
  }

  private syncFeedAvatars(): void {
    const next: Record<string, string> = {};
    for (const feed of this.feeds) {
      const icon = feed.customIcon ?? feed.icon;
      if (icon) next[feed.id] = icon;
    }

    const current = this.feedAvatars;
    const keys = Object.keys(next);
    if (
      keys.length === Object.keys(current).length &&
      keys.every((key) => current[key] === next[key])
    ) {
      return;
    }

    this.feedAvatars = next;
  }

  disconnectedCallback(): void {
    document.removeEventListener("click", this.onDocumentClick);
    document.removeEventListener("keydown", this.onDocumentKeydown);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("pagehide", this.onPageHide);
    window.removeEventListener("pointerdown", this.onActivity);
    window.removeEventListener("wheel", this.onActivity);
    window.removeEventListener("scroll", this.onActivity);
    window.clearInterval(this.timerId);
    super.disconnectedCallback();
  }

  render(): TemplateResult {
    const busy = this.busyIds.length > 0 || this.importing;

    return html`
      <a class="ik-skip" href="#board">Skip to board</a>

      ${
        this.writeError
          ? html`
              <div
                class="ik-write-error"
                role="group"
                aria-label="Save problem"
              >
                <span>${this.writeError.message}</span>
                <button type="button" @click=${this.retryWrite}>Retry</button>
              </div>
            `
          : nothing
      }

      <ui-tabs
        .value=${this.section}
        @valuechange=${this.onSectionChange}
        @ik-open-post=${this.onOpenPost}
      >
        <ik-topbar
          .unread=${this.unreadCount}
          .mindful=${this.mindful}
          .profile=${this.profile}
          .busy=${busy}
          @ik-refresh=${this.onRefresh}
          @ik-open-proxy=${this.onOpenProxy}
        ></ik-topbar>

        <main class="ik-main" id="board">
          <ui-tabs-panel value="board">
            ${this.renderBoardPanel()}
          </ui-tabs-panel>

          <ui-tabs-panel value="saved">
            ${this.renderSavedPanel()}
          </ui-tabs-panel>

          <ui-tabs-panel value="sources">
            <ik-sources
              .feeds=${this.feeds}
              .sources=${this.sourceSummaries}
              .busyIds=${this.busyIds}
              .importing=${this.importing}
              .importStatus=${this.importStatus}
              .addError=${this.addError}
              @ik-add-feed=${this.onAddFeed}
              @ik-import-opml=${this.onImportOpml}
              @ik-refresh-feed=${this.onRefreshFeed}
              @ik-remove-feed=${this.onRemoveFeed}
              @ik-refresh=${this.onRefresh}
              @ik-retry-failed=${this.onRetryFailed}
              @ik-remove-failed=${this.onRemoveFailed}
              @ik-open-source=${this.onOpenSource}
              @ik-set-feed-avatar=${this.onSetFeedAvatar}
              @ik-rename-feed=${this.onRenameFeed}
              @ik-reset-feed-icon=${this.onResetFeedIcon}
              @ik-announce=${this.onAnnounce}
            ></ik-sources>
          </ui-tabs-panel>

          <ui-tabs-panel value="history">
            <ik-history
              .entries=${this.historyEntries}
              .feedAvatars=${this.feedAvatars}
            ></ik-history>
          </ui-tabs-panel>
        </main>

        ${this.showFilter && !this.loading ? this.renderFilter() : nothing}

        <ik-post-dialog
          .journalEntries=${this.journalEntries}
          .feedAvatars=${this.feedAvatars}
          .profile=${this.profile}
          @ik-post-closed=${this.onPostClosed}
          @ik-post-closed-complete=${this.onPostClosedComplete}
          @ik-toggle-save=${this.onToggleSave}
          @ik-journal-add=${this.onJournalAdd}
          @ik-journal-delete=${this.onJournalDelete}
        ></ik-post-dialog>

        <ik-proxy
          .mindful=${this.mindful}
          .profile=${this.profile}
          .compact=${this.compact}
          .readOnScroll=${this.readOnScroll}
          @ik-mindful-cap=${this.onMindfulCap}
          @ik-mindful-mode=${this.onMindfulMode}
          @ik-mindful-reset=${this.onMindfulReset}
          @ik-density=${this.onDensity}
          @ik-read-on-scroll=${this.onReadOnScroll}
          @ik-profile-updated=${this.onProfileUpdated}
          @ik-proxy-closed=${this.onProxyClosed}
        ></ik-proxy>
      </ui-tabs>

      <div
        class="ik-sr-only ik-live ik-live--status"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        ${this.liveStatus}
      </div>
      <div
        class="ik-sr-only ik-live ik-live--alert"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
      >
        ${this.liveAlert}
      </div>
    `;
  }

  private renderBoardPanel(): TemplateResult {
    if (this.loading) {
      return html`
        <div class="ik-board ik-board--empty">
          <div class="ik-empty">
            <span class="ik-empty__mark">[ SYNCING ]</span>
            <h2>Reading the wires</h2>
            <p>Loading your cached board.</p>
          </div>
        </div>
      `;
    }

    if (this.articles.length === 0) {
      return this.renderEmptyBoard();
    }

    if (this.pagedVisible.length === 0) {
      return html`
        <div class="ik-board ik-board--empty">
          <div class="ik-empty">
            <span class="ik-empty__mark">[ EMPTY ]</span>
            <h2>No posts match this filter</h2>
            <p>
              Clear the source or scope filter to see the rest of the board.
            </p>
            <button
              class="ik-empty__button"
              type="button"
              @click=${this.clearFilters}
            >
              Clear filters
            </button>
          </div>
        </div>
      `;
    }

    return html`
      <ik-board
        .articles=${this.pagedVisible}
        .feedAvatars=${this.feedAvatars}
        .journaledIds=${this.journalIds}
        .readOnScroll=${this.readOnScroll && this.scope !== "unread"}
        .compact=${this.compact}
        @ik-mark-read=${this.onMarkRead}
        @ik-toggle-save=${this.onToggleSave}
      ></ik-board>
      ${this.renderBoardFoot()}
    `;
  }

  private renderSavedPanel(): TemplateResult {
    if (this.loading) return html``;

    const articles = this.savedCollection;
    if (articles.length === 0) {
      const copy =
        this.savedFilter === "journal"
          ? {
              mark: "[ JOURNAL ]",
              title: "No field notes yet",
              body: "Open a post and choose Write to Journal. Your private field log stays on this device.",
            }
          : this.savedFilter === "starred"
            ? {
                mark: "[ STARRED ]",
                title: "No starred posts yet",
                body: "Use the star control in the reader and the post will wait here.",
              }
            : {
                mark: "[ SAVED ]",
                title: "Nothing saved or journaled yet",
                body: "Star a post or write a private note and it will wait here.",
              };

      return html`
        <div class="ik-board ik-board--empty">
          <div class="ik-empty">
            <span class="ik-empty__mark">${copy.mark}</span>
            <h2>${copy.title}</h2>
            <p>${copy.body}</p>
            ${
              this.savedFilter === "all"
                ? nothing
                : html`
                    <button
                      class="ik-empty__button"
                      type="button"
                      @click=${() => this.setSavedFilter("all")}
                    >
                      Show all saved
                    </button>
                  `
            }
          </div>
        </div>
      `;
    }

    return html`
      <ik-board
        .articles=${articles}
        .feedAvatars=${this.feedAvatars}
        .journaledIds=${this.journalIds}
        .readOnScroll=${this.readOnScroll}
        .compact=${this.compact}
        @ik-mark-read=${this.onMarkRead}
        @ik-toggle-save=${this.onToggleSave}
      ></ik-board>
    `;
  }

  private renderEmptyBoard(): TemplateResult {
    const hasFeeds = this.feeds.length > 0;
    const failed = this.feeds.filter((feed) => feed.lastError).length;

    return html`
      <div class="ik-board ik-board--empty">
        <div class="ik-empty">
          <span class="ik-empty__mark">[ NO SIGNAL ]</span>
          <h2>
            ${hasFeeds ? "No readable posts yet" : "Nothing on the board yet"}
          </h2>
          <p>
            ${
              hasFeeds
                ? `${this.feeds.length} ${this.feeds.length === 1 ? "feed is" : "feeds are"} wired up, but ${failed > 0 ? `${failed} could not load.` : "none returned posts."} Check Sources for the exact error.`
                : "Feeds are fetched directly by your browser. Paste a feed URL or import a FreshRSS/OPML export to start. Only feeds that allow cross-origin reads will load; a per-site CORS unblocker can add the rest."
            }
          </p>
          <button
            class="ik-empty__button"
            type="button"
            @click=${this.goToSources}
          >
            ${hasFeeds ? "Open Sources" : "Wire up Sources"}
          </button>
        </div>
      </div>
    `;
  }

  private renderFilter(): TemplateResult {
    return this.section === "saved"
      ? this.renderSavedFilter()
      : this.renderBoardFilter();
  }

  private renderBoardFilter(): TemplateResult {
    const sources = this.sourceSummaries;

    return html`
      <details class="ik-filter">
        <summary class="ik-filter__button">
          <span>${this.filterLabel}</span>
          <i class="ik-filter__chev" aria-hidden="true"></i>
        </summary>

        <div class="ik-filter__menu">
          <div class="ik-filter__scope" role="group" aria-label="Post scope">
            ${SCOPE_OPTIONS.map(
              (option) => html`
                <button
                  type="button"
                  aria-pressed=${option.value === this.scope ? "true" : "false"}
                  @click=${() => this.setScope(option.value)}
                >
                  <span>${option.label}</span>
                  ${
                    option.value === this.scope
                      ? html`<span class="ik-filter__check">✓</span>`
                      : nothing
                  }
                </button>
              `,
            )}
          </div>

          <div class="ik-filter__sources">
            <span class="ik-filter__label">Sources</span>
            <ui-listbox
              class="ik-filter__listbox"
              aria-label="Filter by source"
              activation="manual"
              .value=${this.sourceFilter ?? "all"}
              @valuechange=${this.onSourceChange}
              @click=${this.onSourcePress}
              @keydown=${this.onSourcePress}
            >
              <ui-listbox-item value="all">
                <span class="ik-filter__source-name">All Feeds</span>
                <ui-listbox-item-indicator>
                  <span class="ik-filter__check">✓</span>
                </ui-listbox-item-indicator>
              </ui-listbox-item>
              ${repeat(
                sources,
                (source) => source.id,
                (source) => html`
                  <ui-listbox-item value=${source.id}>
                    <span
                      class="ik-filter__source-dot"
                      style=${`--ik-source:${source.color}`}
                    ></span>
                    <span class="ik-filter__source-name">${source.title}</span>
                    <span class="ik-filter__source-count"
                      >${source.unread}</span
                    >
                    <ui-listbox-item-indicator>
                      <span class="ik-filter__check">✓</span>
                    </ui-listbox-item-indicator>
                  </ui-listbox-item>
                `,
              )}
            </ui-listbox>
          </div>
        </div>
      </details>
    `;
  }

  private renderSavedFilter(): TemplateResult {
    return html`
      <details class="ik-filter">
        <summary class="ik-filter__button">
          <span>${this.filterLabel}</span>
          <i class="ik-filter__chev" aria-hidden="true"></i>
        </summary>

        <div class="ik-filter__menu">
          <div class="ik-filter__scope" role="group" aria-label="Saved filter">
            ${SAVED_FILTER_OPTIONS.map(
              (option) => html`
                <button
                  type="button"
                  aria-pressed=${
                    option.value === this.savedFilter ? "true" : "false"
                  }
                  @click=${() => this.setSavedFilter(option.value)}
                >
                  <span>${option.label}</span>
                  ${
                    option.value === this.savedFilter
                      ? html`<span class="ik-filter__check">✓</span>`
                      : nothing
                  }
                </button>
              `,
            )}

            <div class="ik-filter__journal">
              <button
                class="ik-filter__info"
                type="button"
                aria-expanded=${this.journalInfoOpen ? "true" : "false"}
                aria-controls=${
                  this.journalInfoOpen ? "ik-journal-info" : nothing
                }
                @click=${this.toggleJournalInfo}
              >
                ${infoIcon}
                <span>About Journals</span>
              </button>
              ${
                this.journalInfoOpen
                  ? html`
                      <p class="ik-filter__journal-note" id="ik-journal-info">
                        Private field log. Entries stay on this device and are
                        never posted.
                      </p>
                    `
                  : nothing
              }
            </div>
          </div>
        </div>
      </details>
    `;
  }

  private renderBoardFoot(): TemplateResult | typeof nothing {
    if (this.visible.length === 0) return nothing;

    if (!this.hasMore) {
      return html`
        <div class="ik-board-foot">
          <span class="ik-board-foot__mark">[ END ]</span>
          <span>You're all caught up.</span>
        </div>
      `;
    }

    if (isMindfulEmpty(this.mindful)) {
      return html`
        <div class="ik-board-foot">
          <button class="ik-board-foot__button" type="button" disabled>
            Load more
          </button>
          <button
            class="ik-board-foot__link"
            type="button"
            @click=${this.onOpenProxy}
          >
            Cap reached. Refill in Proxy.
          </button>
        </div>
      `;
    }

    return html`
      <div class="ik-board-foot">
        <button
          class="ik-board-foot__button"
          type="button"
          @click=${this.loadMore}
        >
          Load more
        </button>
      </div>
    `;
  }

  private get showFilter(): boolean {
    return (
      this.feeds.length > 0 &&
      (this.section === "board" || this.section === "saved")
    );
  }

  private get journalIds(): ReadonlySet<string> {
    return this.journalIdsMemo(this.journalEntries);
  }

  private get visible(): Article[] {
    return this.visibleMemo(
      this.articles,
      this.scope,
      this.sourceFilter,
      this.journalIds,
      this.graceId,
    );
  }

  private get pagedVisible(): Article[] {
    return this.pagedVisibleMemo(this.visible, this.limit, this.pageSize);
  }

  private get hasMore(): boolean {
    return this.hasMoreMemo(this.visible, this.limit, this.pageSize);
  }

  private get savedCollection(): Article[] {
    return this.savedCollectionMemo(
      this.articles,
      this.savedFilter,
      this.journalIds,
    );
  }

  private get sourceSummaries(): SourceSummary[] {
    return this.sourceSummariesMemo(this.feeds, this.articles);
  }

  private get historyEntries(): HistoryEntry[] {
    return this.historyEntriesMemo(this.openedAt, this.historyIndex);
  }

  private get historyIndex(): Map<string, Article> {
    return this.historyIndexMemo(this.articles);
  }

  private get unreadCount(): number {
    return this.unreadCountMemo(this.articles);
  }

  private get filterLabel(): string {
    return this.filterLabelMemo(
      this.section,
      this.savedFilter,
      this.sourceFilter,
      this.feeds,
      this.articles,
      this.scope,
    );
  }

  private summarize(articles: Article[]): SourceSummary[] {
    const sources = new Map<string, SourceSummary>();

    for (const article of articles) {
      const existing = sources.get(article.feedId);
      if (existing) {
        existing.total += 1;
        if (article.unread) existing.unread += 1;
        continue;
      }

      sources.set(article.feedId, {
        id: article.feedId,
        title: article.feedTitle,
        color: article.feedColor,
        unread: article.unread ? 1 : 0,
        total: 1,
      });
    }

    return [...sources.values()].sort((a, b) => a.title.localeCompare(b.title));
  }

  private async bootstrap(): Promise<void> {
    const [feeds, cache, reading, journal] = await Promise.all([
      loadFeeds(),
      loadArticleCache(),
      loadReadingState(),
      loadJournal(),
    ]);

    this.feeds = feeds;
    this.committedIcons.clear();
    for (const feed of feeds) {
      this.committedIcons.set(feed.id, feed.customIcon);
    }
    this.cache = cache;
    this.reading = reading;
    this.journalEntries = journal;
    this.openedAt = new Map(Object.entries(reading.openedAt));
    this.articles = applyReadingState(flattenCache(cache), reading);
    this.loading = false;
    await this.updateComplete;
    this.syncPageSize(true);

    const stale = feeds.filter((feed) => isFeedStale(feed));
    if (stale.length > 0) {
      void this.refreshMany(stale);
    }
  }

  private onSectionChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ value: Section }>).detail;
    if (!detail?.value) return;
    this.graceId = null;
    this.graceClearPending = false;

    if (this.section === "board" && detail.value !== "board") {
      this.pauseMindful();
    }
    this.section = detail.value;
    this.closeFilter();
    if (detail.value === "board") this.resetPagination();
  };

  private goToSources = (): void => {
    this.section = "sources";
    this.graceId = null;
    this.graceClearPending = false;
    this.pauseMindful();
    this.closeFilter();
    void this.updateComplete.then(() => {
      this.querySelector<IkSources>("ik-sources")?.focusAdd();
    });
  };

  private onOpenSource = (event: CustomEvent<string>): void => {
    this.sourceFilter = event.detail;
    this.section = "board";
    this.closeFilter();
    this.resetPagination();
  };

  private onOpenPost = (event: CustomEvent<Article>): void => {
    if (this.postOpen) return;

    const article = event.detail;
    this.postOpen = true;
    this.graceId = article.id;
    this.graceClearPending = false;
    this.pauseMindful();
    this.markOpened(article);
    const updated =
      this.articles.find((item) => item.id === article.id) ?? article;
    const dialog = this.querySelector<IkPostDialog>("ik-post-dialog");
    void dialog?.open(updated);
  };

  private onPostClosed = (): void => {
    this.postOpen = false;
    this.lastInteraction = Date.now();
    this.pauseMindful();
  };

  private onPostClosedComplete = (): void => {
    if (!this.graceClearPending) return;

    this.graceClearPending = false;
    const fallback =
      this.querySelector<HTMLElement>(".ik-filter__button") ??
      this.querySelector<HTMLElement>(".ik-refresh");
    fallback?.focus();
    this.graceId = null;
    this.syncArticlesFromState();
  };

  private onOpenProxy = (): void => {
    this.proxyOpen = true;
    this.pauseMindful();
    const proxy = this.querySelector<IkProxy>("ik-proxy");
    void proxy?.open();
  };

  private onProxyClosed = (): void => {
    this.proxyOpen = false;
    this.lastInteraction = Date.now();
    this.pauseMindful();
  };

  private onProfileUpdated = (event: CustomEvent<Profile>): void => {
    const next = normalizeProfile(event.detail);
    const nameChanged = next.name !== this.profile.name;
    this.profile = next;
    if (nameChanged) this.announce("status", "Profile name updated.");
  };

  private onMindfulCap = (event: CustomEvent<number>): void => {
    const cap = event.detail;
    const now = Date.now();
    this.updateMindful(
      setMindfulMode(setMindfulCap(this.mindful, cap, now), "mindful", now),
    );
    this.lastInteraction = now;
  };

  private onMindfulMode = (event: CustomEvent<MindfulMode>): void => {
    const now = Date.now();
    this.updateMindful(setMindfulMode(this.mindful, event.detail, now));
    this.lastInteraction = now;
  };

  private onMindfulReset = (): void => {
    const now = Date.now();
    this.updateMindful(createMindfulState(now, this.mindful.capMinutes));
    this.lastInteraction = now;
  };

  private onActivity = (): void => {
    const now = Date.now();
    const wasIdle = now - this.lastInteraction > MINDFUL_IDLE_MS;
    this.lastInteraction = now;
    if (wasIdle) this.pauseMindful(now);
  };

  private onVisibilityChange = (): void => {
    const now = Date.now();
    if (document.visibilityState === "hidden") {
      this.hiddenAt = now;
      this.flushWrites();
      this.pauseMindful(now);
      return;
    }

    const away = this.hiddenAt > 0 ? now - this.hiddenAt : 0;
    this.hiddenAt = 0;
    this.lastInteraction = now;
    this.updateMindful(rechargeMindful(this.mindful, away, now));
  };

  private onPageHide = (): void => {
    this.flushWrites();
    this.pauseMindful();
  };

  /**
   * Best-effort flush for a tab that is closing. Writes start as soon as state
   * changes, so this only waits for whatever is already queued.
   */
  private flushWrites(): Promise<void> {
    return Promise.allSettled([
      this.readingChain,
      this.journalWrite ?? Promise.resolve(),
      this.persistChain,
    ]).then(() => undefined);
  }

  private tickMindful = (): void => {
    const now = Date.now();
    const canDrain =
      document.visibilityState === "visible" &&
      !this.postOpen &&
      !this.proxyOpen &&
      this.section === "board" &&
      this.articles.length > 0 &&
      now - this.lastInteraction <= MINDFUL_IDLE_MS;

    if (!canDrain) {
      if (!this.mindfulPaused) this.pauseMindful(now);
      return;
    }

    if (this.mindful.mode === "unlimited") {
      this.mindfulPaused = false;
      return;
    }

    if (this.mindfulPaused) {
      this.mindfulPaused = false;
      this.mindful = { ...this.mindful, updatedAt: now };
      saveMindfulState(this.mindful);
      return;
    }

    const elapsed = now - this.mindful.updatedAt;
    if (elapsed < 1000) return;
    this.updateMindful(drainMindful(this.mindful, elapsed, now));
  };

  private pauseMindful(now = Date.now()): void {
    this.mindfulPaused = true;
    this.mindful = { ...this.mindful, updatedAt: now };
    saveMindfulState(this.mindful);
  }

  private updateMindful(next: MindfulState): void {
    this.mindful = next;
    saveMindfulState(next);
  }

  private onToggleSave = (
    event: CustomEvent<{ id: string; starred: boolean }>,
  ) => {
    const { id, starred } = event.detail;
    const starredIds = new Set(this.reading.starredIds);
    if (starred) starredIds.add(id);
    else starredIds.delete(id);
    this.reading = { ...this.reading, starredIds: [...starredIds] };
    this.syncArticlesFromState(this.articles);
    this.persistReading();
  };

  private onMarkRead = (event: CustomEvent<string[]>): void => {
    const readIds = new Set(this.reading.readIds);
    for (const id of event.detail) readIds.add(id);
    this.reading = { ...this.reading, readIds: [...readIds] };
    this.syncArticlesFromState(this.articles);
    this.persistReading();
  };

  private onReadOnScroll = (event: CustomEvent<boolean>): void => {
    this.readOnScroll = event.detail;
    saveReadOnScroll(this.readOnScroll);
  };

  private markOpened(article: Article): void {
    const readIds = new Set(this.reading.readIds);
    readIds.add(article.id);
    const openedAt = { ...this.reading.openedAt, [article.id]: Date.now() };
    this.reading = { ...this.reading, readIds: [...readIds], openedAt };
    this.openedAt = new Map(Object.entries(openedAt));
    this.syncArticlesFromState(this.articles);
    this.persistReading();
  }

  private persistReading(): void {
    const state = this.reading;
    const write = this.readingChain.then(() => saveReadingState(state));
    this.readingChain = write.catch(() => undefined);
    void write.then(
      () => this.clearWriteError("reading"),
      () => this.failWrite("reading", "Reading state could not be saved."),
    );
  }

  /**
   * Project reading state onto articles. Read, star, and open changes pass the
   * current derived list so unchanged cards keep their object references. A
   * cache-changing caller keeps the default so refreshed content is picked up.
   */
  private syncArticlesFromState(base?: Article[]): void {
    const fromCache = base === undefined;

    if (fromCache) {
      if (this.postOpen) this.graceClearPending = true;
      else if (!this.graceClearPending) {
        this.graceId = null;
        this.graceClearPending = false;
      }
    }

    const previous = this.articles;
    const next = applyReadingState(
      base ?? flattenCache(this.cache),
      this.reading,
    );
    this.articles = fromCache ? this.retainGraceArticle(next, previous) : next;
  }

  /**
   * Keep the opened article in the rebuilt projection when a refresh drops it.
   * A same-id article in the rebuild is used as-is so its content still updates.
   */
  private retainGraceArticle(next: Article[], previous: Article[]): Article[] {
    if (!this.graceId) return next;
    if (next.some((article) => article.id === this.graceId)) return next;

    const grace = previous.find((article) => article.id === this.graceId);
    if (!grace) return next;

    const previousIndex = previous.indexOf(grace);
    let insertAt = next.length;
    for (let index = previousIndex + 1; index < previous.length; index += 1) {
      const survivor = next.findIndex(
        (article) => article.id === previous[index]!.id,
      );
      if (survivor >= 0) {
        insertAt = survivor;
        break;
      }
    }

    return [...next.slice(0, insertAt), grace, ...next.slice(insertAt)];
  }

  private retainedIds(): Set<string> {
    // Read IDs are kept in the reading record, not the article cache. Only
    // saved posts and posts the user actually opened need their bodies kept
    // after they rotate out of the feed.
    return new Set([
      ...this.reading.starredIds,
      ...Object.keys(this.reading.openedAt),
    ]);
  }

  private beginAvatarTransaction(
    id: string,
    baseline: string | undefined,
    feed: Feed,
  ): { token: symbol; baseline: string | undefined } {
    const token = Symbol(id);
    const pending = this.pendingAvatarFeeds.get(id);
    const effective = pending ? pending.baseline : baseline;
    const committed = pending
      ? pending.committed
      : {
          icon: feed.icon,
          iconVersion: feed.iconVersion,
          avatarRevision: feed.avatarRevision,
        };
    this.pendingAvatarFeeds.set(id, { token, baseline: effective, committed });
    return { token, baseline: effective };
  }

  /**
   * Finish a transaction inside its save slot, before the next slot takes its
   * snapshot. Queue one full save after the last transaction settles.
   */
  private finishAvatarTransaction(id: string, token: symbol): void {
    if (this.pendingAvatarFeeds.get(id)?.token === token) {
      this.pendingAvatarFeeds.delete(id);
    }
    if (this.pendingAvatarFeeds.size > 0 || !this.feedSaveDeferred) return;
    this.feedSaveDeferred = false;
    void this.persistState();
  }

  /**
   * Reconcile IndexedDB with the settled in-memory state after a write that
   * masked a sibling or failed. If other transactions are still pending, the
   * full save waits behind the last one.
   */
  private queueCorrectiveSave(): void {
    if (this.pendingAvatarFeeds.size > 0) {
      this.feedSaveDeferred = true;
      return;
    }
    this.feedSaveDeferred = false;
    void this.persistState();
  }

  /** Safety net for paths that never reached a feed write. */
  private endAvatarTransaction(id: string, token: symbol): void {
    if (this.pendingAvatarFeeds.get(id)?.token !== token) return;
    this.finishAvatarTransaction(id, token);
  }

  /**
   * A transaction writes its own captured feed value; any other feed with a
   * pending avatar is masked back to its complete last committed value. This
   * stops a sibling write from persisting optimistic icon fields that their
   * owner may roll back.
   */
  private feedWriteSnapshot(owner?: {
    id: string;
    feed: Feed;
    instance: number;
  }): Feed[] {
    if (this.pendingAvatarFeeds.size === 0) return this.feeds;
    return this.feeds.map((feed) => {
      if (owner?.id === feed.id) {
        // A removed and re-added source keeps its id; never write the old
        // instance's snapshot over the new one.
        return (this.feedInstances.get(owner.id) ?? 0) === owner.instance
          ? owner.feed
          : feed;
      }
      const pending = this.pendingAvatarFeeds.get(feed.id);
      if (!pending) return feed;
      // The latest landed avatar, not the oldest pre-window baseline: a
      // sibling may have committed while this feed was still pending. The
      // icon fields come from the transaction's own committed snapshot, since
      // a reset also owns icon and iconVersion optimistically.
      return withCustomIcon(
        withCommittedIconFields(feed, pending.committed),
        this.committedIcons.has(feed.id)
          ? this.committedIcons.get(feed.id)
          : pending.baseline,
      );
    });
  }

  private persistState(): Promise<void> {
    const write = this.persistChain.then(async () => {
      // A feed write must not overtake an avatar transaction: the feed still
      // holds the optimistic avatar until that transaction commits or rolls
      // back. Keep the cache current and let the transaction queue a full save
      // behind itself.
      if (this.pendingAvatarFeeds.size > 0) {
        this.feedSaveDeferred = true;
        try {
          await saveArticleCache(this.cache);
          this.statePartsFailed.delete("cache");
        } catch (error) {
          this.statePartsFailed.add("cache");
          throw error;
        }
        return;
      }

      // This write includes the latest feeds, so a deferred save is redundant.
      this.feedSaveDeferred = false;

      // Read at execution time so a queued save sees any rollback that ran
      // before it, not the optimistic state captured when it was requested.
      const [feedsResult, cacheResult] = await Promise.allSettled([
        saveFeeds(this.feeds),
        saveArticleCache(this.cache),
      ]);
      if (feedsResult.status === "fulfilled") {
        this.statePartsFailed.delete("feeds");
      } else {
        this.statePartsFailed.add("feeds");
      }
      if (cacheResult.status === "fulfilled") {
        this.statePartsFailed.delete("cache");
      } else {
        this.statePartsFailed.add("cache");
      }
      if (this.statePartsFailed.size > 0) {
        throw feedsResult.status === "rejected"
          ? feedsResult.reason
          : cacheResult.status === "rejected"
            ? cacheResult.reason
            : new Error("State write failed.");
      }
    });
    this.persistChain = write.catch(() => undefined);
    const settled = write.then(
      () => this.syncStateWriteError(false),
      (error: unknown) => {
        this.syncStateWriteError(true);
        throw error;
      },
    );
    // Fire-and-forget callers must not produce an unhandled rejection; callers
    // that await this still receive the failure.
    void settled.catch(() => undefined);
    return settled;
  }

  private syncStateWriteError(announce: boolean): void {
    if (this.statePartsFailed.size === 0) {
      this.clearWriteError("state");
      return;
    }

    const message =
      this.statePartsFailed.size > 1
        ? "Feed and article data could not be saved."
        : this.statePartsFailed.has("feeds")
          ? "Feed data could not be saved."
          : "Article data could not be saved.";
    if (announce) this.failWrite("state", message);
    else this.recordWriteError("state", message);
  }

  /** Feed-only write for avatar changes; the article cache is irrelevant. */
  private persistFeeds(
    announceFailure = true,
    rollback?: () => void,
    owner?: {
      id: string;
      feed: Feed;
      instance: number;
      token: symbol;
      commit: () => void;
    },
  ): Promise<void> {
    const write = this.persistChain.then(async () => {
      // A feed-only write masks every other pending feed. When more than one
      // transaction is pending, this write carries masked state and needs a
      // corrective full save once the chain settles.
      const maskedSiblings = owner ? this.pendingAvatarFeeds.size > 1 : false;
      try {
        await saveFeeds(this.feedWriteSnapshot(owner));
      } catch (error) {
        // Roll back before the next queued save reads state.
        rollback?.();
        if (owner) this.finishAvatarTransaction(owner.id, owner.token);
        if (maskedSiblings) this.queueCorrectiveSave();
        throw error;
      }
      if (owner) {
        // A removed or re-added source must not commit this instance.
        if ((this.feedInstances.get(owner.id) ?? 0) === owner.instance) {
          owner.commit();
        }
        this.finishAvatarTransaction(owner.id, owner.token);
      }
      if (maskedSiblings) this.queueCorrectiveSave();
    });
    this.persistChain = write.catch(() => undefined);
    const settled = write.then(
      () => {
        this.statePartsFailed.delete("feeds");
        this.syncStateWriteError(false);
      },
      (error: unknown) => {
        this.statePartsFailed.add("feeds");
        this.syncStateWriteError(announceFailure);
        throw error;
      },
    );
    void settled.catch(() => undefined);
    return settled;
  }

  private registerFeedInstance(id: string): void {
    this.feedInstances.set(id, (this.feedInstances.get(id) ?? 0) + 1);
  }

  private createFeed(seed: FeedSeed): Feed | null {
    const url = normalizeFeedUrl(seed.xmlUrl);
    if (!url) return null;

    const id = feedIdForUrl(url);
    return {
      id,
      url,
      title: seed.title.trim() || feedTitleFromUrl(url),
      siteUrl: seed.htmlUrl,
      color: feedColorForUrl(url),
      folder: seed.folder,
      addedAt: new Date().toISOString(),
    };
  }

  private onAnnounce = (
    event: CustomEvent<{ kind: "status" | "alert"; message: string }>,
  ): void => {
    const detail = event.detail;
    if (!detail?.message) return;
    this.announce(detail.kind, detail.message);
  };

  private announce(kind: "status" | "alert", message: string): void {
    const field = kind === "alert" ? "liveAlert" : "liveStatus";
    this.announceQueue = this.announceQueue.then(async () => {
      // Clear and settle first so an identical repeated message is a change.
      this[field] = "";
      await this.updateComplete;
      this[field] = message;
      await this.updateComplete;
    });
  }

  private setAddError(message: string): void {
    this.addError = message;
    this.announce("alert", message);
  }

  private writeFailures = new Map<WriteKind, string>();

  private syncWriteError(): void {
    const entries = [...this.writeFailures.entries()];
    this.writeError = entries.length
      ? {
          kind: entries[0][0],
          message: entries.map(([, message]) => message).join(" "),
        }
      : null;
  }

  private recordWriteError(kind: WriteKind, message: string): void {
    this.writeFailures.set(kind, message);
    this.syncWriteError();
  }

  private failWrite(kind: WriteKind, message: string): void {
    this.recordWriteError(kind, message);
    this.announce("alert", message);
  }

  private clearWriteError(kind: WriteKind): void {
    if (this.writeFailures.delete(kind)) this.syncWriteError();
  }

  private retryWrite = (): void => {
    const kinds = [...this.writeFailures.keys()];
    for (const kind of kinds) {
      if (kind === "reading") this.persistReading();
      else if (kind === "state") this.persistState();
      else void this.requestJournalWrite().catch(() => undefined);
    }
  };

  private onAddFeed = (event: CustomEvent<string>): void => {
    void this.addFeed(event.detail);
  };

  private async addFeed(raw: string): Promise<void> {
    const token = ++this.addToken;
    this.addError = null;
    this.importStatus = null;

    const normalized = normalizeFeedUrl(raw);
    if (!normalized) {
      this.setAddError("Enter a valid http(s) feed URL.");
      this.focusFeedInput(true);
      return;
    }
    if (this.feeds.some((feed) => feed.url === normalized)) {
      this.setAddError("That feed is already on the board.");
      this.focusFeedInput(true);
      return;
    }

    const feed = this.createFeed({
      title: feedTitleFromUrl(normalized),
      xmlUrl: normalized,
    });
    if (!feed) {
      this.setAddError("Enter a valid http(s) feed URL.");
      this.focusFeedInput(true);
      return;
    }

    this.feeds = [...this.feeds, feed];
    this.registerFeedInstance(feed.id);
    this.persistState();
    this.clearFeedInput();

    const updated = await this.refreshFeed(feed);
    if (token !== this.addToken) return;
    if (updated.lastError) {
      this.importStatus = `Feed added, but the direct fetch failed: ${updated.lastError.message}`;
      this.announce("alert", this.importStatus);
    } else {
      this.importStatus = "Feed added.";
      this.announce("status", this.importStatus);
    }
  }

  private focusFeedInput(select = false): void {
    this.querySelector<IkSources>("ik-sources")?.focusAdd(select);
  }

  private clearFeedInput(): void {
    this.querySelector<IkSources>("ik-sources")?.clearFeedUrl();
  }

  private onImportOpml = (
    event: CustomEvent<OpmlResult & { fileName?: string }>,
  ): void => {
    void this.importOpml(event.detail);
  };

  private async importOpml(result: OpmlResult): Promise<void> {
    const token = ++this.importToken;
    this.importing = true;
    this.addError = null;
    this.importStatus = null;

    const existing = new Set(this.feeds.map((feed) => feed.url));
    const imported: Feed[] = [];
    let duplicates = result.duplicates;

    for (const seed of result.feeds) {
      const feed = this.createFeed(seed);
      if (!feed) continue;
      if (existing.has(feed.url)) {
        duplicates += 1;
        continue;
      }
      // The outline text is the reader's curated name; keep it across refresh.
      if (seed.hasTitle) {
        feed.customTitle = normalizeFeedTitle(seed.title) || undefined;
      }
      existing.add(feed.url);
      imported.push(feed);
    }

    if (imported.length === 0) {
      this.importing = false;
      this.importStatus = [
        "No new feeds found.",
        duplicates > 0 ? `${duplicates} duplicate` : "",
        result.skipped > 0 ? `${result.skipped} non-RSS skipped` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      this.announce("status", this.importStatus);
      return;
    }

    this.feeds = [...this.feeds, ...imported];
    for (const feed of imported) this.registerFeedInstance(feed.id);
    this.persistState();
    this.importStatus = `Importing ${imported.length} feeds…`;

    let done = 0;
    let failed = 0;
    await mapWithConcurrency(imported, REFRESH_CONCURRENCY, async (feed) => {
      const updated = await this.refreshFeed(feed);
      done += 1;
      if (updated.lastError) failed += 1;
      if (token === this.importToken) {
        this.importStatus = `Importing ${done}/${imported.length}…`;
      }
    });

    this.importing = false;
    if (token !== this.importToken) return;
    this.importStatus = [
      `${imported.length} imported`,
      `${imported.length - failed} loaded`,
      failed > 0 ? `${failed} failed` : "",
      duplicates > 0 ? `${duplicates} duplicate` : "",
      result.skipped > 0 ? `${result.skipped} non-RSS skipped` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    this.announce(failed > 0 ? "alert" : "status", this.importStatus);
  }

  private onRefresh = (): void => {
    void this.refreshAll();
  };

  private onRefreshFeed = (event: CustomEvent<string>): void => {
    const feed = this.feeds.find((item) => item.id === event.detail);
    if (!feed) return;
    void this.refreshFeed(feed).then((updated) => {
      if (updated.lastError) {
        this.announce(
          "alert",
          `${feedDisplayTitle(feed)} could not refresh: ${updated.lastError.message}`,
        );
      } else {
        this.announce("status", `${feedDisplayTitle(feed)} updated.`);
      }
    });
  };

  private onRetryFailed = (): void => {
    const failed = this.feeds.filter((feed) => feed.lastError);
    if (failed.length === 0) return;
    void this.refreshMany(failed).then(() => {
      const remaining = this.feeds.filter((feed) => feed.lastError).length;
      this.announce(
        remaining > 0 ? "alert" : "status",
        remaining > 0
          ? `${remaining} feeds still failing.`
          : "Failed feeds refreshed.",
      );
    });
  };

  private onRemoveFeed = (event: CustomEvent<string>): void => {
    this.removeFeed(event.detail);
  };

  private onRemoveFailed = (): void => {
    const failed = this.feeds.filter((feed) => feed.lastError);
    if (failed.length === 0) return;

    const failedIds = new Set(failed.map((feed) => feed.id));
    for (const id of failedIds) {
      this.registerFeedInstance(id);
      this.pendingAvatarFeeds.delete(id);
      this.committedIcons.delete(id);
      this.avatarOps.delete(id);
      this.renameOps.delete(id);
    }
    this.feeds = this.feeds.filter((feed) => !failedIds.has(feed.id));
    for (const id of failedIds) delete this.cache[id];
    if (this.sourceFilter && failedIds.has(this.sourceFilter)) {
      this.sourceFilter = null;
    }
    this.syncArticlesFromState();
    this.persistState();
    this.resetPagination();
  };

  private async refreshAll(): Promise<void> {
    if (this.feeds.length === 0) return;
    const total = this.feeds.length;
    await this.refreshMany(this.feeds);
    const failed = this.feeds.filter((feed) => feed.lastError).length;
    const noun = `feed${total === 1 ? "" : "s"}`;
    this.announce(
      failed > 0 ? "alert" : "status",
      failed > 0
        ? `Refreshed ${total} ${noun}; ${failed} failed.`
        : `Refreshed ${total} ${noun}.`,
    );
  }

  private async refreshMany(feeds: Feed[]): Promise<void> {
    await mapWithConcurrency(feeds, REFRESH_CONCURRENCY, async (feed) => {
      await this.refreshFeed(feed);
    });
  }

  private async refreshFeed(feed: Feed): Promise<Feed> {
    const result = await this.refreshFeedWithResult(feed);
    return result.feed;
  }

  private async refreshFeedWithResult(
    feed: Feed,
    options: { awaitIcon?: boolean } = {},
  ): Promise<{ feed: Feed; discoveredIcon?: string }> {
    if (this.busyIds.includes(feed.id)) return { feed };

    this.busyIds = [...this.busyIds, feed.id];

    try {
      const response = await fetchFeed(feed.url);
      const parsed = parseFeed(response.body, {
        feedUrl: response.finalUrl,
        contentType: response.contentType,
      });
      if (parsed.items.length === 0) {
        throw new FeedError("empty", "The feed returned no posts.");
      }

      // The feed may have been removed or renamed while the request was in
      // flight; use the current record for the display name.
      const live = this.feeds.find((item) => item.id === feed.id);
      if (!live) return { feed };

      const parsedTitle =
        parsed.title && parsed.title !== "Untitled feed"
          ? parsed.title
          : live.title;
      const displayTitle = feedDisplayTitle({ ...live, title: parsedTitle });
      const articles = normalizeFeed(
        parsed,
        { ...live, title: parsedTitle },
        response.fetchedAt,
      );
      if (articles.length === 0) {
        throw new FeedError("empty", "The feed returned no readable posts.");
      }

      const fallbackNames = new Set([
        parsedTitle,
        live.title,
        feedDisplayTitle(live),
      ]);
      const fallbackColor = authorColorForName(displayTitle);
      const merged = mergeArticles(
        this.cache[feed.id] ?? [],
        articles,
        this.retainedIds(),
      ).map((article) => {
        const isFallbackAuthor = hasFallbackAuthor(article, fallbackNames);
        if (article.feedTitle === displayTitle) {
          if (!isFallbackAuthor) return article;
          if (
            article.author === displayTitle &&
            article.authorColor === fallbackColor
          ) {
            return article;
          }
        }
        return {
          ...article,
          feedTitle: displayTitle,
          ...(isFallbackAuthor
            ? {
                author: displayTitle,
                authorColor: fallbackColor,
                authorIsFallback: true,
              }
            : {}),
        };
      });
      this.cache = { ...this.cache, [feed.id]: merged };

      const nextFeed: Feed = {
        ...live,
        title: parsedTitle,
        siteUrl: parsed.siteUrl ?? live.siteUrl,
        lastFetchedAt: response.fetchedAt,
        lastCheckedAt: response.fetchedAt,
        lastError: undefined,
      };
      this.feeds = this.feeds.map((item) =>
        item.id === feed.id ? nextFeed : item,
      );
      this.syncArticlesFromState();
      this.persistState();

      // A custom avatar owns the displayed value; Reset re-discovers on demand.
      if (!options.awaitIcon && nextFeed.customIcon) {
        return { feed: nextFeed };
      }

      if (options.awaitIcon) {
        const discoveredIcon = await this.resolveFeedIcon(
          feed.id,
          parsed,
          nextFeed,
          { apply: false },
        );
        return { feed: nextFeed, discoveredIcon };
      }

      void this.resolveFeedIcon(feed.id, parsed, nextFeed).catch(
        () => undefined,
      );
      return { feed: nextFeed };
    } catch (error) {
      const checkedAt = new Date().toISOString();
      const live = this.feeds.find((item) => item.id === feed.id);
      if (!live) return { feed };

      const nextFeed: Feed = {
        ...live,
        lastCheckedAt: checkedAt,
        lastError: {
          code: errorCode(error),
          message: errorMessage(error),
          at: checkedAt,
          status: statusOf(error),
        },
      };
      this.feeds = this.feeds.map((item) =>
        item.id === feed.id ? nextFeed : item,
      );
      this.persistState();
      return { feed: nextFeed };
    } finally {
      this.busyIds = this.busyIds.filter((id) => id !== feed.id);
    }
  }

  private discoverIcon(
    feedId: string,
    parsed: ParsedFeed,
    feed: Feed,
  ): Promise<{ icon?: string; seq: number }> {
    const seq = ++this.iconSequence;
    this.iconSeq.set(feedId, seq);

    const job = discoverFeedIcon(parsed, feed).catch(() => undefined);

    this.iconJobs.set(feedId, job);
    const release = () => {
      if (this.iconJobs.get(feedId) === job) this.iconJobs.delete(feedId);
    };
    void job.then(release, release);
    return job.then((icon) => ({ icon, seq }));
  }

  private async resolveFeedIcon(
    feedId: string,
    parsed: ParsedFeed,
    feed: Feed,
    options: { apply?: boolean } = {},
  ): Promise<string | undefined> {
    const instance = this.feedInstances.get(feedId) ?? 0;
    const { icon, seq } = await this.discoverIcon(feedId, parsed, feed);

    if (options.apply === false) return icon;

    // A newer refresh or a re-added source owns the icon now.
    if (
      this.iconSeq.get(feedId) !== seq ||
      (this.feedInstances.get(feedId) ?? 0) !== instance
    ) {
      return icon;
    }

    // The feed may have been removed while the icon probe was in flight.
    const current = this.feeds.find((item) => item.id === feedId);
    if (!current) return icon;

    if (!icon) {
      if (!current.icon) {
        // Nothing to store yet. Leave the rules version stale so Reset can
        // retry after the site adds artwork.
        return icon;
      }

      // The stored icon failed its probe. Drop it and leave the version stale
      // so Reset can rediscover a replacement.
      this.feeds = this.feeds.map((item) => {
        if (item.id !== feedId) return item;
        const next = { ...item, iconVersion: undefined };
        delete next.icon;
        return next;
      });
      this.persistState();
      return icon;
    }

    const nextIcon = icon;
    if (
      current.icon === nextIcon &&
      current.iconVersion === ICON_RULES_VERSION
    ) {
      return icon;
    }

    this.feeds = this.feeds.map((item) =>
      item.id === feedId
        ? { ...item, icon: nextIcon, iconVersion: ICON_RULES_VERSION }
        : item,
    );
    this.persistState();
    return icon;
  }

  private onSetFeedAvatar = (event: CustomEvent<FeedAvatarUpdate>): void => {
    void this.setFeedAvatar(event.detail);
  };

  private async setFeedAvatar(detail: FeedAvatarUpdate): Promise<void> {
    if (!detail?.id) {
      detail?.settle?.({ ok: false, error: "The avatar could not be saved." });
      return;
    }

    const current = this.feeds.find((feed) => feed.id === detail.id);
    if (!current) {
      detail.settle?.({ ok: false, error: "That source no longer exists." });
      return;
    }

    const baseline = this.committedIcons.has(detail.id)
      ? this.committedIcons.get(detail.id)
      : current.customIcon;
    const written = detail.avatar || undefined;
    const revision = (current.avatarRevision ?? 0) + 1;
    const instance = this.feedInstances.get(detail.id) ?? 0;
    const isCurrent = (): boolean =>
      (this.feedInstances.get(detail.id) ?? 0) === instance;
    const rollback = (): void => {
      if (!isLatest() || !isCurrent()) return;
      this.feeds = this.feeds.map((feed) => {
        if (
          feed.id !== detail.id ||
          (feed.customIcon ?? undefined) !== written
        ) {
          return feed;
        }
        return withCustomIcon(
          feed,
          this.committedIcons.has(detail.id)
            ? this.committedIcons.get(detail.id)
            : transaction.baseline,
        );
      });
    };
    if (detail.opId !== undefined) {
      this.avatarOps.set(detail.id, detail.opId);
    }
    const isLatest = (): boolean =>
      detail.opId === undefined ||
      this.avatarOps.get(detail.id) === detail.opId;

    const transaction = this.beginAvatarTransaction(
      detail.id,
      baseline,
      current,
    );
    const nextFeeds = this.feeds.map((feed) =>
      feed.id === detail.id
        ? withCustomIcon({ ...feed, avatarRevision: revision }, written)
        : feed,
    );
    this.feeds = nextFeeds;
    const ownedFeed = nextFeeds.find((feed) => feed.id === detail.id);

    try {
      await this.persistFeeds(
        false,
        rollback,
        ownedFeed
          ? {
              id: detail.id,
              feed: ownedFeed,
              instance,
              token: transaction.token,
              commit: () => this.committedIcons.set(detail.id, written),
            }
          : undefined,
      );
      // A settle callback owns the outcome announcement. Returning false means
      // the editor discarded this operation; do not report it as saved.
      const settled = detail.settle?.({ ok: true });
      if (settled === undefined && isLatest() && isCurrent()) {
        this.announce(
          "status",
          detail.avatar ? "Source avatar updated." : "Source avatar reset.",
        );
      }
    } catch (error) {
      // The serialized rollback already restored the committed value.
      const message =
        error instanceof Error
          ? error.message
          : "The avatar could not be saved.";
      const settled = detail.settle?.({ ok: false, error: message });
      if (settled === undefined && isLatest() && isCurrent()) {
        this.announce("alert", message);
      }
    } finally {
      this.endAvatarTransaction(detail.id, transaction.token);
    }
  }

  private onRenameFeed = (event: CustomEvent<FeedRenameUpdate>): void => {
    void this.renameFeed(event.detail);
  };

  private async renameFeed(detail: FeedRenameUpdate): Promise<void> {
    if (!detail?.id) {
      detail?.settle?.({
        ok: false,
        error: "The source could not be renamed.",
      });
      return;
    }

    const feed = this.feeds.find((item) => item.id === detail.id);
    if (!feed) {
      detail.settle?.({ ok: false, error: "That source no longer exists." });
      return;
    }

    const customTitle = normalizeFeedTitle(detail.title) || undefined;
    if ((feed.customTitle ?? undefined) === customTitle) {
      detail.settle?.({ ok: true });
      return;
    }

    const instance = this.feedInstances.get(feed.id) ?? 0;
    const opId = (this.renameOps.get(feed.id) ?? 0) + 1;
    this.renameOps.set(feed.id, opId);
    const isCurrent = (): boolean =>
      (this.feedInstances.get(feed.id) ?? 0) === instance;
    const isLatest = (): boolean => (this.renameOps.get(feed.id) ?? 0) === opId;
    const previousTitle = feed.customTitle;
    const previousDisplay = feedDisplayTitle(feed);
    const nextFeed = withCustomTitle(feed, customTitle);
    const displayTitle = feedDisplayTitle(nextFeed);
    this.feeds = this.feeds.map((item) =>
      item.id === feed.id ? nextFeed : item,
    );
    this.applyFeedTitleToCache(feed.id, previousDisplay, displayTitle);

    try {
      await this.persistState();
      if (!isCurrent() || !isLatest()) {
        detail.settle?.({ ok: false, error: "That source changed." });
        return;
      }
      detail.settle?.({ ok: true });
      this.announce(
        "status",
        customTitle ? "Source renamed." : "Source name reset.",
      );
    } catch (error) {
      if (!isCurrent() || !isLatest()) {
        detail.settle?.({ ok: false, error: "That source changed." });
        return;
      }
      this.feeds = this.feeds.map((item) =>
        item.id === feed.id ? withCustomTitle(item, previousTitle) : item,
      );
      const renamedAuthors = new Set([displayTitle]);
      const revert = (article: Article): Article => {
        if (article.feedId !== feed.id) return article;
        const isFallbackAuthor = hasFallbackAuthor(article, renamedAuthors);
        if (article.feedTitle !== displayTitle && !isFallbackAuthor) {
          return article;
        }
        return {
          ...article,
          feedTitle: previousDisplay,
          ...(isFallbackAuthor
            ? {
                author: previousDisplay,
                authorColor: authorColorForName(previousDisplay),
                authorIsFallback: true,
              }
            : {}),
        };
      };
      const cached = this.cache[feed.id];
      if (cached) {
        this.cache = { ...this.cache, [feed.id]: cached.map(revert) };
      }
      this.articles = this.articles.map(revert);
      // Rollback must reach IndexedDB too: persistState writes feeds and cache
      // independently, so one half may already hold the rejected name.
      void this.persistState();
      const message =
        error instanceof Error
          ? error.message
          : "The source name could not be saved.";
      detail.settle?.({ ok: false, error: message });
    }
  }

  private applyFeedTitleToCache(
    feedId: string,
    previousTitle: string,
    title: string,
  ): void {
    const previousNames = new Set([previousTitle]);
    const update = (article: Article): Article => {
      if (article.feedId !== feedId) return article;
      const isFallbackAuthor = hasFallbackAuthor(article, previousNames);
      if (article.feedTitle === title && !isFallbackAuthor) return article;
      return {
        ...article,
        feedTitle: title,
        ...(isFallbackAuthor
          ? {
              author: title,
              authorColor: authorColorForName(title),
              authorIsFallback: true,
            }
          : {}),
      };
    };
    const cached = this.cache[feedId];
    if (cached) {
      this.cache = { ...this.cache, [feedId]: cached.map(update) };
    }
    this.articles = this.articles.map(update);
  }

  private onResetFeedIcon = (event: CustomEvent<string>): void => {
    void this.resetFeedIcon(event.detail);
  };

  /**
   * Reset is transactional: the current avatar survives until the refetch
   * finishes and discovery returns a usable icon. A failed fetch or probe
   * leaves the stored icon and version alone, so Reset stays available.
   */
  private async resetFeedIcon(id: string): Promise<void> {
    if (!id || this.busyIds.includes(id)) return;

    const feed = this.feeds.find((item) => item.id === id);
    if (!feed) return;

    const expectedAvatar = feed.customIcon;
    const expectedRevision = feed.avatarRevision ?? 0;
    const instance = this.feedInstances.get(id) ?? 0;
    const isCurrent = (): boolean =>
      (this.feedInstances.get(id) ?? 0) === instance;
    this.announce("status", `Refreshing ${feedDisplayTitle(feed)} icon…`);

    const { feed: updated, discoveredIcon } = await this.refreshFeedWithResult(
      feed,
      { awaitIcon: true },
    );

    if (updated.lastError) {
      this.announce(
        "alert",
        `${feedDisplayTitle(feed)} icon could not refresh: ${updated.lastError.message}`,
      );
      return;
    }

    // The feed may have been removed or edited while discovery was running.
    const current = this.feeds.find((item) => item.id === id);
    if (!current) {
      this.announce(
        "status",
        `${feedDisplayTitle(feed)} icon refresh cancelled.`,
      );
      return;
    }

    if (
      !isCurrent() ||
      current.customIcon !== expectedAvatar ||
      (current.avatarRevision ?? 0) !== expectedRevision
    ) {
      this.announce(
        "status",
        `${feedDisplayTitle(feed)} icon reset was skipped because the avatar changed.`,
      );
      return;
    }

    if (!discoveredIcon) {
      this.announce(
        "status",
        `${feedDisplayTitle(feed)} has no usable feed icon; the current avatar was kept.`,
      );
      return;
    }

    const next: Feed = {
      ...current,
      icon: discoveredIcon,
      iconVersion: ICON_RULES_VERSION,
      avatarRevision: (current.avatarRevision ?? 0) + 1,
    };
    const appliedRevision = next.avatarRevision;
    delete next.customIcon;
    // Restore only if this reset's values are still the ones in state; a
    // newer avatar or icon wins. Runs inside the save chain so a queued full
    // save cannot read the optimistic removal first.
    const rollback = (): void => {
      if (!isCurrent()) return;
      this.feeds = this.feeds.map((item) => {
        if (item.id !== id) return item;
        // A newer avatar or reset wins completely.
        if (item.customIcon || item.avatarRevision !== appliedRevision) {
          return item;
        }
        // A newer refresh may have taken the icon fields; the failed reset
        // must still restore the user's avatar.
        const iconIsOurs =
          item.icon === discoveredIcon &&
          item.iconVersion === ICON_RULES_VERSION;
        return withCustomIcon(
          iconIsOurs
            ? {
                ...item,
                icon: current.icon,
                iconVersion: current.iconVersion,
              }
            : item,
          this.committedIcons.has(id)
            ? this.committedIcons.get(id)
            : transaction.baseline,
        );
      });
    };

    const transaction = this.beginAvatarTransaction(
      id,
      expectedAvatar,
      current,
    );
    this.feeds = this.feeds.map((item) => (item.id === id ? next : item));

    try {
      await this.persistFeeds(false, rollback, {
        id,
        feed: next,
        instance,
        token: transaction.token,
        commit: () => this.committedIcons.set(id, undefined),
      });
      if (isCurrent()) {
        this.announce("status", `${feedDisplayTitle(feed)} icon refreshed.`);
      }
    } catch {
      this.announce(
        "alert",
        `${feedDisplayTitle(feed)} icon could not be saved.`,
      );
    } finally {
      this.endAvatarTransaction(id, transaction.token);
    }
  }

  private removeFeed(id: string): void {
    this.feeds = this.feeds.filter((feed) => feed.id !== id);
    delete this.cache[id];
    this.avatarOps.delete(id);
    this.renameOps.delete(id);
    this.pendingAvatarFeeds.delete(id);
    this.committedIcons.delete(id);
    this.registerFeedInstance(id);
    const clearedSource = this.sourceFilter === id;
    if (clearedSource) this.sourceFilter = null;
    this.syncArticlesFromState();
    this.persistState();
    if (clearedSource || this.feeds.length === 0) this.resetPagination();
  }

  private setScope(value: Scope): void {
    this.scope = value;
    this.closeFilter();
    this.resetPagination();
  }

  private setSavedFilter(value: SavedFilter): void {
    this.savedFilter = value;
    this.closeFilter();
  }

  private setSource(value: string | null): void {
    this.sourceFilter = value;
    this.closeFilter("always");
    this.resetPagination();
  }

  private onSourceChange = (event: Event): void => {
    const value = (event as CustomEvent<{ value: string | null }>).detail
      ?.value;
    this.setSource(value && value !== "all" ? value : null);
  };

  private onSourcePress = (event: Event): void => {
    if (event.type === "keydown") {
      const key = (event as KeyboardEvent).key;
      if (key !== "Enter" && key !== " ") return;
    }
    const target = event.target;
    if (target instanceof Element && target.closest("ui-listbox-item")) {
      this.closeFilter("always");
    }
  };

  private clearFilters(): void {
    this.scope = "all";
    this.sourceFilter = null;
    this.closeFilter();
    this.resetPagination();
  }

  private toggleJournalInfo = (): void => {
    this.journalInfoOpen = !this.journalInfoOpen;
  };

  private onJournalAdd = (
    event: CustomEvent<{
      articleId: string;
      body: string;
      submissionId: string;
    }>,
  ): void => {
    void this.addJournalFromDialog(event.detail);
  };

  private async addJournalFromDialog(detail: {
    articleId: string;
    body: string;
    submissionId: string;
  }): Promise<boolean> {
    const dialog = this.querySelector<IkPostDialog>("ik-post-dialog");
    const article = this.articles.find((item) => item.id === detail.articleId);
    if (!article) {
      dialog?.notifyJournalFailed(
        detail.submissionId,
        "This post is no longer available.",
      );
      return false;
    }

    const next = addJournalEntry(this.journalEntries, {
      articleId: article.id,
      body: detail.body.slice(0, JOURNAL_MAX_LENGTH),
      articleTitle: article.title,
      feedTitle: article.feedTitle,
      articleLink: article.link,
      articlePublishedAt: article.publishedAt,
    });
    if (next === this.journalEntries) return false;

    const added = next.find(
      (entry) => !this.journalEntries.some((item) => item.id === entry.id),
    );
    this.journalEntries = next;

    try {
      await this.requestJournalWrite();
      dialog?.notifyJournalSaved(detail.submissionId);
      return true;
    } catch {
      if (added) {
        this.journalEntries = this.journalEntries.filter(
          (entry) => entry.id !== added.id,
        );
      }
      this.announce(
        "alert",
        "Journal note could not be saved. Your draft is still in the composer.",
      );
      dialog?.notifyJournalFailed(detail.submissionId, "Not saved. Try again.");
      void this.requestJournalWrite().catch(() => undefined);
      return false;
    }
  }

  private onJournalDelete = (
    event: CustomEvent<{ entryId: string; operationId: string }>,
  ): void => {
    void this.deleteJournalFromDialog(event.detail);
  };

  private async deleteJournalFromDialog(detail: {
    entryId: string;
    operationId: string;
  }): Promise<boolean> {
    const dialog = this.querySelector<IkPostDialog>("ik-post-dialog");
    const entry = this.journalEntries.find(
      (item) => item.id === detail.entryId,
    );
    if (!entry) {
      dialog?.notifyJournalDeleteFailed(
        detail.operationId,
        "That note is no longer here.",
      );
      return false;
    }

    this.journalEntries = removeJournalEntry(this.journalEntries, entry.id);
    try {
      await this.requestJournalWrite();
      dialog?.notifyJournalDeleteSaved(detail.operationId);
      return true;
    } catch {
      if (!this.journalEntries.some((item) => item.id === entry.id)) {
        this.journalEntries = [...this.journalEntries, entry].sort(
          (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
        );
      }
      this.announce("alert", "Journal deletion could not be saved.");
      dialog?.notifyJournalDeleteFailed(
        detail.operationId,
        "Could not delete that note. The write failed.",
      );
      void this.requestJournalWrite().catch(() => undefined);
      return false;
    }
  }

  /**
   * Coalesce Journal writes: each pass saves the current entries, so a later
   * mutation can never persist a snapshot that was already rolled back.
   */
  private requestJournalWrite(): Promise<void> {
    this.journalDirty = true;
    if (!this.journalWrite) {
      this.journalWrite = this.flushJournalWrites().finally(() => {
        this.journalWrite = null;
      });
    }
    return this.journalWrite;
  }

  private async flushJournalWrites(): Promise<void> {
    while (this.journalDirty) {
      this.journalDirty = false;
      await saveJournal(this.journalEntries);
    }
    this.clearWriteError("journal");
  }

  private loadMore = (): void => {
    if (isMindfulEmpty(this.mindful)) return;

    const board = this.getBoard();
    const next = board?.getBatchSize() ?? this.pageSize;
    this.pageSize = next;
    this.limit = (this.limit || next) + next;
  };

  private resetPagination(): void {
    this.graceId = null;
    this.graceClearPending = false;
    this.limit = 0;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    void this.updateComplete.then(() => this.syncPageSize(true));
  }

  private syncPageSize(force = false): void {
    if (this.section !== "board") return;

    const board = this.getBoard();
    const size = board?.getBatchSize() ?? this.pageSize;
    this.pageSize = size;
    if (force || this.limit === 0) {
      this.limit = size;
    }
  }

  private getBoard(): IkBoard | null {
    return this.querySelector<IkBoard>('ui-tabs-panel[value="board"] ik-board');
  }

  private getActiveBoard(): IkBoard | null {
    const value = this.section === "saved" ? "saved" : "board";
    return this.querySelector<IkBoard>(
      `ui-tabs-panel[value="${value}"] ik-board`,
    );
  }

  /**
   * Close the filter menu. "menu" keeps main's focus rule (return focus only
   * when it was inside the menu), "always" is for a selection (whose option
   * disappears when the menu closes), and "never" is for an outside press.
   */
  private closeFilter(returnFocus: "menu" | "always" | "never" = "menu"): void {
    const details = this.querySelector<HTMLDetailsElement>(".ik-filter");
    if (!details?.open) return;
    const hadFocus = details.contains(document.activeElement);
    details.open = false;
    if (returnFocus === "never") return;
    if (returnFocus === "menu" && !hadFocus) return;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLElement>(
        ".ik-filter:not([open]) > .ik-filter__button",
      )?.focus({ preventScroll: true });
    });
  }

  private onDensity = (event: Event): void => {
    const detail = (event as CustomEvent<boolean>).detail;
    this.compact = typeof detail === "boolean" ? detail : !this.compact;
    this.classList.toggle("is-compact", this.compact);
    saveCompact(this.compact);
  };

  private onDocumentClick = (event: MouseEvent): void => {
    const details = this.querySelector<HTMLDetailsElement>(".ik-filter");
    if (!details?.open) return;
    if (event.target instanceof Node && details.contains(event.target)) return;
    this.closeFilter("never");
  };

  private onDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      const details = this.querySelector<HTMLDetailsElement>(".ik-filter");
      if (details?.open) {
        event.preventDefault();
        this.closeFilter();
      }
      return;
    }

    if (
      event.key.toLowerCase() !== "f" ||
      event.repeat ||
      this.proxyOpen ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [contenteditable='true']")) {
      return;
    }

    if (this.postOpen) {
      const dialog = this.querySelector<IkPostDialog>("ik-post-dialog");
      if (!dialog) return;
      event.preventDefault();
      dialog.toggleSave();
      return;
    }

    if (this.section !== "board" && this.section !== "saved") return;
    const board = this.getActiveBoard();
    const id = board?.keyboardTargetId();
    if (!id) return;
    const article = this.articles.find((item) => item.id === id);
    if (!article) return;

    event.preventDefault();
    this.onToggleSave(
      new CustomEvent("ik-toggle-save", {
        detail: { id, starred: !article.starred },
      }),
    );
  };
}

customElements.define("ik-app", IkApp);

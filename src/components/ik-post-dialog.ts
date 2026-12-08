import { html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import type { UiDialogElement } from "@ui-sdk/web/dialog";
import type { Article, JournalEntry } from "../data/types";
import { compactNumber, relativeTime } from "../lib/format";
import { JOURNAL_MAX_LENGTH, journalForArticle } from "../lib/journal-store";
import {
  mediaFadeState,
  mediaScrollState,
  postLayout,
} from "../lib/post-layout";
import { defaultProfile, profileInitials, type Profile } from "../lib/profile";
import { avatar } from "../ui/avatar";
import { IkElement } from "../ui/base";
import {
  clockIcon,
  closeIcon,
  externalIcon,
  heartIcon,
  infoIcon,
  lockIcon,
  starIcon,
  starOutlineIcon,
  trashIcon,
  triangleDownIcon,
  triangleUpIcon,
} from "../ui/icons";
import "./ik-poster";

type Rail = "comments" | "journal";

let operationSeq = 0;
const nextOperationId = (): string => `journal-${++operationSeq}`;

const PANE_SELECTORS = [
  ".ik-post__media-scroll",
  ".ik-post__content-scroll",
  ".ik-post__rail-scroll",
] as const;

const INNER_PANE_SELECTORS = [
  ".ik-post__figure",
  ".ik-post__content-pane",
  ".ik-post__rail-pane",
] as const;

function relativeLabel(iso: string): string {
  const relative = relativeTime(iso);
  if (relative === "now") return "just now";
  if (/^\d+[mhd]$/.test(relative)) return `${relative} ago`;
  return relative;
}

export class IkPostDialog extends IkElement {
  static properties = {
    article: { attribute: false },
    journalEntries: { attribute: false },
    feedAvatars: { attribute: false },
    profile: { attribute: false },
    expanded: { state: true },
    saved: { state: true },
    imageFailed: { state: true },
    rail: { state: true },
    journalDraft: { state: true },
    journalComposerOpen: { state: true },
    pendingDeleteId: { state: true },
    discardConfirm: { state: true },
    journalSaving: { state: true },
    journalError: { state: true },
    pendingSubmissionId: { state: true },
    journalDeletingId: { state: true },
    pendingDeleteOperation: { state: true },
    journalDeleteError: { state: true },
    mediaCanScrollUp: { state: true },
    mediaCanScrollDown: { state: true },
    contentCanScrollUp: { state: true },
    contentCanScrollDown: { state: true },
    railCanScrollUp: { state: true },
    railCanScrollDown: { state: true },
    contentOverflow: { state: true },
  };

  article: Article | null = null;
  journalEntries: JournalEntry[] = [];
  feedAvatars: Record<string, string> = {};
  profile: Profile = defaultProfile();
  expanded = false;
  saved = false;
  imageFailed = false;
  rail: Rail = "comments";
  journalDraft = "";
  journalComposerOpen = false;
  pendingDeleteId: string | null = null;
  discardConfirm = false;
  journalSaving = false;
  journalError = "";
  pendingSubmissionId: string | null = null;
  journalDeletingId: string | null = null;
  pendingDeleteOperation: string | null = null;
  journalDeleteError: {
    entryId: string;
    operationId: string;
    message: string;
  } | null = null;
  mediaCanScrollUp = false;
  mediaCanScrollDown = false;
  contentCanScrollUp = false;
  contentCanScrollDown = false;
  railCanScrollUp = false;
  railCanScrollDown = false;
  /** null until the clamped content has been measured. */
  contentOverflow: boolean | null = null;

  private dialogEl: UiDialogElement | null = null;
  private dialogOpen = false;
  private paneObserver?: ResizeObserver;
  private paneFrame = 0;
  private clampFrame = 0;

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("resize", this.onResize);
    void this.attachDialog();
  }

  disconnectedCallback(): void {
    window.removeEventListener("resize", this.onResize);
    this.disconnectPaneObserver();
    if (this.paneFrame) cancelAnimationFrame(this.paneFrame);
    this.paneFrame = 0;
    if (this.clampFrame) cancelAnimationFrame(this.clampFrame);
    this.clampFrame = 0;
    this.dialogEl?.removeEventListener("openchange", this.onDialogChange);
    this.dialogEl?.removeEventListener(
      "openchangecomplete",
      this.onDialogComplete,
    );
    super.disconnectedCallback();
  }

  protected async firstUpdated(): Promise<void> {
    await this.attachDialog();
  }

  private async attachDialog(): Promise<void> {
    await customElements.whenDefined("ui-dialog");
    if (!this.isConnected) return;
    this.dialogEl = this.querySelector<UiDialogElement>("ui-dialog");
    this.dialogEl?.addEventListener("openchange", this.onDialogChange);
    this.dialogEl?.addEventListener(
      "openchangecomplete",
      this.onDialogComplete,
    );
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    const layoutChanged = [
      "article",
      "journalEntries",
      "rail",
      "journalComposerOpen",
      "expanded",
    ].some((key) => changed.has(key));

    if (layoutChanged) {
      this.schedulePaneState();
      if (this.contentOverflow !== null) this.contentOverflow = null;
    }

    if (
      this.contentOverflow === null &&
      (layoutChanged || changed.has("contentOverflow"))
    ) {
      this.scheduleClampState();
    }
  }

  async open(article: Article): Promise<void> {
    this.article = article;
    this.expanded = false;
    this.saved = Boolean(article.starred);
    this.imageFailed = false;
    this.journalDraft = "";
    this.journalComposerOpen = false;
    this.pendingDeleteId = null;
    this.discardConfirm = false;
    this.journalSaving = false;
    this.journalError = "";
    this.pendingSubmissionId = null;
    this.journalDeletingId = null;
    this.pendingDeleteOperation = null;
    this.journalDeleteError = null;
    this.mediaCanScrollUp = false;
    this.mediaCanScrollDown = false;
    this.contentCanScrollUp = false;
    this.contentCanScrollDown = false;
    this.railCanScrollUp = false;
    this.railCanScrollDown = false;
    this.contentOverflow = null;

    const comments = article.comments ?? [];
    const entries = journalForArticle(this.journalEntries, article.id);
    this.rail = entries.length > 0 ? "journal" : "comments";

    await this.updateComplete;

    if (!this.dialogEl) {
      await customElements.whenDefined("ui-dialog");
      this.dialogEl = this.querySelector<UiDialogElement>("ui-dialog");
    }

    this.dialogOpen = true;
    void this.dialogEl?.api?.open();
    this.resetPaneScrolls();
  }

  render(): TemplateResult {
    return html`
      <ui-dialog
        dismissible=${this.journalDirty || this.journalBusy ? "false" : nothing}
        @dismissattempt=${this.onDismissAttempt}
      >
        <ui-dialog-backdrop hidden></ui-dialog-backdrop>
        <ui-dialog-content hidden tabindex="-1" initial-focus="content">
          ${this.article ? this.renderPost(this.article) : nothing}
        </ui-dialog-content>
      </ui-dialog>
    `;
  }

  private renderPost(article: Article): TemplateResult {
    const comments = article.comments ?? [];
    const entries = journalForArticle(this.journalEntries, article.id);
    const hasComments = comments.length > 0;
    const hasJournal = entries.length > 0 || this.journalComposerOpen;
    const layout = postLayout(hasComments, hasJournal);
    const needsExpand = article.content.join(" ").length > 420;
    const clampable = layout === "two" && needsExpand && !this.expanded;
    const clamped = clampable && this.contentOverflow !== false;
    const showExpand =
      layout === "two" &&
      needsExpand &&
      (this.expanded || this.contentOverflow === true);

    return html`
      <div class="ik-post" data-layout=${layout}>
        ${this.renderHeader(article)}
        ${
          article.systemNote
            ? html`
                <div class="ik-post__note">
                  ${infoIcon}
                  <p>${article.systemNote}</p>
                </div>
              `
            : nothing
        }
        ${
          layout === "three"
            ? html`
                <div class="ik-post__body" data-layout="three">
                  <section class="ik-post__post-card">
                    ${this.renderMedia(article)}
                    ${this.renderContent(article, false, false, false)}
                  </section>
                  ${this.renderRail(article, comments, entries, hasComments, hasJournal)}
                </div>
              `
            : html`
                <div class="ik-post__body" data-layout="two">
                  ${this.renderMedia(article)}
                  <section class="ik-post__content-card">
                    ${this.renderContent(article, clamped, showExpand, true)}
                  </section>
                </div>
              `
        }
      </div>
    `;
  }

  private renderHeader(article: Article): TemplateResult {
    const posted = relativeLabel(article.publishedAt);

    return html`
      <div class="ik-post__bar">
        ${avatar({
          name: article.author,
          color: article.authorColor,
          src: article.authorAvatar ?? this.feedAvatars[article.feedId],
          className: "ik-post__avatar",
          loading: "eager",
        })}
        <div class="ik-post__identity">
          <strong>${article.author}</strong>
          <span class="ik-post__date">${clockIcon}${posted}</span>
        </div>
        <div class="ik-post__actions">
          <button
            class=${`ik-post__save${this.saved ? " is-saved" : ""}`}
            type="button"
            aria-pressed=${this.saved ? "true" : "false"}
            aria-label="Star post"
            aria-keyshortcuts="F"
            title=${this.saved ? "Unstar post" : "Star post"}
            @click=${this.toggleSave}
          >
            ${this.saved ? starIcon : starOutlineIcon}
          </button>
          <button
            class="ik-post__close"
            type="button"
            aria-label="Close post"
            ?disabled=${this.journalBusy}
            @click=${this.requestClose}
          >
            ${closeIcon}
          </button>
        </div>
      </div>
    `;
  }

  private renderMedia(article: Article): TemplateResult {
    const hasImage = Boolean(article.image) && !this.imageFailed;
    const canOpenImage =
      hasImage && Boolean(article.image) && !article.image!.startsWith("data:");

    return html`
      <figure class="ik-post__figure">
        ${
          hasImage
            ? html`
                <div
                  class="ik-post__media-scroll"
                  role="region"
                  tabindex=${
                    this.mediaCanScrollUp || this.mediaCanScrollDown
                      ? "0"
                      : "-1"
                  }
                  aria-label=${
                    this.mediaCanScrollUp || this.mediaCanScrollDown
                      ? "Post image. Scroll for more."
                      : "Post image."
                  }
                  @scroll=${this.onPaneScroll}
                >
                  <img
                    class="ik-post__image"
                    src=${article.image}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerpolicy="no-referrer"
                    @load=${this.onImageLoad}
                    @error=${this.onImageError}
                  />
                </div>
                <button
                  class="ik-post__media-arrow ik-post__scroll-arrow is-up"
                  type="button"
                  aria-label="Scroll image up"
                  ?hidden=${!this.mediaCanScrollUp}
                  @click=${() => this.scrollPane("media", -1)}
                >
                  ${triangleUpIcon}
                </button>
                <button
                  class="ik-post__media-arrow ik-post__scroll-arrow is-down"
                  type="button"
                  aria-label="Scroll image down"
                  ?hidden=${!this.mediaCanScrollDown}
                  @click=${() => this.scrollPane("media", 1)}
                >
                  ${triangleDownIcon}
                </button>
                ${
                  canOpenImage
                    ? html`
                        <a
                          class="ik-post__media-open"
                          href=${article.image}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open image in a new tab"
                          title="Open image in a new tab"
                        >
                          ${externalIcon}
                        </a>
                      `
                    : nothing
                }
              `
            : html`<ik-poster .article=${article}></ik-poster>`
        }
        ${
          article.picked
            ? html`<figcaption class="ik-post__pick">Fairy Picks</figcaption>`
            : nothing
        }
      </figure>
    `;
  }

  private renderContent(
    article: Article,
    clamped: boolean,
    showExpand: boolean,
    showJournal: boolean,
  ): TemplateResult {
    return html`
      <div class="ik-post__content-pane">
        <div
          class=${`ik-post__content-scroll${clamped ? " is-collapsed" : ""}`}
          tabindex=${
            this.contentCanScrollUp || this.contentCanScrollDown ? "0" : "-1"
          }
          role="region"
          aria-label=${
            this.contentCanScrollUp || this.contentCanScrollDown
              ? "Post content. Scroll for more."
              : "Post content."
          }
          @scroll=${this.onPaneScroll}
        >
          <ui-dialog-title as-child>
            <h2 class="ik-post__title">
              <span class="ik-tag">[${article.tag}]</span>
              ${article.title}
            </h2>
          </ui-dialog-title>

          <ui-dialog-description as-child>
            <p class="ik-post__meta">
              <strong>${article.feedTitle}</strong>
              <span>·</span> ${article.minutes} min read
            </p>
          </ui-dialog-description>

          <div class=${`ik-post__clamp${clamped ? " is-clamped" : ""}`}>
            <div class=${`ik-post__content${clamped ? " is-clamped" : ""}`}>
              ${
                article.contentHtml
                  ? unsafeHTML(article.contentHtml)
                  : article.content
                      .filter((paragraph) => paragraph.trim().length > 0)
                      .map((paragraph) => html`<p>${paragraph}</p>`)
              }
            </div>

            ${
              showExpand
                ? html`
                    <button
                      class="ik-post__expand"
                      type="button"
                      @click=${this.toggleExpanded}
                    >
                      ${this.expanded ? triangleUpIcon : triangleDownIcon}
                      <span>${this.expanded ? "Collapse" : "Expand"}</span>
                    </button>
                  `
                : nothing
            }
          </div>

          ${
            article.quoted
              ? html`
                  <blockquote class="ik-quote">
                    <div class="ik-quote__head">
                      <span class="ik-quote__label"
                        >▸ ${article.quoted.feedTitle}</span
                      >
                      <span class="ik-tag">[${article.quoted.tag}]</span>
                    </div>
                    <strong>${article.quoted.title}</strong>
                    <p>${article.quoted.excerpt}</p>
                  </blockquote>
                `
              : nothing
          }

          <div class="ik-post__tags">
            <span class="ik-chip">#${article.tag.toLowerCase()}</span>
            <span class="ik-chip"
              >#${article.feedTitle
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "")}</span
            >
          </div>

          <div class="ik-post__content-actions">
            ${
              article.link
                ? html`
                    <a
                      class="ik-post__original"
                      href=${article.link}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open original
                    </a>
                  `
                : html`
                    <span
                      class="ik-post__original is-disabled"
                      title="This post has no original link"
                    >
                      Open original
                    </span>
                  `
            }
            ${
              showJournal
                ? html`
                    <button
                      class="ik-post__journal"
                      type="button"
                      @click=${this.openJournal}
                    >
                      Write to Journal
                    </button>
                  `
                : nothing
            }
          </div>
          ${this.renderScrollControls(
            "content",
            "content",
            this.contentCanScrollUp,
            this.contentCanScrollDown,
          )}
        </div>
      </div>
    `;
  }

  private renderScrollControls(
    pane: "content" | "rail",
    label: string,
    canScrollUp: boolean,
    canScrollDown: boolean,
  ): TemplateResult {
    return html`
      <button
        class="ik-post__scroll-arrow is-up"
        type="button"
        aria-label=${`Scroll ${label} up`}
        ?hidden=${!canScrollUp}
        @click=${() => this.scrollPane(pane, -1)}
      >
        ${triangleUpIcon}
      </button>
      <button
        class="ik-post__scroll-arrow is-down"
        type="button"
        aria-label=${`Scroll ${label} down`}
        ?hidden=${!canScrollDown}
        @click=${() => this.scrollPane(pane, 1)}
      >
        ${triangleDownIcon}
      </button>
    `;
  }

  private renderRail(
    article: Article,
    comments: NonNullable<Article["comments"]>,
    entries: JournalEntry[],
    hasComments: boolean,
    hasJournal: boolean,
  ): TemplateResult {
    const rail: Rail =
      this.rail === "journal" && !hasJournal ? "comments" : this.rail;
    const tabbed = hasComments && hasJournal;

    const header = hasJournal
      ? html`
          <header class="ik-post__rail-head">
            ${
              tabbed
                ? html`
                    <ui-tabs-list
                      class="ik-post__rail-tabs"
                      aria-label="Comments and journal"
                    >
                      <ui-tabs-tab value="comments">
                        <button type="button">
                          Comments <span>${comments.length}</span>
                        </button>
                      </ui-tabs-tab>
                      <ui-tabs-tab value="journal">
                        <button type="button">
                          ${lockIcon} Journal <span>${entries.length}</span>
                        </button>
                      </ui-tabs-tab>
                    </ui-tabs-list>
                  `
                : html`
                    <h3>Journal</h3>
                    <span class="ik-post__private">
                      ${lockIcon} Private field log
                    </span>
                  `
            }
          </header>
        `
      : nothing;

    const pane = html`
      <div class="ik-post__rail-pane">
        <div
          class="ik-post__rail-scroll"
          tabindex=${
            this.railCanScrollUp || this.railCanScrollDown ? "0" : "-1"
          }
          role="region"
          aria-label=${
            this.railCanScrollUp || this.railCanScrollDown
              ? "Comments and journal. Scroll for more."
              : "Comments and journal."
          }
          @scroll=${this.onPaneScroll}
        >
          ${
            tabbed
              ? html`
                  <ui-tabs-panel
                    class="ik-post__rail-panel"
                    value="comments"
                    keep-mounted
                  >
                    ${this.renderComments(comments, entries)}
                  </ui-tabs-panel>
                  <ui-tabs-panel
                    class="ik-post__rail-panel"
                    value="journal"
                    keep-mounted
                  >
                    ${this.renderJournalEntries(entries)}
                  </ui-tabs-panel>
                `
              : rail === "journal"
                ? this.renderJournalEntries(entries)
                : this.renderComments(comments, entries)
          }
        </div>
        ${this.renderScrollControls(
          "rail",
          rail === "journal" ? "journal" : "comments",
          this.railCanScrollUp,
          this.railCanScrollDown,
        )}
      </div>
    `;

    return html`
      <aside
        class="ik-post__rail"
        tabindex="-1"
        aria-label="Post discussion and journal"
      >
        ${
          tabbed
            ? html`
                <ui-tabs
                  class="ik-post__rail-tabs-root"
                  .value=${rail}
                  @valuechange=${this.onRailChange}
                >
                  ${header} ${pane}
                </ui-tabs>
              `
            : html`${header} ${pane}`
        }
        ${
          rail === "journal" && this.journalComposerOpen
            ? this.renderComposer()
            : nothing
        }
      </aside>
    `;
  }

  private renderComments(
    comments: NonNullable<Article["comments"]>,
    entries: JournalEntry[],
  ): TemplateResult {
    if (comments.length === 0) {
      return html`<p class="ik-post__rail-empty">No comments yet.</p>`;
    }

    return html`
      <div class="ik-post__rail-list">
        ${repeat(
          comments,
          (comment) => comment.id,
          (comment, index) => html`
            <article class="ik-post__rail-item">
              ${avatar({
                name: comment.author,
                color: comment.color,
                className: "ik-post__avatar ik-post__avatar--sm",
              })}
              <div class="ik-post__rail-body">
                <header>
                  <strong>${comment.author}</strong>
                  <span class="ik-post__floor">${index + 1}F</span>
                </header>
                <p>${comment.text}</p>
                <span class="ik-post__likes">
                  ${heartIcon}${compactNumber(comment.likes)}
                </span>
              </div>
            </article>
          `,
        )}
      </div>

      <div class="ik-post__rail-footer">
        <p class="ik-post__rail-end">– No more comments –</p>
        <button
          class="ik-post__journal ik-post__rail-action"
          type="button"
          @click=${this.openJournal}
        >
          ${entries.length > 0 ? "Write more entries" : "Write to Journal"}
        </button>
      </div>
    `;
  }

  private renderJournalEntries(entries: JournalEntry[]): TemplateResult {
    return html`
      ${
        this.journalDeleteError
          ? html`
              <div
                class="ik-post__journal-error"
                role="group"
                aria-label="Journal delete problem"
              >
                <span>${this.journalDeleteError.message}</span>
                <button
                  class="ik-post__delete-text is-danger"
                  type="button"
                  data-retry-delete
                  @click=${this.retryDelete}
                >
                  Retry
                </button>
              </div>
            `
          : nothing
      }
      ${
        entries.length === 0
          ? html`
              <p class="ik-post__rail-empty">
                No notes yet. Add a private note below.
              </p>
            `
          : html`
              <div class="ik-post__rail-list">
                ${repeat(
                  entries,
                  (entry) => entry.id,
                  (entry) => html`
                    <article class="ik-post__rail-item">
                      ${avatar({
                        name: this.profile.name,
                        src: this.profile.avatar,
                        className: "ik-post__avatar ik-post__avatar--sm",
                        fallback: profileInitials(this.profile.name),
                      })}
                      <div class="ik-post__rail-body">
                        <header>
                          <strong>You</strong>
                          <span class="ik-post__floor"
                            >${lockIcon} private</span
                          >
                        </header>
                        <p>${entry.body}</p>
                        <span class="ik-post__rail-date"
                          >${relativeLabel(entry.createdAt)}</span
                        >
                      </div>
                      ${
                        this.pendingDeleteId === entry.id
                          ? html`
                              <span
                                class="ik-post__delete-confirm"
                                role="group"
                                aria-label="Delete journal entry?"
                              >
                                <button
                                  class="ik-post__delete-text is-danger"
                                  type="button"
                                  data-confirm-delete=${entry.id}
                                  ?disabled=${this.journalBusy}
                                  @click=${() =>
                                    this.confirmDeleteJournal(entry.id)}
                                >
                                  Delete
                                </button>
                                <button
                                  class="ik-post__delete-text"
                                  type="button"
                                  data-cancel-delete
                                  ?disabled=${this.journalBusy}
                                  @click=${this.cancelDeleteJournal}
                                >
                                  Cancel
                                </button>
                              </span>
                            `
                          : html`
                              <button
                                class="ik-post__delete"
                                type="button"
                                aria-label="Delete journal entry"
                                title="Delete note"
                                data-ask-delete=${entry.id}
                                ?disabled=${this.journalBusy}
                                @click=${() => this.askDeleteJournal(entry.id)}
                              >
                                ${trashIcon}
                              </button>
                            `
                      }
                    </article>
                  `,
                )}
              </div>
            `
      }
      ${
        entries.length > 0 && !this.journalComposerOpen
          ? html`
              <div class="ik-post__rail-footer">
                <button
                  class="ik-post__journal ik-post__rail-action"
                  type="button"
                  @click=${this.openJournal}
                >
                  Write more entries
                </button>
              </div>
            `
          : nothing
      }
    `;
  }

  private renderComposer(): TemplateResult {
    return html`
      <form class="ik-post__composer" @submit=${this.addJournal}>
        <label class="ik-post__composer-label" for="ik-journal-entry">
          ${lockIcon} Private note
        </label>
        <textarea
          id="ik-journal-entry"
          class="ik-post__composer-input"
          rows="3"
          maxlength=${JOURNAL_MAX_LENGTH}
          placeholder="Write a private note about this post…"
          .value=${this.journalDraft}
          ?disabled=${this.journalBusy}
          @input=${this.onJournalInput}
        ></textarea>
        ${
          this.journalError
            ? html`<p class="ik-post__composer-error">${this.journalError}</p>`
            : nothing
        }
        ${
          this.discardConfirm
            ? html`
                <div class="ik-post__discard" role="alert">
                  <p>Discard this draft?</p>
                  <div class="ik-post__discard-actions">
                    <button
                      class="ik-post__composer-cancel"
                      type="button"
                      data-keep-editing
                      @click=${this.keepEditing}
                    >
                      Keep editing
                    </button>
                    <button
                      class="ik-post__discard-button"
                      type="button"
                      ?disabled=${this.journalBusy}
                      @click=${this.discardDraft}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              `
            : nothing
        }
        <div class="ik-post__composer-actions">
          <span>Only stored on this device.</span>
          <button
            class="ik-post__composer-cancel"
            type="button"
            ?disabled=${this.journalBusy}
            @click=${this.cancelJournal}
          >
            Cancel
          </button>
          <button
            class="ik-post__composer-submit"
            type="submit"
            ?disabled=${!this.journalDraft.trim() || this.journalBusy}
          >
            ${
              this.journalSaving
                ? "Saving…"
                : this.journalError
                  ? "Retry"
                  : "Add note"
            }
          </button>
        </div>
      </form>
    `;
  }

  private onRailChange = (event: Event): void => {
    const value = (event as CustomEvent<{ value: Rail | null }>).detail?.value;
    if (value !== "comments" && value !== "journal") return;
    if (value === this.rail) return;
    this.rail = value;
    void this.updateComplete.then(() => {
      const scroller = this.querySelector<HTMLElement>(".ik-post__rail-scroll");
      if (scroller) scroller.scrollTop = 0;
      this.schedulePaneState();
    });
  };

  private openJournal = (): void => {
    this.rail = "journal";
    this.journalComposerOpen = true;
    this.discardConfirm = false;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLTextAreaElement>("#ik-journal-entry")?.focus();
      this.schedulePaneState();
    });
  };

  private onJournalInput = (event: Event): void => {
    this.journalDraft = (event.target as HTMLTextAreaElement).value;
    this.journalError = "";
    this.discardConfirm = false;
  };

  /** The app persisted this submission; close the composer. */
  notifyJournalSaved(submissionId: string): void {
    if (submissionId !== this.pendingSubmissionId) return;
    this.pendingSubmissionId = null;
    this.journalSaving = false;
    this.journalError = "";
    this.discardConfirm = false;
    this.journalDraft = "";
    this.journalComposerOpen = false;
    void this.updateComplete.then(() => {
      const scroller = this.querySelector<HTMLElement>(".ik-post__rail-scroll");
      scroller?.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
    });
  }

  /** The app rejected this submission; keep its draft for another try. */
  notifyJournalFailed(submissionId: string, message: string): void {
    if (submissionId !== this.pendingSubmissionId) return;
    this.pendingSubmissionId = null;
    this.journalSaving = false;
    this.journalError = message;
  }

  private addJournal = (event: Event): void => {
    event.preventDefault();
    if (!this.article || this.journalBusy) return;
    const body = this.journalDraft.trim();
    if (!body) return;

    this.journalError = "";
    this.journalSaving = true;
    this.pendingSubmissionId = nextOperationId();
    this.dispatchEvent(
      new CustomEvent("ik-journal-add", {
        detail: {
          articleId: this.article.id,
          body,
          submissionId: this.pendingSubmissionId,
        },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private cancelJournal = (): void => {
    this.journalDraft = "";
    this.journalComposerOpen = false;
    this.journalSaving = false;
    this.journalError = "";
    this.pendingSubmissionId = null;
    this.discardConfirm = false;
  };

  private askDeleteJournal = (id: string): void => {
    if (this.journalBusy) return;
    this.pendingDeleteId = id;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(
        `[data-confirm-delete="${id}"]`,
      )?.focus();
    });
  };

  private cancelDeleteJournal = (): void => {
    const id = this.pendingDeleteId;
    this.pendingDeleteId = null;
    if (!id) return;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(
        `[data-ask-delete="${id}"]`,
      )?.focus();
    });
  };

  private confirmDeleteJournal = (entryId: string): void => {
    if (this.journalBusy) return;
    const operationId = nextOperationId();
    this.pendingDeleteId = null;
    this.pendingDeleteOperation = operationId;
    this.journalDeletingId = entryId;
    this.journalDeleteError = null;
    this.dispatchEvent(
      new CustomEvent("ik-journal-delete", {
        detail: { entryId, operationId },
        bubbles: true,
        composed: true,
      }),
    );
  };

  notifyJournalDeleteSaved(operationId: string): void {
    if (operationId !== this.pendingDeleteOperation) return;
    this.pendingDeleteOperation = null;
    this.journalDeletingId = null;
    this.journalDeleteError = null;
    this.focusPostClose();
  }

  notifyJournalDeleteFailed(operationId: string, message: string): void {
    if (operationId !== this.pendingDeleteOperation) return;
    const entryId = this.journalDeletingId;
    this.pendingDeleteOperation = null;
    this.journalDeletingId = null;
    if (!entryId) return;
    this.journalDeleteError = { entryId, operationId, message };
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>("[data-retry-delete]")?.focus();
    });
  }

  private retryDelete = (): void => {
    const error = this.journalDeleteError;
    if (!error) return;
    this.confirmDeleteJournal(error.entryId);
  };

  private focusPostClose(): void {
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(".ik-post__close")?.focus();
    });
  }

  private toggleExpanded = (): void => {
    this.expanded = !this.expanded;
    if (this.expanded) return;
    // A collapsed pane hides its arrows, so it must not stay scrolled away
    // from the title when the reader collapses a long block.
    void this.updateComplete.then(() => {
      const scroller = this.querySelector<HTMLElement>(
        ".ik-post__content-scroll",
      );
      if (scroller) scroller.scrollTop = 0;
      this.schedulePaneState();
    });
  };

  toggleSave = (): void => {
    if (!this.article) return;

    this.saved = !this.saved;
    this.dispatchEvent(
      new CustomEvent("ik-toggle-save", {
        detail: { id: this.article.id, starred: this.saved },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private onImageError = (): void => {
    this.imageFailed = true;
    this.schedulePaneState();
  };

  private onImageLoad = (): void => {
    this.schedulePaneState();
  };

  private onPaneScroll = (): void => {
    this.syncPaneState();
  };

  private onResize = (): void => {
    this.schedulePaneState();
    this.contentOverflow = null;
    this.scheduleClampState();
  };

  private resetPaneScrolls(): void {
    for (const selector of PANE_SELECTORS) {
      const scroller = this.querySelector<HTMLElement>(selector);
      if (scroller) scroller.scrollTop = 0;
    }
    this.schedulePaneState();
  }

  private schedulePaneState(): void {
    if (this.paneFrame) cancelAnimationFrame(this.paneFrame);
    this.paneFrame = requestAnimationFrame(() => {
      this.paneFrame = 0;
      this.observePanes();
      this.syncPaneState();
    });
  }

  private scheduleClampState(): void {
    if (this.clampFrame) cancelAnimationFrame(this.clampFrame);
    this.clampFrame = requestAnimationFrame(() => {
      this.clampFrame = 0;
      this.measureClamp();
    });
  }

  private measureClamp(): void {
    const content = this.querySelector<HTMLElement>(
      ".ik-post__content.is-clamped",
    );
    if (!content) return;

    const overflows = content.scrollHeight > content.clientHeight + 1;
    if (this.contentOverflow !== overflows) this.contentOverflow = overflows;
  }

  private disconnectPaneObserver(): void {
    this.paneObserver?.disconnect();
    this.paneObserver = undefined;
  }

  private observePanes(): void {
    this.disconnectPaneObserver();
    if (!this.dialogOpen || typeof ResizeObserver === "undefined") return;
    this.paneObserver = new ResizeObserver(() => this.syncPaneState());
    for (const selector of [...PANE_SELECTORS, ...INNER_PANE_SELECTORS]) {
      const pane = this.querySelector<HTMLElement>(selector);
      if (pane) this.paneObserver.observe(pane);
    }
  }

  private syncPaneState(): void {
    this.syncPane(".ik-post__media-scroll", ".ik-post__figure", (up, down) => {
      if (this.mediaCanScrollUp !== up) this.mediaCanScrollUp = up;
      if (this.mediaCanScrollDown !== down) this.mediaCanScrollDown = down;
    });

    const content = this.querySelector<HTMLElement>(".ik-post__content-scroll");
    const clamped = content?.classList.contains("is-collapsed") ?? false;
    this.syncPane(
      ".ik-post__content-scroll",
      ".ik-post__content-pane",
      (up, down) => {
        const nextUp = clamped ? false : up;
        const nextDown = clamped ? false : down;
        if (this.contentCanScrollUp !== nextUp)
          this.contentCanScrollUp = nextUp;
        if (this.contentCanScrollDown !== nextDown) {
          this.contentCanScrollDown = nextDown;
        }
      },
      clamped,
    );

    this.syncPane(
      ".ik-post__rail-scroll",
      ".ik-post__rail-pane",
      (up, down) => {
        if (this.railCanScrollUp !== up) this.railCanScrollUp = up;
        if (this.railCanScrollDown !== down) this.railCanScrollDown = down;
      },
    );
  }

  private syncPane(
    scrollerSelector: string,
    wrapperSelector: string,
    apply: (canScrollUp: boolean, canScrollDown: boolean) => void,
    forceHidden = false,
  ): void {
    const scroller = this.querySelector<HTMLElement>(scrollerSelector);
    const wrapper = this.querySelector<HTMLElement>(wrapperSelector);
    const scrollTop = scroller?.scrollTop ?? 0;
    const clientHeight = scroller?.clientHeight ?? 0;
    const scrollHeight = scroller?.scrollHeight ?? 0;
    const state = mediaScrollState(scrollTop, clientHeight, scrollHeight);
    const fade = forceHidden
      ? { top: 0, bottom: 0 }
      : mediaFadeState(scrollTop, clientHeight, scrollHeight);

    wrapper?.style.setProperty("--ik-fade-top", fade.top.toFixed(3));
    wrapper?.style.setProperty("--ik-fade-bottom", fade.bottom.toFixed(3));
    const canScrollUp = forceHidden ? false : state.canScrollUp;
    const canScrollDown = forceHidden ? false : state.canScrollDown;
    apply(canScrollUp, canScrollDown);
    this.keepArrowFocus(scroller, wrapper, canScrollUp, canScrollDown);
  }

  private keepArrowFocus(
    scroller: HTMLElement | null,
    wrapper: HTMLElement | null,
    canScrollUp: boolean,
    canScrollDown: boolean,
  ): void {
    const active = document.activeElement as HTMLElement | null;
    if (!active || !wrapper?.contains(active)) return;
    if (!active.classList.contains("ik-post__scroll-arrow")) return;
    const hides =
      (active.classList.contains("is-up") && !canScrollUp) ||
      (active.classList.contains("is-down") && !canScrollDown);
    if (hides) scroller?.focus({ preventScroll: true });
  }

  private scrollPane(
    pane: "media" | "content" | "rail",
    direction: -1 | 1,
  ): void {
    const selector =
      pane === "media"
        ? ".ik-post__media-scroll"
        : pane === "content"
          ? ".ik-post__content-scroll"
          : ".ik-post__rail-scroll";
    const scroller = this.querySelector<HTMLElement>(selector);
    if (!scroller) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    scroller.scrollBy({
      top: direction * Math.max(140, scroller.clientHeight * 0.72),
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }

  private get journalDirty(): boolean {
    return this.journalComposerOpen && this.journalDraft.trim().length > 0;
  }

  private get journalBusy(): boolean {
    return this.journalSaving || this.pendingDeleteOperation !== null;
  }

  private onDismissAttempt = (): void => {
    if (this.journalBusy) return;
    if (!this.journalDirty) return;
    this.askDiscard();
  };

  private requestClose = (): void => {
    if (this.journalBusy) return;
    if (this.journalDirty) {
      this.askDiscard();
      return;
    }
    this.closeDialog();
  };

  private askDiscard = (): void => {
    this.discardConfirm = true;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>("[data-keep-editing]")?.focus();
    });
  };

  private keepEditing = (): void => {
    this.discardConfirm = false;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLTextAreaElement>(
        ".ik-post__composer-input",
      )?.focus();
    });
  };

  private discardDraft = (): void => {
    if (this.journalBusy) return;
    this.discardConfirm = false;
    this.journalDraft = "";
    this.journalComposerOpen = false;
    this.pendingSubmissionId = null;
    this.closeDialog();
  };

  private closeDialog(): void {
    void this.dialogEl?.api?.close();
  }

  private onDialogChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ value: boolean }>).detail;
    if (detail?.value === false) {
      this.dialogOpen = false;
      this.disconnectPaneObserver();
      this.discardConfirm = false;
      this.journalDraft = "";
      this.journalComposerOpen = false;
      this.journalSaving = false;
      this.journalError = "";
      this.pendingSubmissionId = null;
      this.pendingDeleteOperation = null;
      this.journalDeletingId = null;
      this.journalDeleteError = null;
      this.dispatchEvent(
        new CustomEvent("ik-post-closed", {
          bubbles: true,
          composed: true,
        }),
      );
    }
  };

  private onDialogComplete = (event: Event): void => {
    const detail = (event as CustomEvent<{ value: boolean }>).detail;
    if (detail?.value === false) {
      this.dispatchEvent(
        new CustomEvent("ik-post-closed-complete", {
          bubbles: true,
          composed: true,
        }),
      );
    }
  };
}

customElements.define("ik-post-dialog", IkPostDialog);

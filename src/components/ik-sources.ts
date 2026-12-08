import { html, nothing, type TemplateResult } from "lit";
import type { Feed } from "../data/types";
import {
  avatarUrlError,
  normalizeAvatarUrl,
  prepareRemoteAvatar,
  resizeAvatarFile,
} from "../lib/avatar-image";
import { probeCorsOverride, type CorsProbe } from "../lib/cors-probe";
import { parseOpml, type OpmlResult } from "../lib/feed/opml";
import { needsIconRefresh } from "../lib/feed/icon";
import {
  FEED_TITLE_MAX,
  feedDisplayTitle,
  normalizeFeedTitle,
} from "../lib/feed/title";
import { feedHost } from "../lib/feed/url";
import { relativeTime } from "../lib/format";
import { avatar } from "../ui/avatar";
import { IkElement } from "../ui/base";
import { closeIcon, penIcon, refreshIcon } from "../ui/icons";

export interface SourceSummary {
  id: string;
  title: string;
  color: string;
  unread: number;
  total: number;
}

interface ImportDetail extends OpmlResult {
  fileName: string;
}

export class IkSources extends IkElement {
  static properties = {
    feeds: { attribute: false },
    sources: { attribute: false },
    busyIds: { attribute: false },
    importStatus: { attribute: false },
    addError: { attribute: false },
    importing: { type: Boolean },
    feedUrl: { state: true },
    fileError: { state: true },
    pendingRemoveId: { state: true },
    pendingRemoveFailed: { state: true },
    avatarEditId: { state: true },
    avatarUrl: { state: true },
    avatarStatus: { state: true },
    avatarError: { state: true },
    avatarBusy: { state: true },
    titleEditId: { state: true },
    titleDraft: { state: true },
    titleError: { state: true },
    titleBusy: { state: true },
    corsProbe: { state: true },
  };

  feeds: Feed[] = [];
  sources: SourceSummary[] = [];
  busyIds: string[] = [];
  importStatus: string | null = null;
  addError: string | null = null;
  importing = false;
  feedUrl = "";
  fileError = "";
  pendingRemoveId: string | null = null;
  pendingRemoveFailed = false;
  avatarEditId: string | null = null;
  avatarUrl = "";
  avatarStatus = "";
  avatarError = "";
  avatarBusy = false;
  titleEditId: string | null = null;
  titleDraft = "";
  titleError = "";
  titleBusy = false;
  corsProbe: CorsProbe = "unknown";

  /** Invalidate in-flight work when an editor changes or closes. */
  private avatarOp = 0;
  private titleOp = 0;

  render(): TemplateResult {
    const failed = this.feeds.filter((feed) => feed.lastError);
    const busy = this.busyIds.length > 0 || this.importing;

    return html`
      <section class="ik-view ik-sources" aria-labelledby="ik-sources-title">
        <header class="ik-view__head">
          <div>
            <span class="ik-view__mark">[ NETWORK ]</span>
            <h2 id="ik-sources-title">Sources</h2>
            <p>
              Direct feeds, fetched by your browser. Feeds that block
              cross-origin reads need a per-site CORS unblocker.
            </p>
          </div>
          <button
            class="ik-view__action"
            type="button"
            ?disabled=${this.feeds.length === 0 || busy}
            @click=${this.refreshAll}
          >
            ${refreshIcon} Refresh all
          </button>
        </header>

        <div class="ik-source-tools">
          <form class="ik-source-add" @submit=${this.addFeed}>
            <label class="ik-source-add__label" for="ik-feed-url"
              >Feed URL</label
            >
            <div class="ik-source-add__row">
              <input
                id="ik-feed-url"
                class="ik-source-add__input"
                type="text"
                inputmode="url"
                autocomplete="off"
                spellcheck="false"
                placeholder="https://example.com/feed.xml"
                .value=${this.feedUrl}
                @input=${this.onFeedUrlInput}
              />
              <button
                class="ik-view__action ik-source-add__button"
                type="submit"
                ?disabled=${this.importing}
              >
                Add feed
              </button>
            </div>
          </form>

          <div class="ik-source-import">
            <span class="ik-source-add__label">OPML</span>
            <input
              id="ik-opml-input"
              class="ik-source-import__input"
              type="file"
              accept=".opml,.xml,text/xml,application/xml"
              ?disabled=${this.importing}
              @change=${this.importFile}
            />
            <button
              class="ik-view__action ik-source-import__button"
              type="button"
              ?disabled=${this.importing}
              @click=${this.openOpmlPicker}
            >
              ${this.importing ? "Importing…" : "Import OPML"}
            </button>
            <span class="ik-source-import__hint">
              Read locally. Never uploaded.
            </span>
          </div>
        </div>

        ${
          this.corsProbe === "blocked"
            ? html`
                <p class="ik-source-cors">
                  Sites like YouTube block browser reads. A per-site CORS
                  unblocker such as
                  <a
                    href="https://github.com/homielab/browser-extension-cors-unblocker"
                    target="_blank"
                    rel="noreferrer"
                    >CORS Unblocker by HomieLab</a
                  >
                  can make them work. Enable it for this Board site, not the
                  feed site; the Board is what makes the request, and other
                  sites keep their normal rules.
                </p>
              `
            : nothing
        }
        ${
          this.addError
            ? html`<p class="ik-source-message is-error">${this.addError}</p>`
            : nothing
        }
        ${
          this.fileError
            ? html`<p class="ik-source-message is-error">${this.fileError}</p>`
            : nothing
        }
        ${
          this.importStatus
            ? html`<p class="ik-source-message">${this.importStatus}</p>`
            : nothing
        }
        ${
          this.feeds.length > 0
            ? this.renderFeeds()
            : html`
                <div class="ik-view__empty ik-source-empty">
                  <span>[ NO SOURCES ]</span>
                  <h3>Wire up the board</h3>
                  <p>
                    Paste a feed URL above, or import a FreshRSS/OPML export.
                    Imported feeds are fetched once so you can see which ones
                    allow direct browser access.
                  </p>
                </div>
              `
        }
        ${
          failed.length > 0
            ? html`
                <footer class="ik-view__foot ik-source-bulk">
                  <button
                    class="ik-view__action"
                    type="button"
                    ?disabled=${busy}
                    @click=${this.retryFailed}
                  >
                    ${refreshIcon} Retry failed (${failed.length})
                  </button>
                  ${
                    this.pendingRemoveFailed
                      ? html`
                          <span
                            class="ik-source-bulk__confirm"
                            role="group"
                            aria-label="Remove failed feeds"
                          >
                            <button
                              class="ik-view__action ik-view__action--danger"
                              type="button"
                              data-confirm-remove-failed
                              @click=${this.confirmRemoveFailed}
                            >
                              Remove ${failed.length}
                            </button>
                            <button
                              class="ik-view__action"
                              type="button"
                              @click=${this.cancelRemoveFailed}
                            >
                              Cancel
                            </button>
                          </span>
                        `
                      : html`
                          <button
                            class="ik-view__action ik-view__action--danger"
                            type="button"
                            ?disabled=${busy}
                            data-ask-remove-failed
                            @click=${this.askRemoveFailed}
                          >
                            Remove failed (${failed.length})
                          </button>
                        `
                  }
                </footer>
              `
            : nothing
        }
      </section>
    `;
  }

  /** Called when Sources is opened; the panel is mounted the whole time. */
  probeCors(): void {
    if (this.corsProbe !== "unknown") return;
    void probeCorsOverride().then((value) => {
      this.corsProbe = value;
    });
  }

  focusAdd(select = false): void {
    const input = this.querySelector<HTMLInputElement>("#ik-feed-url");
    input?.focus();
    if (select) input?.select();
  }

  private announce(kind: "status" | "alert", message: string): void {
    this.dispatchEvent(
      new CustomEvent("ik-announce", {
        detail: { kind, message },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private setAvatarError(message: string, field: "file" | "url" = "url"): void {
    this.avatarError = message;
    this.avatarStatus = "";
    this.announce("alert", message);
    void this.updateComplete.then(() => {
      const selector =
        field === "file"
          ? 'input[id^="ik-avatar-file-"]'
          : 'input[id^="ik-avatar-url-"]';
      this.querySelector<HTMLInputElement>(selector)?.focus();
    });
  }

  clearFeedUrl(): void {
    this.feedUrl = "";
  }

  private renderFeeds(): TemplateResult {
    return html`
      <ul class="ik-source-list">
        ${this.feeds.map((feed) => this.renderFeed(feed))}
      </ul>
    `;
  }

  private renderFeed(feed: Feed): TemplateResult {
    const summary = this.sources.find((source) => source.id === feed.id);
    const busy = this.busyIds.includes(feed.id);
    const error = feed.lastError;
    const relative = feed.lastFetchedAt ? relativeTime(feed.lastFetchedAt) : "";
    const updated = error
      ? "fetch failed"
      : !feed.lastFetchedAt
        ? "not fetched yet"
        : relative === "now"
          ? "updated just now"
          : `updated ${relative} ago`;

    return html`
      <li class=${`ik-source-card${error ? " is-error" : ""}`}>
        <button
          class="ik-source-card__avatar"
          type="button"
          aria-label=${`Change avatar for ${feedDisplayTitle(feed)}`}
          aria-expanded=${this.avatarEditId === feed.id ? "true" : "false"}
          aria-controls=${
            this.avatarEditId === feed.id
              ? `ik-source-avatar-${feed.id}`
              : nothing
          }
          data-set-avatar=${feed.id}
          @click=${() => this.toggleAvatar(feed.id)}
        >
          ${avatar({
            name: feedDisplayTitle(feed),
            color: feed.color,
            src: feed.customIcon ?? feed.icon,
            className: "ik-avatar--source",
          })}
          <span class="ik-source-card__avatar-pencil" aria-hidden="true">
            ${penIcon}
          </span>
        </button>

        <div class="ik-source-card__main">
          <button
            class="ik-source-card__open"
            type="button"
            aria-label=${`Open the board filtered to ${feedDisplayTitle(feed)}`}
            @click=${() => this.openSource(feed.id)}
          ></button>
          <div class="ik-source-card__body">
            <div class="ik-source-card__title-row">
              <strong>${feedDisplayTitle(feed)}</strong>
              <button
                class="ik-source-card__name-edit"
                type="button"
                aria-label=${`Rename ${feedDisplayTitle(feed)}`}
                title="Rename source"
                aria-expanded=${this.titleEditId === feed.id ? "true" : "false"}
                aria-controls=${
                  this.titleEditId === feed.id
                    ? `ik-source-title-${feed.id}`
                    : nothing
                }
                data-rename-feed=${feed.id}
                ?disabled=${busy || this.titleBusy}
                @click=${() => this.toggleTitleEditor(feed)}
              >
                ${penIcon}
              </button>
            </div>
            <span class="ik-source-card__url"
              >${feedHost(feed.siteUrl ?? feed.url)}</span
            >
            <span class="ik-source-card__meta">
              <b>${summary?.total ?? 0}</b>
              ${(summary?.total ?? 0) === 1 ? "post" : "posts"}
              ${
                error
                  ? nothing
                  : summary && summary.unread > 0
                    ? html` · <b>${summary.unread}</b> unread`
                    : html` · caught up`
              }
              · ${updated}
            </span>
            ${
              error
                ? html`<span class="ik-source-card__error">
                      <b>${error.code}</b> ${error.message}
                    </span>
                    ${
                      error.code === "cors"
                        ? html`<span class="ik-source-card__cors">
                            Blocks browser reads. Enable a per-site CORS
                            unblocker for this Board site.
                          </span>`
                        : nothing
                    }`
                : nothing
            }
          </div>
        </div>

        <span class="ik-source-card__actions">
          ${
            this.pendingRemoveId === feed.id
              ? html`
                  <span
                    class="ik-source-card__confirm"
                    role="group"
                    aria-label=${`Remove ${feedDisplayTitle(feed)}?`}
                  >
                    <button
                      class="ik-source-card__action ik-source-card__action--label ik-source-card__action--danger"
                      type="button"
                      data-confirm-remove=${feed.id}
                      @click=${() => this.confirmRemove(feed.id)}
                    >
                      Remove
                    </button>
                    <button
                      class="ik-source-card__action ik-source-card__action--label"
                      type="button"
                      @click=${this.cancelRemove}
                    >
                      Cancel
                    </button>
                  </span>
                `
              : html`
                  <button
                    class=${`ik-source-card__action${busy ? " is-busy" : ""}`}
                    type="button"
                    aria-label=${`Refresh ${feedDisplayTitle(feed)}`}
                    title=${busy ? "Refreshing…" : "Refresh feed"}
                    ?disabled=${busy}
                    @click=${() => this.refreshFeed(feed.id)}
                  >
                    ${refreshIcon}
                  </button>
                  <button
                    class="ik-source-card__action ik-source-card__action--remove"
                    type="button"
                    aria-label=${`Remove ${feedDisplayTitle(feed)}`}
                    title="Remove feed"
                    data-ask-remove=${feed.id}
                    ?disabled=${busy}
                    @click=${() => this.askRemove(feed.id)}
                  >
                    ${closeIcon}
                  </button>
                `
          }
        </span>
        ${
          this.avatarEditId === feed.id
            ? this.renderAvatarEditor(feed)
            : nothing
        }
        ${this.titleEditId === feed.id ? this.renderTitleEditor(feed) : nothing}
      </li>
    `;
  }

  private renderAvatarEditor(feed: Feed): TemplateResult {
    const sourceIcon = feed.customIcon ?? feed.icon;
    const busy = this.busyIds.includes(feed.id);
    const fileId = `ik-avatar-file-${feed.id}`;
    const urlId = `ik-avatar-url-${feed.id}`;

    return html`
      <div
        class="ik-source-avatar"
        id=${`ik-source-avatar-${feed.id}`}
        role="group"
        aria-label=${`Avatar for ${feedDisplayTitle(feed)}`}
        aria-busy=${this.avatarBusy ? "true" : "false"}
        aria-describedby=${
          this.avatarError ? `ik-avatar-error-${feed.id}` : nothing
        }
      >
        <div class="ik-source-avatar__preview">
          ${avatar({
            name: feedDisplayTitle(feed),
            color: feed.color,
            src: sourceIcon,
            className: "ik-avatar--lg",
            loading: "eager",
          })}
          <span class="ik-source-avatar__label">
            <strong>Source avatar</strong>
            <small>
              ${
                feed.customIcon
                  ? "Custom"
                  : feed.icon
                    ? "From the feed"
                    : "Initials"
              }
            </small>
          </span>
        </div>

        <div class="ik-source-avatar__actions">
          <input
            id=${fileId}
            class="ik-sr-only"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            ?disabled=${this.avatarBusy}
            @change=${(event: Event) => this.onAvatarFile(event, feed)}
          />
          <label class="ik-source-avatar__button" for=${fileId}>
            Choose image
          </label>
          <button
            class="ik-source-avatar__button"
            type="button"
            ?disabled=${!needsIconRefresh(feed) || this.avatarBusy || busy}
            @click=${() => this.resetAvatar(feed)}
          >
            Reset to feed icon
          </button>
          <button
            class="ik-source-avatar__button"
            type="button"
            data-avatar-close=${feed.id}
            @click=${this.closeAvatarEditor}
          >
            Close
          </button>
        </div>

        <div class="ik-source-avatar__url">
          <label class="ik-sr-only" for=${urlId}>Image URL</label>
          <input
            id=${urlId}
            type="url"
            placeholder="https://…/avatar.png"
            .value=${this.avatarUrl}
            @input=${this.onAvatarUrlInput}
          />
          <button
            class="ik-source-avatar__button"
            type="button"
            ?disabled=${!this.avatarUrl.trim() || this.avatarBusy}
            @click=${() => this.applyAvatarUrl(feed)}
          >
            Use URL
          </button>
        </div>

        ${
          this.avatarError
            ? html`<p
                class="ik-source-avatar__error"
                id=${`ik-avatar-error-${feed.id}`}
              >
                ${this.avatarError}
              </p>`
            : nothing
        }
        ${
          this.avatarStatus
            ? html`<p class="ik-source-avatar__status">${this.avatarStatus}</p>`
            : nothing
        }

        <p class="ik-source-avatar__hint">
          Uploaded images stay on this device. An image URL loads from its site.
        </p>
      </div>
    `;
  }

  private renderTitleEditor(feed: Feed): TemplateResult {
    const inputId = `ik-title-input-${feed.id}`;
    return html`
      <form
        class="ik-source-title"
        id=${`ik-source-title-${feed.id}`}
        @submit=${(event: Event) => this.saveTitle(event, feed)}
        @keydown=${this.onTitleKeydown}
      >
        <label class="ik-source-title__label" for=${inputId}
          >Display name</label
        >
        <div class="ik-source-title__row">
          <input
            class="ik-source-title__input"
            id=${inputId}
            type="text"
            .value=${this.titleDraft}
            maxlength=${FEED_TITLE_MAX}
            placeholder=${feed.title}
            aria-invalid=${this.titleError ? "true" : nothing}
            aria-describedby=${`${inputId}-hint${this.titleError ? ` ${inputId}-error` : ""}`}
            ?disabled=${this.titleBusy}
            @input=${this.onTitleInput}
          />
          <button
            class="ik-source-title__button"
            type="submit"
            ?disabled=${this.titleBusy}
          >
            Save
          </button>
          <button
            class="ik-source-title__button"
            type="button"
            ?disabled=${this.titleBusy}
            @click=${this.closeTitleEditor}
          >
            Cancel
          </button>
          ${
            feed.customTitle
              ? html`
                  <button
                    class="ik-source-title__button"
                    type="button"
                    data-clear-title
                    ?disabled=${this.titleBusy}
                    @click=${() => this.submitTitle(feed, null)}
                  >
                    Use feed title
                  </button>
                `
              : nothing
          }
        </div>
        <p class="ik-source-title__hint" id=${`${inputId}-hint`}>
          Shown in Sources and on the board. Feed title:
          <strong>${feed.title}</strong>.
        </p>
        ${
          this.titleError
            ? html`<p
                class="ik-source-title__error"
                id=${`${inputId}-error`}
                role="alert"
              >
                ${this.titleError}
              </p>`
            : nothing
        }
      </form>
    `;
  }

  private toggleTitleEditor(feed: Feed): void {
    if (this.titleEditId === feed.id) {
      this.closeTitleEditor();
      return;
    }

    // A pending save for another source must not settle into this editor.
    this.titleOp += 1;
    this.avatarOp += 1;
    this.avatarEditId = null;
    this.avatarUrl = "";
    this.avatarStatus = "";
    this.avatarError = "";
    this.avatarBusy = false;
    this.titleEditId = feed.id;
    this.titleDraft = feed.customTitle ?? "";
    this.titleError = "";
    this.titleBusy = false;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLInputElement>(
        `#ik-title-input-${feed.id}`,
      )?.focus();
    });
  }

  private closeTitleEditor = (): void => {
    const id = this.titleEditId;
    this.titleOp += 1;
    this.titleEditId = null;
    this.titleDraft = "";
    this.titleError = "";
    this.titleBusy = false;
    if (!id) return;
    this.restoreTitleFocus(`[data-rename-feed="${id}"]`);
  };

  /** Only move focus when the reader has not deliberately moved elsewhere. */
  private restoreTitleFocus(selector: string): void {
    void this.updateComplete.then(() => {
      const active = document.activeElement as HTMLElement | null;
      const movedOutside =
        active && active !== document.body && !this.contains(active);
      if (movedOutside) return;
      this.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
    });
  }

  private onTitleInput = (event: Event): void => {
    this.titleDraft = (event.target as HTMLInputElement).value;
    this.titleError = "";
  };

  private onTitleKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    this.closeTitleEditor();
  };

  private saveTitle(event: Event, feed: Feed): void {
    event.preventDefault();
    this.submitTitle(feed, normalizeFeedTitle(this.titleDraft) || null);
  }

  private submitTitle(feed: Feed, title: string | null): void {
    if (this.titleBusy) return;
    const opId = ++this.titleOp;
    this.titleBusy = true;
    this.titleError = "";
    this.dispatchEvent(
      new CustomEvent<{
        id: string;
        title: string | null;
        settle: (result: { ok: boolean; error?: string }) => boolean;
      }>("ik-rename-feed", {
        detail: {
          id: feed.id,
          title,
          settle: (result) => this.settleTitle(opId, result),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private settleTitle(
    opId: number,
    result: { ok: boolean; error?: string },
  ): boolean {
    if (opId !== this.titleOp) return false;
    this.titleBusy = false;
    if (result.ok) {
      this.titleError = "";
      this.closeTitleEditor();
      return true;
    }

    this.titleError = result.error ?? "The source name could not be saved.";
    this.restoreTitleFocus(`#ik-title-input-${this.titleEditId}`);
    return true;
  }

  private toggleAvatar(id: string): void {
    if (this.avatarEditId === id) {
      this.closeAvatarEditor();
      return;
    }

    if (this.titleEditId) {
      this.titleOp += 1;
      this.titleEditId = null;
      this.titleDraft = "";
      this.titleError = "";
      this.titleBusy = false;
    }
    this.avatarOp += 1;
    this.avatarEditId = id;
    this.avatarUrl = "";
    this.avatarStatus = "";
    this.avatarError = "";
    this.avatarBusy = false;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLInputElement>(`#ik-avatar-file-${id}`)?.focus();
    });
  }

  private closeAvatarEditor = (): void => {
    const id = this.avatarEditId;
    this.avatarOp += 1;
    this.avatarEditId = null;
    this.avatarUrl = "";
    this.avatarStatus = "";
    this.avatarError = "";
    this.avatarBusy = false;

    if (!id) return;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(
        `[data-set-avatar="${id}"]`,
      )?.focus();
    });
  };

  private onAvatarUrlInput = (event: Event): void => {
    this.avatarUrl = (event.target as HTMLInputElement).value;
    // Editing the field invalidates an in-flight fetch so its result cannot
    // land against a URL the reader has already replaced.
    this.avatarOp += 1;
    this.avatarBusy = false;
    this.avatarError = "";
    this.avatarStatus = "";
  };

  private async onAvatarFile(event: Event, feed: Feed): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || this.avatarBusy) return;

    const opId = ++this.avatarOp;
    this.avatarBusy = true;
    this.avatarError = "";
    this.avatarStatus = "Working…";
    try {
      const dataUrl = await resizeAvatarFile(file, 128);
      if (opId !== this.avatarOp) return;
      this.applyAvatar(feed, dataUrl, "Custom avatar saved.", opId);
    } catch (error) {
      if (opId !== this.avatarOp) return;
      this.avatarBusy = false;
      this.setAvatarError(
        error instanceof Error ? error.message : "The image could not be read.",
        "file",
      );
    }
  }

  private async applyAvatarUrl(feed: Feed): Promise<void> {
    if (this.avatarBusy) return;
    const url = normalizeAvatarUrl(this.avatarUrl);
    if (!url) {
      this.setAvatarError(
        avatarUrlError(this.avatarUrl) ?? "Enter a valid image URL.",
      );
      return;
    }

    const opId = ++this.avatarOp;
    this.avatarBusy = true;
    this.avatarError = "";
    this.avatarStatus = "Working…";
    try {
      const prepared = await prepareRemoteAvatar(url, 128);
      if (opId !== this.avatarOp) return;
      if (!prepared) {
        this.avatarBusy = false;
        this.setAvatarError("That image could not be loaded.");
        return;
      }

      this.applyAvatar(
        feed,
        prepared.src,
        prepared.compressed
          ? "Custom avatar saved locally."
          : prepared.width >= 32 && prepared.height >= 32
            ? "Custom avatar saved."
            : "Custom avatar saved. The image is small and may look soft.",
        opId,
        () => {
          if (normalizeAvatarUrl(this.avatarUrl) === url) this.avatarUrl = "";
        },
      );
    } catch (error) {
      if (opId !== this.avatarOp) return;
      this.avatarBusy = false;
      this.setAvatarError(
        error instanceof Error ? error.message : "The image could not be read.",
      );
    }
  }

  private resetAvatar(feed: Feed): void {
    this.avatarOp += 1;
    this.avatarBusy = false;
    this.avatarError = "";
    this.dispatchEvent(
      new CustomEvent<string>("ik-reset-feed-icon", {
        detail: feed.id,
        bubbles: true,
        composed: true,
      }),
    );
    this.closeAvatarEditor();
  }

  private applyAvatar(
    feed: Feed,
    avatar: string | null,
    successMessage: string,
    opId: number,
    onSuccess?: () => void,
  ): void {
    this.dispatchEvent(
      new CustomEvent<{
        id: string;
        avatar: string | null;
        opId: number;
        settle: (result: { ok: boolean; error?: string }) => boolean;
      }>("ik-set-feed-avatar", {
        detail: {
          id: feed.id,
          avatar,
          opId,
          settle: (result) =>
            this.settleAvatar(opId, result, successMessage, onSuccess),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private restoreEditorFocus(): void {
    const active = document.activeElement as HTMLElement | null;
    const inside = Boolean(
      active && active !== document.body && this.contains(active),
    );
    if (inside && !(active as HTMLButtonElement).disabled) return;
    if (active && active !== document.body && !inside) return;
    this.querySelector<HTMLButtonElement>(
      `[data-avatar-close="${this.avatarEditId}"]`,
    )?.focus({ preventScroll: true });
  }

  private settleAvatar(
    opId: number,
    result: { ok: boolean; error?: string },
    successMessage: string,
    onSuccess?: () => void,
  ): boolean {
    if (opId !== this.avatarOp) return false;
    this.avatarBusy = false;
    if (result.ok) {
      this.avatarStatus = successMessage;
      this.avatarError = "";
      this.announce("status", successMessage);
      onSuccess?.();
      this.restoreEditorFocus();
    } else {
      const message = result.error ?? "The avatar could not be saved.";
      this.avatarStatus = "";
      this.avatarError = message;
      this.announce("alert", message);
      this.restoreEditorFocus();
    }
    return true;
  }

  private onFeedUrlInput = (event: Event): void => {
    this.feedUrl = (event.target as HTMLInputElement).value;
  };

  private openOpmlPicker = (): void => {
    this.querySelector<HTMLInputElement>("#ik-opml-input")?.click();
  };

  private addFeed = (event: Event): void => {
    event.preventDefault();
    const url = this.feedUrl.trim();
    if (!url) return;

    this.dispatchEvent(
      new CustomEvent<string>("ik-add-feed", {
        detail: url,
        bubbles: true,
        composed: true,
      }),
    );
  };

  private async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    this.fileError = "";

    try {
      const text = await file.text();
      const result = parseOpml(text);
      const detail: ImportDetail = { ...result, fileName: file.name };
      this.dispatchEvent(
        new CustomEvent<ImportDetail>("ik-import-opml", {
          detail,
          bubbles: true,
          composed: true,
        }),
      );
    } catch (error) {
      this.fileError =
        error instanceof Error
          ? error.message
          : "The OPML file could not be read.";
      this.dispatchEvent(
        new CustomEvent("ik-announce", {
          detail: { kind: "alert", message: this.fileError },
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private refreshAll = (): void => {
    this.dispatchEvent(
      new CustomEvent("ik-refresh", { bubbles: true, composed: true }),
    );
  };

  private refreshFeed = (id: string): void => {
    this.dispatchEvent(
      new CustomEvent<string>("ik-refresh-feed", {
        detail: id,
        bubbles: true,
        composed: true,
      }),
    );
  };

  private askRemove = (id: string): void => {
    this.pendingRemoveId = id;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(
        `[data-confirm-remove="${id}"]`,
      )?.focus();
    });
  };

  private cancelRemove = (): void => {
    const id = this.pendingRemoveId;
    this.pendingRemoveId = null;
    if (!id) return;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(
        `[data-ask-remove="${id}"]`,
      )?.focus();
    });
  };

  private confirmRemove = (id: string): void => {
    this.pendingRemoveId = null;
    this.dispatchEvent(
      new CustomEvent<string>("ik-remove-feed", {
        detail: id,
        bubbles: true,
        composed: true,
      }),
    );
    void this.updateComplete.then(() => this.focusAdd());
  };

  private askRemoveFailed = (): void => {
    this.pendingRemoveFailed = true;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(
        "[data-confirm-remove-failed]",
      )?.focus();
    });
  };

  private cancelRemoveFailed = (): void => {
    this.pendingRemoveFailed = false;
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(
        "[data-ask-remove-failed]",
      )?.focus();
    });
  };

  private confirmRemoveFailed = (): void => {
    this.pendingRemoveFailed = false;
    this.dispatchEvent(
      new CustomEvent("ik-remove-failed", { bubbles: true, composed: true }),
    );
    void this.updateComplete.then(() => this.focusAdd());
  };

  private retryFailed = (): void => {
    this.dispatchEvent(
      new CustomEvent("ik-retry-failed", { bubbles: true, composed: true }),
    );
  };

  private openSource = (id: string): void => {
    this.dispatchEvent(
      new CustomEvent<string>("ik-open-source", {
        detail: id,
        bubbles: true,
        composed: true,
      }),
    );
  };
}

customElements.define("ik-sources", IkSources);

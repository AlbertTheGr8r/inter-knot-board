import { html, nothing, type TemplateResult } from "lit";
import type { Article } from "../data/types";
import { relativeTime } from "../lib/format";
import { avatar } from "../ui/avatar";
import { IkElement } from "../ui/base";
import { badgeClockIcon, bookIcon, starIcon } from "../ui/icons";
import "./ik-poster";

export class IkCard extends IkElement {
  static properties = {
    article: { attribute: false },
    feedAvatar: { attribute: false },
    imageFailed: { state: true },
    journaled: { type: Boolean },
    starVisible: { state: true },
    tabIndex: { type: Number },
  };

  article: Article | null = null;
  feedAvatar?: string;
  imageFailed = false;
  journaled = false;
  starVisible = false;
  tabIndex = 0;

  protected updated(changed: Map<PropertyKey, unknown>): void {
    if (!changed.has("article")) return;

    const previous = changed.get("article") as Article | null | undefined;
    if (
      previous?.id !== this.article?.id ||
      previous?.image !== this.article?.image
    ) {
      this.imageFailed = false;
    }
  }

  render(): TemplateResult | typeof nothing {
    const article = this.article;
    if (!article) {
      return nothing;
    }

    const tagClass =
      article.tag === "Urgent" ? "ik-tag ik-tag--urgent" : "ik-tag";
    const badges = [
      article.starred ? "Starred" : "",
      this.journaled ? "Journal" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return html`
      <article
        class="ik-card"
        data-article-id=${article.id}
        data-read=${article.unread ? "false" : "true"}
      >
        <div
          class="ik-card__media"
          data-has-image=${article.image && !this.imageFailed ? "true" : "false"}
          style=${`--ik-aspect:${article.aspect}`}
        >
          ${
            article.image && !this.imageFailed
              ? html`
                  <img
                    class="ik-card__image"
                    src=${article.image}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerpolicy="no-referrer"
                    @error=${this.onImageError}
                  />
                `
              : html`<ik-poster .article=${article}></ik-poster>`
          }
          <span class="ik-card__time">
            ${badgeClockIcon}
            <span>${relativeTime(article.publishedAt)}</span>
          </span>
          <div class="ik-card__stack">
            <button
              class="ik-card__star"
              type="button"
              aria-pressed=${article.starred ? "true" : "false"}
              aria-label=${article.starred ? "Unsave (F)" : "Save (F)"}
              aria-keyshortcuts="F"
              title=${article.starred ? "Unsave (F)" : "Save (F)"}
              data-saved=${article.starred ? "true" : "false"}
              data-star-visible=${this.starVisible ? "true" : "false"}
              tabindex="-1"
              @click=${this.toggleSave}
            >
              ${starIcon}
            </button>
            ${
              this.journaled
                ? html`
                    <span
                      class="ik-card__journal"
                      role="img"
                      aria-label="Has journal entries"
                    >
                      ${bookIcon}<span>Journal</span>
                    </span>
                  `
                : nothing
            }
          </div>
        </div>

        <div class="ik-card__info">
          ${avatar({
            name: article.author,
            color: article.authorColor,
            src: article.authorAvatar ?? this.feedAvatar,
            className: "ik-avatar--card",
          })}
          <span class="ik-card__author">${article.author}</span>
          <i class="ik-card__rule" aria-hidden="true"></i>
        </div>

        <div class="ik-card__body">
          <p class="ik-card__title">
            <span class=${tagClass}>[${article.tag}]</span>
            ${article.title}
          </p>
          <p class="ik-card__excerpt">${article.excerpt}</p>
        </div>

        <button
          class="ik-card__open"
          type="button"
          tabindex=${this.tabIndex}
          aria-haspopup="dialog"
          aria-keyshortcuts="F"
          aria-label=${`Open post: ${article.title}. Posted ${relativeTime(
            article.publishedAt,
          )}.${badges ? ` ${badges}.` : ""}`}
          @click=${this.open}
        ></button>
      </article>
    `;
  }

  private toggleSave = (event: Event): void => {
    event.stopPropagation();
    if (!this.article) return;
    this.dispatchEvent(
      new CustomEvent("ik-toggle-save", {
        detail: { id: this.article.id, starred: !this.article.starred },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private open = (): void => {
    if (!this.article) return;
    this.dispatchEvent(
      new CustomEvent<Article>("ik-open-post", {
        detail: this.article,
        bubbles: true,
        composed: true,
      }),
    );
  };

  private onImageError = (): void => {
    this.imageFailed = true;
  };
}

customElements.define("ik-card", IkCard);

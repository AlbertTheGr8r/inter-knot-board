import { html, type TemplateResult } from "lit";
import {
  createMindfulState,
  isMindfulEmpty,
  mindfulCapLabel,
  mindfulCapUnit,
  mindfulMinutesLeft,
  mindfulRatio,
  mindfulRemainingLabel,
  type MindfulState,
} from "../lib/mindful";
import { IkElement } from "../ui/base";
import { avatar } from "../ui/avatar";
import { refreshIcon } from "../ui/icons";
import { defaultProfile, profileInitials, type Profile } from "../lib/profile";

export class IkTopbar extends IkElement {
  static properties = {
    unread: { type: Number },
    mindful: { attribute: false },
    profile: { attribute: false },
    busy: { type: Boolean },
  };

  unread = 0;
  mindful: MindfulState = createMindfulState();
  profile: Profile = defaultProfile();
  busy = false;

  render(): TemplateResult {
    const ratio = mindfulRatio(this.mindful);
    const minutesLeft = mindfulMinutesLeft(this.mindful);
    const empty = isMindfulEmpty(this.mindful);
    const low = this.mindful.mode === "mindful" && minutesLeft <= 5;
    const unlimited = this.mindful.mode === "unlimited";

    return html`
      <header class="ik-topbar">
        <div class="ik-topbar__left">
          <button
            class=${`ik-refresh${this.busy ? " is-busy" : ""}`}
            type="button"
            aria-label="Refresh feeds"
            title=${this.busy ? "Refreshing feeds" : "Refresh feeds"}
            aria-busy=${this.busy ? "true" : "false"}
            ?disabled=${this.busy}
            @click=${this.refresh}
          >
            ${refreshIcon}
          </button>

          <button
            class=${`ik-profile${low ? " is-low" : ""}${empty ? " is-empty" : ""}`}
            type="button"
            aria-label=${`Open Proxy menu. ${mindfulRemainingLabel(this.mindful)}.`}
            title=${mindfulRemainingLabel(this.mindful)}
            @click=${this.openProxy}
          >
            ${avatar({
              name: this.profile.name,
              src: this.profile.avatar,
              className: "ik-avatar--profile",
              fallback: profileInitials(this.profile.name),
              loading: "eager",
            })}
            <span class="ik-profile__meta">
              <span class="ik-profile__name">${this.profile.name}</span>
              <span
                class="ik-profile__bar"
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow=${Math.round(ratio * 100)}
                aria-label="Mindful reading time"
              >
                <span
                  class="ik-profile__fill"
                  style=${`width:${ratio * 100}%`}
                ></span>
                <span class="ik-profile__bar-label" aria-hidden="true">
                  ${
                    unlimited
                      ? "∞"
                      : `${minutesLeft}/${this.mindful.capMinutes}`
                  }
                </span>
              </span>
            </span>
            <span class="ik-profile__cap">
              <strong>${mindfulCapLabel(this.mindful)}</strong>
              <small>${mindfulCapUnit(this.mindful)}</small>
            </span>
          </button>
        </div>

        <ui-tabs-list aria-label="Inter-Knot sections" class="ik-tabs">
          <ui-tabs-tab value="board">
            <button
              type="button"
              aria-label=${
                this.unread > 0 ? `Board, ${this.unread} unread` : "Board"
              }
            >
              <span>Board</span>
            </button>
          </ui-tabs-tab>
          <ui-tabs-tab value="saved">
            <button type="button">Saved</button>
          </ui-tabs-tab>
          <ui-tabs-tab value="sources">
            <button type="button">Sources</button>
          </ui-tabs-tab>
          <ui-tabs-tab value="history">
            <button type="button">History</button>
          </ui-tabs-tab>
        </ui-tabs-list>

        <div class="ik-topbar__right"></div>
      </header>
    `;
  }

  private refresh = (): void => {
    if (this.busy) return;
    this.dispatchEvent(
      new CustomEvent("ik-refresh", { bubbles: true, composed: true }),
    );
  };

  private openProxy = (): void => {
    this.dispatchEvent(
      new CustomEvent("ik-open-proxy", { bubbles: true, composed: true }),
    );
  };
}

customElements.define("ik-topbar", IkTopbar);

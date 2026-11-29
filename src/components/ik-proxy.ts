import { html, nothing, type TemplateResult } from "lit";
import { resizeAvatarFile } from "../lib/avatar-image";
import { BUILD_LABEL, REPO_URL } from "../lib/build-info";
import {
  MINDFUL_CAP_MINUTES,
  createMindfulState,
  isMindfulEmpty,
  mindfulMinutesLeft,
  mindfulRatio,
  mindfulRemainingLabel,
  type MindfulMode,
  type MindfulState,
} from "../lib/mindful";
import {
  DEFAULT_PROFILE_NAME,
  PROFILE_NAME_MAX,
  defaultProfile,
  normalizeProfile,
  profileInitials,
  saveProfile,
  type Profile,
} from "../lib/profile";
import { avatar } from "../ui/avatar";
import { IkElement } from "../ui/base";
import { closeIcon } from "../ui/icons";

interface DialogElement extends HTMLElement {
  api?: { open: (options?: unknown) => Promise<unknown> };
}

export class IkProxy extends IkElement {
  static properties = {
    mindful: { attribute: false },
    profile: { attribute: false },
    compact: { type: Boolean },
    readOnScroll: { type: Boolean },
    draftName: { state: true },
    draftAvatar: { state: true },
    profileStatus: { state: true },
    profileError: { state: true },
    profileBusy: { state: true },
  };

  mindful: MindfulState = createMindfulState();
  profile: Profile = defaultProfile();
  compact = false;
  readOnScroll = false;
  draftName = DEFAULT_PROFILE_NAME;
  draftAvatar?: string;
  profileStatus = "";
  profileError = "";
  profileBusy = false;

  private dialogEl: DialogElement | null = null;

  protected async firstUpdated(): Promise<void> {
    await customElements.whenDefined("ui-dialog");
    this.dialogEl = this.querySelector<DialogElement>("ui-dialog");
    this.dialogEl?.addEventListener("openchange", this.onDialogChange);
  }

  disconnectedCallback(): void {
    this.dialogEl?.removeEventListener("openchange", this.onDialogChange);
    super.disconnectedCallback();
  }

  async open(): Promise<void> {
    this.resetDraft();
    await this.updateComplete;

    if (!this.dialogEl) {
      await customElements.whenDefined("ui-dialog");
      this.dialogEl = this.querySelector<DialogElement>("ui-dialog");
    }

    void this.dialogEl?.api?.open();
  }

  private resetDraft(): void {
    this.draftName = this.profile.name;
    this.draftAvatar = this.profile.avatar;
    this.profileStatus = "";
    this.profileError = "";
    this.profileBusy = false;
  }

  render(): TemplateResult {
    const ratio = mindfulRatio(this.mindful);
    const empty = isMindfulEmpty(this.mindful);
    const unlimited = this.mindful.mode === "unlimited";
    const nextProfile = normalizeProfile({
      name: this.draftName,
      avatar: this.draftAvatar,
    });
    const dirty =
      nextProfile.name !== this.profile.name ||
      nextProfile.avatar !== this.profile.avatar;

    return html`
      <ui-dialog>
        <ui-dialog-backdrop hidden></ui-dialog-backdrop>
        <ui-dialog-content
          class="ik-proxy-dialog"
          hidden
          initial-focus="content"
        >
          <div class="ik-proxy">
            <header class="ik-proxy__head">
              ${avatar({
                name: this.profile.name,
                src: this.profile.avatar,
                className: "ik-avatar--profile",
                fallback: profileInitials(this.profile.name),
                loading: "eager",
              })}
              <div class="ik-proxy__identity">
                <ui-dialog-title as-child>
                  <h2>${this.profile.name}</h2>
                </ui-dialog-title>
                <p>Local profile · mindful reading</p>
              </div>
              <ui-dialog-close>
                <button
                  class="ik-proxy__close"
                  type="button"
                  aria-label="Close Proxy menu"
                >
                  ${closeIcon}
                </button>
              </ui-dialog-close>
            </header>

            <div class="ik-proxy__body">
              <section class="ik-proxy__section">
                <div class="ik-proxy__section-head">
                  <h3>Profile</h3>
                  <span class="ik-proxy__status">Local only</span>
                </div>

                <div class="ik-profile-edit">
                  <div class="ik-profile-edit__preview">
                    ${avatar({
                      name: this.draftName,
                      src: this.draftAvatar,
                      className: "ik-avatar--profile",
                      fallback: profileInitials(this.draftName),
                      loading: "eager",
                    })}
                    <div class="ik-profile-edit__photo">
                      <input
                        id="ik-profile-photo"
                        class="ik-sr-only"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                        @change=${this.onPhotoFile}
                      />
                      <label
                        class="ik-proxy__text-button"
                        for="ik-profile-photo"
                      >
                        Choose photo
                      </label>
                      <button
                        class="ik-proxy__text-button"
                        type="button"
                        ?disabled=${!this.draftAvatar || this.profileBusy}
                        @click=${this.removePhoto}
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <label class="ik-profile-edit__field">
                    <span>Display name</span>
                    <input
                      type="text"
                      maxlength=${PROFILE_NAME_MAX}
                      .value=${this.draftName}
                      @input=${this.onNameInput}
                    />
                  </label>

                  <div class="ik-profile-edit__footer">
                    <button
                      class="ik-profile-edit__save"
                      type="button"
                      ?disabled=${!dirty || this.profileBusy}
                      @click=${this.saveDraft}
                    >
                      Save profile
                    </button>
                    <span class="ik-profile-edit__status" role="status">
                      ${this.profileStatus}
                    </span>
                  </div>

                  ${
                    this.profileError
                      ? html`<p class="ik-profile-edit__error" role="alert">
                          ${this.profileError}
                        </p>`
                      : nothing
                  }

                  <p class="ik-proxy__fine">
                    Stored only in this browser. The photo is resized here and
                    never uploaded.
                  </p>
                </div>
              </section>

              <section class="ik-proxy__section">
                <div class="ik-proxy__section-head">
                  <h3>Mindful reading</h3>
                  <span class=${`ik-proxy__status${empty ? " is-empty" : ""}`}>
                    ${
                      unlimited
                        ? "Unlimited"
                        : empty
                          ? "Recharge needed"
                          : `${mindfulMinutesLeft(this.mindful)}m left`
                    }
                  </span>
                </div>

                <div class="ik-proxy__meter" aria-hidden="true">
                  <span style=${`width:${ratio * 100}%`}></span>
                </div>

                <p class="ik-proxy__hint">
                  ${mindfulRemainingLabel(this.mindful)}. The timer only runs
                  while you browse the board. Leave for a few minutes and it
                  recharges.
                </p>

                <div
                  class="ik-proxy__caps"
                  role="group"
                  aria-label="Reading cap"
                >
                  ${MINDFUL_CAP_MINUTES.map(
                    (cap) => html`
                      <button
                        type="button"
                        aria-pressed=${
                          !unlimited && this.mindful.capMinutes === cap
                            ? "true"
                            : "false"
                        }
                        @click=${() => this.setCap(cap)}
                      >
                        ${cap}m
                      </button>
                    `,
                  )}
                  <button
                    type="button"
                    aria-pressed=${unlimited ? "true" : "false"}
                    @click=${() => this.setMode("unlimited")}
                  >
                    ∞
                  </button>
                </div>

                <div class="ik-proxy__row">
                  <span>Reset this session</span>
                  <button
                    class="ik-proxy__text-button"
                    type="button"
                    @click=${this.reset}
                  >
                    Refill
                  </button>
                </div>

                <p class="ik-proxy__fine">
                  Changing the cap starts a fresh session. Unlimited is the
                  weekend switch; it is never the default.
                </p>
              </section>

              <section class="ik-proxy__section">
                <div class="ik-proxy__section-head">
                  <h3>Appearance</h3>
                </div>
                <label class="ik-proxy__toggle">
                  <input
                    type="checkbox"
                    .checked=${this.compact}
                    @change=${this.toggleCompact}
                  />
                  <span>
                    <strong>Compact cards</strong>
                    <small>Hide excerpts and tighten the wall.</small>
                  </span>
                </label>
                <label class="ik-proxy__toggle">
                  <input
                    type="checkbox"
                    .checked=${this.readOnScroll}
                    @change=${this.toggleReadOnScroll}
                  />
                  <span>
                    <strong>Mark cards read on scroll</strong>
                    <small>
                      Requires the whole card for 1.5s. Unread stays a queue.
                    </small>
                  </span>
                </label>
              </section>

              <section class="ik-proxy__section">
                <div class="ik-proxy__section-head">
                  <h3>This build</h3>
                </div>
                <p class="ik-proxy__fine">
                  The board reads direct feeds. Your feed list, cached posts,
                  reading state, timer, and cap stay in this browser. No
                  account, telemetry, or hosted proxy. Feeds that block CORS
                  need the local proxy, which is the next milestone.
                </p>
                <div class="ik-proxy__build">
                  <span class="ik-proxy__build-version">${BUILD_LABEL}</span>
                  <a
                    class="ik-proxy__build-link"
                    href=${REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    GitHub
                  </a>
                </div>
              </section>
            </div>
          </div>
        </ui-dialog-content>
      </ui-dialog>
    `;
  }

  private onNameInput = (event: Event): void => {
    this.draftName = (event.target as HTMLInputElement).value;
    this.profileStatus = "";
    this.profileError = "";
  };

  private onPhotoFile = async (event: Event): Promise<void> => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    this.profileBusy = true;
    this.profileError = "";
    this.profileStatus = "";
    try {
      this.draftAvatar = await resizeAvatarFile(file, 256);
      this.profileStatus = "Photo ready. Save to apply.";
    } catch (error) {
      this.profileError =
        error instanceof Error ? error.message : "The photo could not be read.";
    } finally {
      this.profileBusy = false;
    }
  };

  private removePhoto = (): void => {
    this.draftAvatar = undefined;
    this.profileError = "";
    this.profileStatus = "Photo removed. Save to apply.";
  };

  private saveDraft = (): void => {
    if (this.profileBusy) return;

    const next = normalizeProfile({
      name: this.draftName,
      avatar: this.draftAvatar,
    });
    try {
      saveProfile(next);
      this.draftName = next.name;
      this.draftAvatar = next.avatar;
      this.profileError = "";
      this.profileStatus = "Profile saved.";
      this.dispatchEvent(
        new CustomEvent<Profile>("ik-profile-updated", {
          detail: next,
          bubbles: true,
          composed: true,
        }),
      );
    } catch (error) {
      this.profileStatus = "";
      this.profileError =
        error instanceof Error
          ? error.message
          : "The profile could not be saved in this browser.";
    }
  };

  private setCap(cap: number): void {
    this.dispatchEvent(
      new CustomEvent<number>("ik-mindful-cap", {
        detail: cap,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private setMode(mode: MindfulMode): void {
    this.dispatchEvent(
      new CustomEvent<MindfulMode>("ik-mindful-mode", {
        detail: mode,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private reset = (): void => {
    this.dispatchEvent(
      new CustomEvent("ik-mindful-reset", {
        bubbles: true,
        composed: true,
      }),
    );
  };

  private toggleCompact = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    this.dispatchEvent(
      new CustomEvent<boolean>("ik-density", {
        detail: input.checked,
        bubbles: true,
        composed: true,
      }),
    );
  };

  private toggleReadOnScroll = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    this.dispatchEvent(
      new CustomEvent<boolean>("ik-read-on-scroll", {
        detail: input.checked,
        bubbles: true,
        composed: true,
      }),
    );
  };

  private onDialogChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ value: boolean }>).detail;
    if (detail?.value === false) {
      this.dispatchEvent(
        new CustomEvent("ik-proxy-closed", {
          bubbles: true,
          composed: true,
        }),
      );
    }
  };
}

customElements.define("ik-proxy", IkProxy);

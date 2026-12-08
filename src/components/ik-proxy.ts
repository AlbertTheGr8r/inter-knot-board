import { html, nothing, type TemplateResult } from "lit";
import type { UiDialogElement } from "@ui-sdk/web/dialog";
import {
  avatarUrlError,
  normalizeAvatarUrl,
  prepareRemoteAvatar,
  resizeAvatarFile,
} from "../lib/avatar-image";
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
  normalizeProfileName,
  profileInitials,
  saveProfile,
  type Profile,
} from "../lib/profile";
import { avatar } from "../ui/avatar";
import { IkElement } from "../ui/base";
import { closeIcon, penIcon } from "../ui/icons";

export class IkProxy extends IkElement {
  static properties = {
    mindful: { attribute: false },
    profile: { attribute: false },
    compact: { type: Boolean },
    readOnScroll: { type: Boolean },
    nameEditing: { state: true },
    draftName: { state: true },
    nameError: { state: true },
    nameGuard: { state: true },
    photoOpen: { state: true },
    photoUrl: { state: true },
    photoStatus: { state: true },
    photoError: { state: true },
    photoBusy: { state: true },
  };

  mindful: MindfulState = createMindfulState();
  profile: Profile = defaultProfile();
  compact = false;
  readOnScroll = false;
  nameEditing = false;
  draftName = DEFAULT_PROFILE_NAME;
  nameError = "";
  nameGuard = "";
  photoOpen = false;
  photoUrl = "";
  photoStatus = "";
  photoError = "";
  photoBusy = false;

  /** Invalidates in-flight photo work when the editor changes or closes. */
  private photoOp = 0;

  private dialogEl: UiDialogElement | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    void this.attachDialog();
  }

  protected async firstUpdated(): Promise<void> {
    await this.attachDialog();
  }

  protected updated(): void {
    this.syncDismissible();
  }

  disconnectedCallback(): void {
    this.dialogEl?.removeEventListener("openchange", this.onDialogChange);
    this.dialogEl?.removeEventListener("dismissattempt", this.onDismissAttempt);
    super.disconnectedCallback();
  }

  private async attachDialog(): Promise<void> {
    await customElements.whenDefined("ui-dialog");
    if (!this.isConnected) return;
    this.dialogEl = this.querySelector<UiDialogElement>("ui-dialog");
    this.dialogEl?.addEventListener("openchange", this.onDialogChange);
    this.dialogEl?.addEventListener("dismissattempt", this.onDismissAttempt);
    this.syncDismissible();
  }

  private hasDraftName(): boolean {
    return (
      this.nameEditing &&
      normalizeProfileName(this.draftName) !== this.profile.name
    );
  }

  private hasDraft(): boolean {
    const nameDirty = this.hasDraftName();
    const photoDirty =
      this.photoOpen && (this.photoBusy || this.photoUrl.trim() !== "");
    return nameDirty || photoDirty;
  }

  private syncDismissible(): void {
    const value = this.hasDraft() ? "false" : "true";
    if (this.dialogEl?.getAttribute("dismissible") !== value) {
      this.dialogEl?.setAttribute("dismissible", value);
    }
  }

  async open(): Promise<void> {
    this.resetEditors();
    await this.updateComplete;

    if (!this.dialogEl) {
      await customElements.whenDefined("ui-dialog");
      this.dialogEl = this.querySelector<UiDialogElement>("ui-dialog");
    }

    void this.dialogEl?.api?.open();
  }

  private resetEditors(): void {
    this.photoOp += 1;
    this.nameEditing = false;
    this.draftName = this.profile.name;
    this.nameError = "";
    this.nameGuard = "";
    this.photoOpen = false;
    this.photoUrl = "";
    this.photoStatus = "";
    this.photoError = "";
    this.photoBusy = false;
  }

  render(): TemplateResult {
    const ratio = mindfulRatio(this.mindful);
    const empty = isMindfulEmpty(this.mindful);
    const unlimited = this.mindful.mode === "unlimited";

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
              <button
                class="ik-proxy__avatar-edit"
                type="button"
                aria-label="Change profile photo"
                aria-expanded=${this.photoOpen ? "true" : "false"}
                aria-controls=${
                  this.photoOpen ? "ik-profile-photo-editor" : nothing
                }
                @click=${this.togglePhotoEditor}
              >
                ${avatar({
                  name: this.profile.name,
                  src: this.profile.avatar,
                  className: "ik-avatar--profile",
                  fallback: profileInitials(this.profile.name),
                  loading: "eager",
                })}
                <span class="ik-proxy__avatar-pencil" aria-hidden="true">
                  ${penIcon}
                </span>
              </button>
              <div class="ik-proxy__identity">
                <ui-dialog-title as-child>
                  <h2 class="ik-proxy__title">Proxy</h2>
                </ui-dialog-title>
                ${
                  this.nameEditing
                    ? html`
                        <div
                          class="ik-proxy__name-editor"
                          id="ik-profile-name-editor"
                        >
                          <label class="ik-sr-only" for="ik-profile-name"
                            >Display name</label
                          >
                          <input
                            id="ik-profile-name"
                            class="ik-proxy__name-input"
                            type="text"
                            maxlength=${PROFILE_NAME_MAX}
                            aria-invalid=${this.nameError ? "true" : nothing}
                            aria-describedby=${
                              this.nameError ? "ik-profile-name-error" : nothing
                            }
                            .value=${this.draftName}
                            @input=${this.onNameInput}
                            @keydown=${this.onNameKeydown}
                          />
                          <button
                            class="ik-proxy__name-action"
                            type="button"
                            @click=${this.saveName}
                          >
                            Save
                          </button>
                          <button
                            class="ik-proxy__name-action"
                            type="button"
                            @click=${this.cancelName}
                          >
                            Cancel
                          </button>
                        </div>
                      `
                    : html`
                        <div
                          class="ik-proxy__name-line"
                          @click=${this.startNameEdit}
                        >
                          <span class="ik-proxy__name-text"
                            >${this.profile.name}</span
                          >
                          <button
                            class="ik-proxy__name-edit"
                            type="button"
                            aria-label="Edit display name"
                            @click=${this.startNameEdit}
                          >
                            ${penIcon}
                          </button>
                        </div>
                      `
                }
                <ui-dialog-description as-child>
                  <p>Local profile · mindful reading</p>
                </ui-dialog-description>
                ${
                  this.nameError
                    ? html`<p
                        id="ik-profile-name-error"
                        class="ik-proxy__name-error"
                        role="alert"
                      >
                        ${this.nameError}
                      </p>`
                    : nothing
                }
                ${
                  this.nameGuard
                    ? html`<p class="ik-proxy__name-guard" role="status">
                        ${this.nameGuard}
                      </p>`
                    : nothing
                }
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

            ${
              this.photoOpen
                ? html`
                    <div
                      class="ik-proxy__photo"
                      id="ik-profile-photo-editor"
                      role="group"
                      aria-label="Profile photo"
                      aria-busy=${this.photoBusy ? "true" : "false"}
                      aria-describedby=${
                        this.photoError ? "ik-profile-photo-error" : nothing
                      }
                    >
                      <div class="ik-proxy__photo-row">
                        <input
                          id="ik-profile-photo"
                          class="ik-sr-only"
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                          ?disabled=${this.photoBusy}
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
                          ?disabled=${!this.profile.avatar || this.photoBusy}
                          @click=${this.removePhoto}
                        >
                          Remove photo
                        </button>
                        <button
                          class="ik-proxy__text-button"
                          type="button"
                          data-photo-close
                          @click=${this.closePhotoEditor}
                        >
                          Close
                        </button>
                      </div>

                      <div class="ik-proxy__photo-url">
                        <label class="ik-sr-only" for="ik-profile-photo-url">
                          Photo URL
                        </label>
                        <input
                          id="ik-profile-photo-url"
                          type="url"
                          placeholder="https://…/avatar.png"
                          .value=${this.photoUrl}
                          @input=${this.onPhotoUrlInput}
                        />
                        <button
                          class="ik-proxy__text-button"
                          type="button"
                          ?disabled=${!this.photoUrl.trim() || this.photoBusy}
                          @click=${this.applyPhotoUrl}
                        >
                          Use URL
                        </button>
                      </div>

                      ${
                        this.photoError
                          ? html`<p
                              class="ik-proxy__photo-error"
                              id="ik-profile-photo-error"
                              role="alert"
                            >
                              ${this.photoError}
                            </p>`
                          : nothing
                      }
                      ${
                        this.photoStatus
                          ? html`<p
                              class="ik-proxy__photo-status"
                              role="status"
                            >
                              ${this.photoStatus}
                            </p>`
                          : nothing
                      }

                      <p class="ik-proxy__fine">
                        Uploaded images are resized here and stay on this
                        device. An image URL loads from its site.
                      </p>
                    </div>
                  `
                : nothing
            }

            <div class="ik-proxy__body">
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
                  need a per-site CORS unblocker.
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

  private onDismissAttempt = (): void => {
    if (this.nameEditing) {
      this.nameGuard = "Save or cancel the name before closing.";
      void this.updateComplete.then(() =>
        this.querySelector<HTMLInputElement>(".ik-proxy__name-input")?.focus(),
      );
      return;
    }
    if (this.photoOpen) {
      if (this.photoBusy) {
        this.photoError =
          this.photoUrl.trim() === ""
            ? "The photo is still saving. Use Close to discard it."
            : "The photo is still saving. Wait for it to finish, or use Close to discard it.";
        void this.updateComplete.then(() =>
          this.querySelector<HTMLButtonElement>(".ik-proxy__close")?.focus(),
        );
        return;
      }

      this.photoError = "Save or clear the photo URL before closing.";
      void this.updateComplete.then(() =>
        this.querySelector<HTMLInputElement>("#ik-profile-photo-url")?.focus(),
      );
    }
  };

  private focusNameTrigger(): void {
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(".ik-proxy__name-edit")?.focus();
    });
  }

  private startNameEdit = (): void => {
    if (this.nameEditing) return;

    if (this.photoOpen) {
      this.photoOp += 1;
      this.photoBusy = false;
      this.photoOpen = false;
      this.photoUrl = "";
      this.photoStatus = "";
      this.photoError = "";
    }
    this.draftName = this.profile.name;
    this.nameError = "";
    this.nameGuard = "";
    this.nameEditing = true;
    void this.updateComplete.then(() => {
      const input = this.querySelector<HTMLInputElement>(
        ".ik-proxy__name-input",
      );
      input?.focus();
      input?.select();
    });
  };

  private onNameInput = (event: Event): void => {
    this.draftName = (event.target as HTMLInputElement).value;
    this.nameError = "";
    this.nameGuard = "";
  };

  private onNameKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      this.saveName();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (this.hasDraftName()) {
        this.nameGuard = "Save or cancel the name before closing.";
      } else {
        this.cancelName();
      }
    }
  };

  private saveName = (): void => {
    this.nameGuard = "";
    const next = normalizeProfile({ ...this.profile, name: this.draftName });
    try {
      saveProfile(next);
      this.nameEditing = false;
      this.draftName = next.name;
      this.nameError = "";
      this.nameGuard = "";
      this.emitProfile(next);
      this.focusNameTrigger();
    } catch (error) {
      this.nameError =
        error instanceof Error
          ? error.message
          : "The profile could not be saved in this browser.";
      void this.updateComplete.then(() =>
        this.querySelector<HTMLInputElement>(".ik-proxy__name-input")?.focus(),
      );
    }
  };

  private cancelName = (): void => {
    this.nameEditing = false;
    this.draftName = this.profile.name;
    this.nameError = "";
    this.nameGuard = "";
    this.focusNameTrigger();
  };

  private togglePhotoEditor = (): void => {
    if (this.photoOpen) {
      this.closePhotoEditor();
      return;
    }

    this.photoOp += 1;
    this.photoOpen = true;
    this.nameEditing = false;
    this.nameError = "";
    this.nameGuard = "";
    this.photoBusy = false;
    this.photoUrl = "";
    this.photoStatus = "";
    this.photoError = "";
    void this.updateComplete.then(() => {
      this.querySelector<HTMLInputElement>("#ik-profile-photo")?.focus();
    });
  };

  private closePhotoEditor = (): void => {
    this.photoOp += 1;
    this.photoBusy = false;
    this.photoOpen = false;
    this.photoUrl = "";
    this.photoStatus = "";
    this.photoError = "";
    void this.updateComplete.then(() => {
      this.querySelector<HTMLButtonElement>(".ik-proxy__avatar-edit")?.focus();
    });
  };

  private onPhotoUrlInput = (event: Event): void => {
    this.photoUrl = (event.target as HTMLInputElement).value;
    // A changed URL invalidates the in-flight fetch; its result must not be
    // reported as saved for a field the reader has since edited.
    this.photoOp += 1;
    this.photoBusy = false;
    this.photoError = "";
    this.photoStatus = "";
  };

  private onPhotoFile = async (event: Event): Promise<void> => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || this.photoBusy) return;

    const opId = ++this.photoOp;
    this.photoBusy = true;
    this.photoError = "";
    this.photoStatus = "Working…";
    try {
      const dataUrl = await resizeAvatarFile(file, 256);
      if (opId !== this.photoOp) return;
      this.applyPhoto(dataUrl, "Photo saved.");
    } catch (error) {
      if (opId !== this.photoOp) return;
      this.photoError =
        error instanceof Error ? error.message : "The photo could not be read.";
      this.focusPhotoField("#ik-profile-photo");
    } finally {
      if (opId === this.photoOp) this.photoBusy = false;
    }
  };

  private applyPhotoUrl = async (): Promise<void> => {
    if (this.photoBusy) return;
    const url = normalizeAvatarUrl(this.photoUrl);
    if (!url) {
      this.photoError =
        avatarUrlError(this.photoUrl) ?? "Enter a valid image URL.";
      this.focusPhotoField("#ik-profile-photo-url");
      return;
    }

    const opId = ++this.photoOp;
    this.photoBusy = true;
    this.photoError = "";
    this.photoStatus = "Working…";
    try {
      const prepared = await prepareRemoteAvatar(url, 256);
      if (opId !== this.photoOp) return;
      if (!prepared) {
        this.photoError = "That image could not be loaded.";
        this.focusPhotoField("#ik-profile-photo-url");
        return;
      }

      const ok = this.applyPhoto(
        prepared.src,
        prepared.compressed
          ? "Photo saved locally."
          : prepared.width >= 32 && prepared.height >= 32
            ? "Photo saved."
            : "Photo saved. The image is small and may look soft.",
      );
      if (ok && normalizeAvatarUrl(this.photoUrl) === url) this.photoUrl = "";
    } catch (error) {
      if (opId !== this.photoOp) return;
      this.photoError =
        error instanceof Error
          ? error.message
          : "The photo could not be saved.";
    } finally {
      if (opId === this.photoOp) this.photoBusy = false;
    }
  };

  private removePhoto = (): void => {
    if (this.photoBusy) return;
    // Move focus before this button disables itself, so removal cannot drop the
    // keyboard user to the body.
    this.querySelector<HTMLButtonElement>("[data-photo-close]")?.focus({
      preventScroll: true,
    });
    this.applyPhoto(undefined, "Photo removed.");
  };

  private applyPhoto(avatar: string | undefined, status: string): boolean {
    const next = normalizeProfile({ ...this.profile, avatar });
    try {
      saveProfile(next);
      this.photoError = "";
      this.photoStatus = status;
      this.emitProfile(next);
      this.restorePhotoFocus();
      void this.updateComplete.then(() => this.restorePhotoFocus());
      return true;
    } catch (error) {
      this.photoStatus = "";
      this.photoError =
        error instanceof Error
          ? error.message
          : "The profile could not be saved in this browser.";
      void this.updateComplete.then(() => this.restorePhotoFocus());
      return false;
    }
  }

  private focusPhotoField(selector: string): void {
    void this.updateComplete.then(() => {
      this.querySelector<HTMLInputElement>(selector)?.focus();
    });
  }

  private restorePhotoFocus(): void {
    const active = document.activeElement as HTMLElement | null;
    const inside = Boolean(
      active && active !== document.body && this.contains(active),
    );
    if (inside && !(active as HTMLButtonElement).disabled) return;
    if (active && active !== document.body && !inside) return;
    this.querySelector<HTMLButtonElement>("[data-photo-close]")?.focus({
      preventScroll: true,
    });
  }

  private emitProfile(profile: Profile): void {
    this.dispatchEvent(
      new CustomEvent<Profile>("ik-profile-updated", {
        detail: profile,
        bubbles: true,
        composed: true,
      }),
    );
  }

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
      this.resetEditors();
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

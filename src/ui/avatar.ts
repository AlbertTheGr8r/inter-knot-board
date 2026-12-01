import { html, nothing, type TemplateResult } from "lit";
import { initials } from "../lib/format";

export interface AvatarOptions {
  name: string;
  color?: string;
  src?: string;
  className?: string;
  /** Override the computed initials, e.g. the profile's PX mark. */
  fallback?: string;
  loading?: "eager" | "lazy";
}

/**
 * Render an avatar with the UI SDK's loading and fallback contract. The SDK
 * keeps the initials visible until the image loads and restores them if it
 * fails, so there is no local load/error visibility workaround.
 */
export function avatar({
  name,
  color,
  src,
  className = "",
  fallback,
  loading = "lazy",
}: AvatarOptions): TemplateResult {
  return html`
    <ui-avatar
      class=${`ik-avatar ${className}`.trim()}
      style=${color ? `--ik-avatar:${color}` : nothing}
      aria-hidden="true"
    >
      ${
        src
          ? html`
              <img
                class="ik-avatar__image"
                src=${src}
                alt=""
                loading=${loading}
                decoding="async"
                fetchpriority=${loading === "lazy" ? "low" : "auto"}
                referrerpolicy="no-referrer"
              />
            `
          : nothing
      }
      <ui-avatar-fallback class="ik-avatar__initials"
        >${fallback ?? initials(name)}</ui-avatar-fallback
      >
    </ui-avatar>
  `;
}

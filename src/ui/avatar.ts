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

function hideBrokenImage(event: Event): void {
  (event.currentTarget as HTMLImageElement).hidden = true;
}

function revealLoadedImage(event: Event): void {
  (event.currentTarget as HTMLImageElement).hidden = false;
}

/**
 * Render an avatar with an initials fallback. The image sits above the
 * initials; an error hides it and reveals them without a broken-image icon.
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
    <span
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
                referrerpolicy="no-referrer"
                @load=${revealLoadedImage}
                @error=${hideBrokenImage}
              />
            `
          : nothing
      }
      <span class="ik-avatar__initials">${fallback ?? initials(name)}</span>
    </span>
  `;
}

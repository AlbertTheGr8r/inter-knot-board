import { AVATAR_MAX_DATA_URL_BYTES, normalizeAvatarUrl } from "./avatar-image";
import { initials } from "./format";

export interface Profile {
  name: string;
  avatar?: string;
}

export const PROFILE_STORAGE_KEY = "ik.profile.v1";
export const DEFAULT_PROFILE_NAME = "Proxy";
export const PROFILE_NAME_MAX = 40;

export function defaultProfile(): Profile {
  return { name: DEFAULT_PROFILE_NAME };
}

export function normalizeProfileName(value: unknown): string {
  const name =
    typeof value === "string"
      ? value.replace(/\s+/g, " ").trim().slice(0, PROFILE_NAME_MAX)
      : "";
  return name || DEFAULT_PROFILE_NAME;
}

export function normalizeProfile(value: unknown): Profile {
  const record =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const name = normalizeProfileName(record.name);
  const avatar = normalizeProfileAvatar(record.avatar);

  return avatar ? { name, avatar } : { name };
}

function normalizeProfileAvatar(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (value.startsWith("data:image/")) {
    return value.length <= AVATAR_MAX_DATA_URL_BYTES ? value : undefined;
  }
  return normalizeAvatarUrl(value) ?? undefined;
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return defaultProfile();
    return normalizeProfile(JSON.parse(raw));
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile: Profile): void {
  const next = normalizeProfile(profile);
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    throw new Error("The profile could not be saved in this browser.");
  }
}

export function profileInitials(name: string): string {
  return name === DEFAULT_PROFILE_NAME ? "PX" : initials(name);
}

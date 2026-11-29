const PROBE_URL = "https://example.com/";
const STORAGE_KEY = "ik-cors-probe";
const TTL_MS = 10 * 60 * 1000;

export type CorsProbe = "blocked" | "readable";

interface CachedProbe {
  value: CorsProbe;
  at: number;
}

function readCache(): CorsProbe | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedProbe;
    if (parsed.value !== "blocked" && parsed.value !== "readable") return null;
    if (!Number.isFinite(parsed.at) || Date.now() - parsed.at > TTL_MS) {
      return null;
    }
    return parsed.value;
  } catch {
    return null;
  }
}

function writeCache(value: CorsProbe): void {
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ value, at: Date.now() }),
    );
  } catch {
    // Storage can be unavailable; the probe still answers for this session.
  }
}

/**
 * A cross-origin HEAD to a host that never sends CORS headers. A successful
 * read means something, usually a per-site extension, is overriding CORS for
 * this origin. No feed data or identifiers are sent.
 */
export async function probeCorsOverride(): Promise<CorsProbe> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "blocked";
  }

  const cached = readCache();
  if (cached) return cached;

  let value: CorsProbe = "blocked";
  try {
    await fetch(PROBE_URL, {
      method: "HEAD",
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    value = "readable";
  } catch {
    value = "blocked";
  }

  writeCache(value);
  return value;
}

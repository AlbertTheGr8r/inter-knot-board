const PROBE_URL = "https://example.com/";
const TIMEOUT_MS = 4000;

export type CorsProbe = "blocked" | "readable" | "unknown";

let cached: CorsProbe | null = null;
let inFlight: Promise<CorsProbe> | null = null;

/** Clears the per-page-load result. Exposed for tests and manual re-checks. */
export function resetCorsProbe(): void {
  cached = null;
  inFlight = null;
}

async function read(): Promise<CorsProbe> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "unknown";
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    await fetch(PROBE_URL, {
      method: "HEAD",
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    return "readable";
  } catch {
    // An aborted probe says nothing about CORS; a rejected read is the signal.
    return controller.signal.aborted ? "unknown" : "blocked";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A cross-origin HEAD to a host that never sends CORS headers. A successful
 * read means something, usually a per-site extension, is overriding CORS for
 * this origin. No feed data or identifiers are sent. The result is kept for
 * the page load; unknown answers are retried on the next call.
 */
export async function probeCorsOverride(): Promise<CorsProbe> {
  if (cached) return cached;
  if (inFlight) return inFlight;

  inFlight = read().then(
    (value) => {
      if (value !== "unknown") cached = value;
      return value;
    },
    () => "unknown",
  );

  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

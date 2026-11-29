const PROBE_URL = "https://example.com/";
// A small endpoint that is known to allow CORS; it separates a CORS block from
// a DNS, TLS, or offline failure.
const CONTROL_URL = "https://api.github.com/zen";
const TIMEOUT_MS = 4000;

export type CorsProbe = "blocked" | "readable" | "unknown";

let cached: CorsProbe | null = null;
let inFlight: Promise<CorsProbe> | null = null;

/** Clears the per-page-load result. Exposed for tests. */
export function resetCorsProbe(): void {
  cached = null;
  inFlight = null;
}

type Attempt = "ok" | "failed" | "unknown";

async function attempt(url: string, method: "GET" | "HEAD"): Promise<Attempt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    await fetch(url, {
      method,
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    return "ok";
  } catch {
    return controller.signal.aborted ? "unknown" : "failed";
  } finally {
    clearTimeout(timer);
  }
}

async function read(): Promise<CorsProbe> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "unknown";
  }

  const [target, control] = await Promise.all([
    attempt(PROBE_URL, "HEAD"),
    attempt(CONTROL_URL, "GET"),
  ]);

  if (target === "ok") return "readable";
  // Without a working control request, a failed target says nothing about CORS.
  if (target === "unknown" || control !== "ok") return "unknown";
  return "blocked";
}

/**
 * A cross-origin read of a host that never sends CORS headers, paired with a
 * CORS-enabled control. A readable target means something, usually a per-site
 * extension, is overriding CORS for this origin. No feed data or identifiers
 * are sent. The result is kept for the page load; unknown answers are retried
 * on the next call.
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

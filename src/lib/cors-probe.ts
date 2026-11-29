const PROBE_URL = "https://example.com/";
const SECOND_PROBE_URL = "https://example.org/";
// A small endpoint that is known to allow CORS; it separates a CORS block from
// a DNS, TLS, or offline failure.
const CONTROL_URL = "https://api.github.com/zen";
const TIMEOUT_MS = 4000;

export type CorsProbe = "blocked" | "readable" | "unknown";

let cached: CorsProbe | null = null;
let inFlight: Promise<CorsProbe> | null = null;
let epoch = 0;

/** Clears the accepted result and invalidates any probe already in flight. */
export function resetCorsProbe(): void {
  cached = null;
  inFlight = null;
  epoch += 1;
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

  const [first, second, control] = await Promise.all([
    attempt(PROBE_URL, "HEAD"),
    attempt(SECOND_PROBE_URL, "HEAD"),
    attempt(CONTROL_URL, "GET"),
  ]);

  // Either target being readable means CORS is overridden for this origin.
  if (first === "ok" || second === "ok") return "readable";
  // Without a working control, a failed target says nothing about CORS.
  if (first === "unknown" || second === "unknown" || control !== "ok") {
    return "unknown";
  }
  return "blocked";
}

/**
 * Two cross-origin reads of hosts that never send CORS headers, paired with a
 * CORS-enabled control. Readable means something, usually a per-site extension,
 * is overriding CORS for this origin. No feed data or identifiers are sent.
 * One accepted result is kept for the page load; unknown answers are retried.
 */
export async function probeCorsOverride(): Promise<CorsProbe> {
  if (cached) return cached;
  if (inFlight) return inFlight;

  const started = epoch;
  const run: Promise<CorsProbe> = read().then(
    (value: CorsProbe): CorsProbe => {
      if (started === epoch && value !== "unknown") cached = value;
      return value;
    },
    (): CorsProbe => "unknown",
  );
  inFlight = run;

  try {
    return await run;
  } finally {
    if (inFlight === run) inFlight = null;
  }
}

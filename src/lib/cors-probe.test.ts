// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { probeCorsOverride, resetCorsProbe } from "./cors-probe";

describe("probeCorsOverride", () => {
  beforeEach(() => {
    resetCorsProbe();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports readable when the cross-origin read succeeds", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal("fetch", fetchMock);

    await expect(probeCorsOverride()).resolves.toBe("readable");
    expect(fetchMock).toHaveBeenCalledOnce();

    await expect(probeCorsOverride()).resolves.toBe("readable");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("reports blocked when the read is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("cors")));

    await expect(probeCorsOverride()).resolves.toBe("blocked");
  });

  it("reports unknown when offline without touching the network", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { onLine: false });

    await expect(probeCorsOverride()).resolves.toBe("unknown");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports unknown when the probe times out", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      ),
    );

    const result = probeCorsOverride();
    await vi.advanceTimersByTimeAsync(4000);

    await expect(result).resolves.toBe("unknown");
  });

  it("dedupes concurrent probes", async () => {
    const fetchMock = vi.fn().mockResolvedValue({} as Response);
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      Promise.all([probeCorsOverride(), probeCorsOverride()]),
    ).resolves.toEqual(["readable", "readable"]);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

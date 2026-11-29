// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { probeCorsOverride, resetCorsProbe } from "./cors-probe";

const controlOk = () => Promise.resolve({} as Response);
const controlFail = () => Promise.reject(new TypeError("network"));

function mockFetch(
  target: "ok" | "fail" | "abort",
  control: "ok" | "fail" = "ok",
) {
  return vi.fn((url: string, init: RequestInit) => {
    if (url.includes("api.github.com")) {
      return control === "ok" ? controlOk() : controlFail();
    }
    if (target === "ok") return Promise.resolve({} as Response);
    if (target === "fail") return Promise.reject(new TypeError("cors"));
    return new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () =>
        reject(new DOMException("aborted", "AbortError")),
      );
    });
  });
}

describe("probeCorsOverride", () => {
  beforeEach(() => {
    resetCorsProbe();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports readable when the target read succeeds", async () => {
    const fetchMock = mockFetch("ok");
    vi.stubGlobal("fetch", fetchMock);

    await expect(probeCorsOverride()).resolves.toBe("readable");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(probeCorsOverride()).resolves.toBe("readable");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports blocked only when the control succeeds", async () => {
    vi.stubGlobal("fetch", mockFetch("fail", "ok"));

    await expect(probeCorsOverride()).resolves.toBe("blocked");
  });

  it("reports unknown when the control also fails", async () => {
    vi.stubGlobal("fetch", mockFetch("fail", "fail"));

    await expect(probeCorsOverride()).resolves.toBe("unknown");
  });

  it("reports unknown when the target times out", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", mockFetch("abort", "ok"));

    const result = probeCorsOverride();
    await vi.advanceTimersByTimeAsync(4000);

    await expect(result).resolves.toBe("unknown");
  });

  it("reports unknown when offline without touching the network", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { onLine: false });

    await expect(probeCorsOverride()).resolves.toBe("unknown");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("dedupes concurrent probes", async () => {
    const fetchMock = mockFetch("ok");
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      Promise.all([probeCorsOverride(), probeCorsOverride()]),
    ).resolves.toEqual(["readable", "readable"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

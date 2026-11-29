// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { probeCorsOverride, resetCorsProbe } from "./cors-probe";

type TargetState = "ok" | "fail" | "abort";

const ok = () => Promise.resolve({} as Response);
const fail = () => Promise.reject(new TypeError("cors"));

function mockFetch(
  targets: { first: TargetState; second: TargetState },
  control: "ok" | "fail" = "ok",
) {
  return vi.fn((url: string, init: RequestInit) => {
    if (url.includes("api.github.com")) {
      return control === "ok" ? ok() : Promise.reject(new TypeError("network"));
    }
    const state = url.includes("example.org") ? targets.second : targets.first;
    if (state === "ok") return ok();
    if (state === "fail") return fail();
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

  it("reports readable when either target succeeds", async () => {
    const fetchMock = mockFetch({ first: "ok", second: "ok" });
    vi.stubGlobal("fetch", fetchMock);

    await expect(probeCorsOverride()).resolves.toBe("readable");
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await expect(probeCorsOverride()).resolves.toBe("readable");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reports readable when only one target succeeds", async () => {
    vi.stubGlobal("fetch", mockFetch({ first: "fail", second: "ok" }));

    await expect(probeCorsOverride()).resolves.toBe("readable");
  });

  it("reports blocked only when both targets fail and the control succeeds", async () => {
    vi.stubGlobal("fetch", mockFetch({ first: "fail", second: "fail" }, "ok"));

    await expect(probeCorsOverride()).resolves.toBe("blocked");
  });

  it("reports unknown when the control also fails", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch({ first: "fail", second: "fail" }, "fail"),
    );

    await expect(probeCorsOverride()).resolves.toBe("unknown");
  });

  it("reports unknown when a target times out", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", mockFetch({ first: "abort", second: "fail" }, "ok"));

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
    const fetchMock = mockFetch({ first: "ok", second: "ok" });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      Promise.all([probeCorsOverride(), probeCorsOverride()]),
    ).resolves.toEqual(["readable", "readable"]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not cache a result that finished after a reset", async () => {
    const releases: Array<(value: Response) => void> = [];
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          releases.push(resolve);
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const first = probeCorsOverride();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    resetCorsProbe();
    for (const release of releases.splice(0)) release({} as Response);
    await expect(first).resolves.toBe("readable");

    const second = probeCorsOverride();
    expect(fetchMock).toHaveBeenCalledTimes(6);
    for (const release of releases.splice(0)) release({} as Response);
    await expect(second).resolves.toBe("readable");
  });

  it("retries after an unknown result", async () => {
    let controlFails = true;
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("api.github.com")) {
        if (controlFails) {
          controlFails = false;
          return Promise.reject(new TypeError("network"));
        }
        return Promise.resolve({} as Response);
      }
      return Promise.reject(new TypeError("cors"));
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(probeCorsOverride()).resolves.toBe("unknown");
    await expect(probeCorsOverride()).resolves.toBe("blocked");
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});

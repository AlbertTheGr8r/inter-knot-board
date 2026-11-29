// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { probeCorsOverride } from "./cors-probe";

describe("probeCorsOverride", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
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

  it("skips the network when offline", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { onLine: false });

    await expect(probeCorsOverride()).resolves.toBe("blocked");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("expires a stale cached answer", async () => {
    sessionStorage.setItem(
      "ik-cors-probe",
      JSON.stringify({ value: "readable", at: Date.now() - 11 * 60 * 1000 }),
    );
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("cors")));

    await expect(probeCorsOverride()).resolves.toBe("blocked");
  });
});

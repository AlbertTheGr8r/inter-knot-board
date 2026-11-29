import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
}));

vi.mock("idb-keyval", () => ({
  createStore: vi.fn(() => ({})),
  get: mocks.get,
  set: mocks.set,
}));

import { readStored, writeStored } from "./idb-store";

describe("idb-store", () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.set.mockReset();
  });

  it("rejects when a write fails", async () => {
    mocks.set.mockRejectedValueOnce(new Error("quota"));

    await expect(writeStored("key", 1)).rejects.toThrow("quota");
  });

  it("returns the stored value", async () => {
    mocks.get.mockResolvedValueOnce("saved");

    await expect(readStored("key", "fallback")).resolves.toBe("saved");
  });

  it("falls back when a read fails", async () => {
    mocks.get.mockRejectedValueOnce(new Error("blocked"));

    await expect(readStored("key", "fallback")).resolves.toBe("fallback");
  });
});

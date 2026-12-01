// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeAvatarUrl } from "./avatar-image";
import {
  DEFAULT_PROFILE_NAME,
  PROFILE_STORAGE_KEY,
  defaultProfile,
  loadProfile,
  normalizeProfile,
  normalizeProfileName,
  profileInitials,
  saveProfile,
} from "./profile";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("profile", () => {
  it("normalizes names and falls back to Proxy", () => {
    expect(normalizeProfileName("  Albert   The Gr8r  ")).toBe(
      "Albert The Gr8r",
    );
    expect(normalizeProfileName("")).toBe(DEFAULT_PROFILE_NAME);
    expect(normalizeProfileName("x".repeat(60))).toHaveLength(40);
  });

  it("keeps local image data URLs and validated remote avatars", () => {
    const avatar = "data:image/webp;base64,abc";
    expect(normalizeProfile({ name: "Ada", avatar })).toEqual({
      name: "Ada",
      avatar,
    });
    expect(
      normalizeProfile({ name: "Ada", avatar: "https://example.com/a.png" }),
    ).toEqual({ name: "Ada", avatar: "https://example.com/a.png" });
    expect(
      normalizeProfile({ name: "Ada", avatar: "javascript:alert(1)" }),
    ).toEqual({ name: "Ada" });
  });

  it("round-trips through localStorage", () => {
    saveProfile({ name: "Albert", avatar: "data:image/webp;base64,abc" });
    expect(loadProfile()).toEqual({
      name: "Albert",
      avatar: "data:image/webp;base64,abc",
    });
  });

  it("recovers from corrupt data and reports a failed save", () => {
    localStorage.setItem(PROFILE_STORAGE_KEY, "{");
    expect(loadProfile()).toEqual(defaultProfile());

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveProfile({ name: "Ada" })).toThrow(/could not be saved/);
  });

  it("keeps the PX mark for the default profile", () => {
    expect(profileInitials(DEFAULT_PROFILE_NAME)).toBe("PX");
    expect(profileInitials("Ada Lovelace")).toBe("AL");
  });
});

describe("normalizeAvatarUrl", () => {
  it("accepts http(s) image links and adds a scheme", () => {
    expect(normalizeAvatarUrl("https://example.com/a.png#x")).toBe(
      "https://example.com/a.png",
    );
    expect(normalizeAvatarUrl("example.com/a.png")).toBe(
      "https://example.com/a.png",
    );
  });

  it("rejects non-http, credentialed, and whitespace links", () => {
    expect(normalizeAvatarUrl("javascript:alert(1)")).toBeNull();
    expect(
      normalizeAvatarUrl("https://user:pass@example.com/a.png"),
    ).toBeNull();
    expect(normalizeAvatarUrl("not a url")).toBeNull();
    expect(normalizeAvatarUrl("https://example.com/a b.png")).toBeNull();
    expect(normalizeAvatarUrl("")).toBeNull();
  });
});

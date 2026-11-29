// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { avatarUrlError, normalizeAvatarUrl } from "./avatar-image";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("avatar URLs", () => {
  it("rejects an HTTP link on an HTTPS page with a specific reason", () => {
    vi.stubGlobal("location", { protocol: "https:" });

    expect(normalizeAvatarUrl("http://example.com/a.png")).toBeNull();
    expect(avatarUrlError("http://example.com/a.png")).toBe(
      "Use an HTTPS image link.",
    );
    expect(normalizeAvatarUrl("https://example.com/a.png")).toBe(
      "https://example.com/a.png",
    );
    expect(avatarUrlError("http://example.com/a b.png")).toBe(
      "Enter a valid image URL.",
    );
    expect(avatarUrlError("http://user:pass@example.com/a.png")).toBe(
      "Enter a valid image URL.",
    );
  });

  it("keeps accepting HTTP links on a local HTTP page", () => {
    vi.stubGlobal("location", { protocol: "http:" });

    expect(normalizeAvatarUrl("http://example.com/a.png")).toBe(
      "http://example.com/a.png",
    );
  });

  it("reports empty and malformed values", () => {
    expect(avatarUrlError("")).toBe("Enter an image URL.");
    expect(avatarUrlError("not a url")).toBe("Enter a valid image URL.");
  });
});

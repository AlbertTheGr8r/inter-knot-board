// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  avatarUrlError,
  normalizeAvatarUrl,
  readCappedBody,
  resizeAvatarFile,
} from "./avatar-image";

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

describe("avatar decode limits", () => {
  it("rejects an oversized declared size before decoding", async () => {
    const header = new Uint8Array(24);
    header.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    header.set([0x49, 0x48, 0x44, 0x52], 12);
    header.set([0, 0, 78, 96], 16); // 20000
    header.set([0, 0, 78, 96], 20);
    const file = {
      type: "image/png",
      size: 100,
      arrayBuffer: async () => header.buffer,
    } as unknown as File;

    await expect(resizeAvatarFile(file)).rejects.toThrow(
      "too large to process",
    );
  });

  it("rejects a JPEG whose size sits behind two large EXIF blocks", async () => {
    const bytes = new Uint8Array(131100);
    bytes.set([0xff, 0xd8], 0);
    for (const at of [2, 65537]) {
      bytes.set([0xff, 0xe1], at);
      bytes.set([0xff, 0xfd], at + 2); // segment length 65533
    }
    const sof = 131072;
    bytes.set([0xff, 0xc0], sof);
    bytes.set([0, 17], sof + 2);
    bytes.set([78, 32], sof + 5); // height 20000
    bytes.set([78, 32], sof + 7); // width 20000
    const file = {
      type: "image/jpeg",
      size: bytes.length,
      arrayBuffer: async () => bytes.buffer,
    } as unknown as File;

    await expect(resizeAvatarFile(file)).rejects.toThrow(
      "too large to process",
    );
  });
});

describe("avatar body limits", () => {
  it("aborts a streamed body over the limit", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(6));
        controller.enqueue(new Uint8Array(6));
        controller.close();
      },
    });

    await expect(readCappedBody(stream, 8)).resolves.toBe("too-large");
  });

  it("returns bytes under the limit", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.enqueue(new Uint8Array([4, 5, 6]));
        controller.close();
      },
    });

    const body = await readCappedBody(stream, 8);
    expect(body).toBeInstanceOf(Uint8Array);
    expect(Array.from(body as Uint8Array)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

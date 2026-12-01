// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  exceedsImageDecodeLimit,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_PIXELS,
  readImageDimensions,
} from "./image-size";

function png(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  bytes.set(
    [width >>> 24, (width >>> 16) & 255, (width >>> 8) & 255, width & 255],
    16,
  );
  bytes.set(
    [height >>> 24, (height >>> 16) & 255, (height >>> 8) & 255, height & 255],
    20,
  );
  return bytes;
}

describe("encoded image dimensions", () => {
  it("reads PNG and GIF headers", () => {
    expect(readImageDimensions(png(512, 256))).toEqual({
      width: 512,
      height: 256,
    });
    expect(
      readImageDimensions(
        Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 64, 0, 32, 0]),
      ),
    ).toEqual({ width: 64, height: 32 });
  });

  it("reads lossless and lossy WebP headers", () => {
    const extended = new Uint8Array(30);
    extended.set([0x52, 0x49, 0x46, 0x46], 0);
    extended.set([0x57, 0x45, 0x42, 0x50], 8);
    extended.set([0x56, 0x50, 0x38, 0x58], 12);
    extended.set([99, 0, 0], 24);
    extended.set([199, 0, 0], 27);
    expect(readImageDimensions(extended)).toEqual({
      width: 100,
      height: 200,
    });
  });

  it("reads JPEG and AVIF headers", () => {
    const jpeg = new Uint8Array(12);
    jpeg.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 40, 0, 60], 0);
    expect(readImageDimensions(jpeg)).toEqual({ width: 60, height: 40 });

    const avif = new Uint8Array(20);
    avif.set([0x69, 0x73, 0x70, 0x65], 4);
    avif.set([0, 0, 0, 1, 0, 0, 0, 1], 8);
    avif.set([0, 0, 3, 0], 12);
    avif.set([0, 0, 4, 0], 16);
    expect(readImageDimensions(avif)).toEqual({ width: 768, height: 1024 });
  });

  it("returns null for unknown layouts", () => {
    expect(
      readImageDimensions(
        Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      ),
    ).toBeNull();
  });

  it("rejects oversized dimensions and pixel counts", () => {
    expect(exceedsImageDecodeLimit({ width: 64, height: 64 })).toBe(false);
    expect(
      exceedsImageDecodeLimit({
        width: MAX_IMAGE_DIMENSION + 1,
        height: 1,
      }),
    ).toBe(true);
    expect(
      exceedsImageDecodeLimit({
        width: MAX_IMAGE_PIXELS,
        height: 2,
      }),
    ).toBe(true);
  });
});

/** Decode limits applied before an image is handed to the browser decoder. */
export const IMAGE_HEADER_BYTES = 256 * 1024;
export const MAX_IMAGE_DIMENSION = 8192;
export const MAX_IMAGE_PIXELS = 20_000_000;

export interface ImageDimensions {
  width: number;
  height: number;
}

function u16be(bytes: Uint8Array, at: number): number {
  return ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);
}

function u16le(bytes: Uint8Array, at: number): number {
  return (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
}

function u32be(bytes: Uint8Array, at: number): number {
  return (
    (((bytes[at] ?? 0) << 24) |
      ((bytes[at + 1] ?? 0) << 16) |
      ((bytes[at + 2] ?? 0) << 8) |
      (bytes[at + 3] ?? 0)) >>>
    0
  );
}

function ascii(bytes: Uint8Array, at: number, value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (bytes[at + i] !== value.charCodeAt(i)) return false;
  }
  return true;
}

function png(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24 || !ascii(bytes, 12, "IHDR")) return null;
  return { width: u32be(bytes, 16), height: u32be(bytes, 20) };
}

function gif(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10) return null;
  return { width: u16le(bytes, 6), height: u16le(bytes, 8) };
}

function webp(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 30 || !ascii(bytes, 8, "WEBP")) return null;
  if (ascii(bytes, 12, "VP8X")) {
    const width =
      1 + (bytes[24] ?? 0) + ((bytes[25] ?? 0) << 8) + ((bytes[26] ?? 0) << 16);
    const height =
      1 + (bytes[27] ?? 0) + ((bytes[28] ?? 0) << 8) + ((bytes[29] ?? 0) << 16);
    return { width, height };
  }
  if (ascii(bytes, 12, "VP8L") && bytes[20] === 0x2f) {
    const b1 = bytes[21] ?? 0;
    const b2 = bytes[22] ?? 0;
    const b3 = bytes[23] ?? 0;
    const b4 = bytes[24] ?? 0;
    return {
      width: 1 + (b1 | ((b2 & 0x3f) << 8)),
      height: 1 + ((b2 >> 6) | (b3 << 2) | ((b4 & 0x0f) << 10)),
    };
  }
  if (ascii(bytes, 12, "VP8 ") && bytes[23] === 0x2a) {
    return {
      width: u16le(bytes, 26) & 0x3fff,
      height: u16le(bytes, 28) & 0x3fff,
    };
  }
  return null;
}

function jpeg(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const sof = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce,
    0xcf,
  ]);
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) {
      at += 1;
      continue;
    }
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (sof.has(marker)) {
      return { width: u16be(bytes, at + 7), height: u16be(bytes, at + 5) };
    }
    const length = u16be(bytes, at + 2);
    if (length < 2) return null;
    at += 2 + length;
  }
  return null;
}

function ispe(bytes: Uint8Array): ImageDimensions | null {
  for (let at = 0; at + 20 <= bytes.length; at += 1) {
    if (!ascii(bytes, at + 4, "ispe")) continue;
    return { width: u32be(bytes, at + 12), height: u32be(bytes, at + 16) };
  }
  return null;
}

/**
 * Read dimensions from the first bytes of an encoded image. Returns null for
 * unknown layouts; callers still decode normally and validate the result.
 */
export function readImageDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10) return null;
  if (bytes[0] === 0x89 && ascii(bytes, 1, "PNG")) return png(bytes);
  if (ascii(bytes, 0, "GIF8")) return gif(bytes);
  if (ascii(bytes, 0, "RIFF")) return webp(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpeg(bytes);
  // AVIF/HEIF boxes are little-endian sizes followed by four-character codes.
  return ispe(bytes);
}

export function exceedsImageDecodeLimit(size: ImageDimensions): boolean {
  return (
    size.width > MAX_IMAGE_DIMENSION ||
    size.height > MAX_IMAGE_DIMENSION ||
    size.width * size.height > MAX_IMAGE_PIXELS
  );
}

import { probeImage } from "./image";
import {
  exceedsImageDecodeLimit,
  IMAGE_HEADER_BYTES,
  readImageDimensions,
} from "./image-size";

export const AVATAR_MAX_INPUT_BYTES = 8 * 1024 * 1024;
export const AVATAR_MAX_DATA_URL_BYTES = 320 * 1024;
export const AVATAR_FETCH_TIMEOUT_MS = 8000;

const SUPPORTED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

type Drawable = ImageBitmap | HTMLImageElement;

interface BitmapSource {
  source: Drawable;
  width: number;
  height: number;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The image could not be read."));
    };
    image.src = url;
  });
}

async function decodeImage(file: File): Promise<BitmapSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return { source: bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      // Fall through to the image element, which also applies EXIF orientation.
    }
  }

  const image = await loadImageElement(file);
  return {
    source: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
  };
}

function closeBitmap(source: Drawable): void {
  if (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap) {
    source.close();
  }
}

interface RenderedAvatar {
  dataUrl: string;
  width: number;
  height: number;
}

function pageUsesHttps(): boolean {
  return typeof location !== "undefined" && location.protocol === "https:";
}

/**
 * Center-crop an image to a square and encode it as WebP (PNG when the browser
 * cannot encode WebP). Re-encoding strips metadata such as EXIF GPS. Returns
 * the source dimensions so callers do not have to probe the image again.
 */
async function renderAvatarFile(
  file: File,
  size: number,
): Promise<RenderedAvatar> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file.");
  }
  if (!SUPPORTED_TYPES.has(file.type)) {
    throw new Error("Choose a PNG, JPEG, WebP, GIF, or AVIF image.");
  }
  if (file.size > AVATAR_MAX_INPUT_BYTES) {
    throw new Error("That image is too large. Choose one under 8 MB.");
  }

  // The byte cap alone does not bound decoded memory: a tiny, highly
  // compressed image can declare enormous dimensions. Check encoded headers
  // before handing the file to the browser decoder.
  let dimensions: ReturnType<typeof readImageDimensions> = null;
  try {
    dimensions = readImageDimensions(
      new Uint8Array(await file.slice(0, IMAGE_HEADER_BYTES).arrayBuffer()),
    );
  } catch {
    // Unknown header layout: decoding still validates the image.
  }
  if (dimensions && exceedsImageDecodeLimit(dimensions)) {
    throw new AvatarTooLargeError("That image is too large to process.");
  }

  const decoded = await decodeImage(file);
  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error("The image could not be read.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The image could not be processed.");

    const side = Math.min(decoded.width, decoded.height);
    const sx = (decoded.width - side) / 2;
    const sy = (decoded.height - side) / 2;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(decoded.source, sx, sy, side, side, 0, 0, size, size);

    let dataUrl = canvas.toDataURL("image/webp", 0.86);
    if (!dataUrl.startsWith("data:image/webp")) {
      dataUrl = canvas.toDataURL("image/png");
    }
    if (dataUrl.length > AVATAR_MAX_DATA_URL_BYTES) {
      dataUrl = canvas.toDataURL("image/webp", 0.65);
      if (!dataUrl.startsWith("data:image/webp")) {
        dataUrl = canvas.toDataURL("image/png");
      }
    }
    if (dataUrl.length > AVATAR_MAX_DATA_URL_BYTES) {
      throw new Error(
        "That image is too detailed to store. Try a smaller or simpler image.",
      );
    }

    return { dataUrl, width: decoded.width, height: decoded.height };
  } finally {
    closeBitmap(decoded.source);
  }
}

export async function resizeAvatarFile(
  file: File,
  size = 256,
): Promise<string> {
  return (await renderAvatarFile(file, size)).dataUrl;
}

export function normalizeAvatarUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return null;

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
    ? value
    : `https://${value}`;

  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (pageUsesHttps() && url.protocol === "http:") return null;
    if (url.username || url.password) return null;
    if (!url.hostname) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

function isMixedContentAvatar(value: string): boolean {
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

/** A specific reason for a rejected avatar link, for the editor's error copy. */
export function avatarUrlError(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "Enter an image URL.";
  if (normalizeAvatarUrl(value)) return null;
  if (pageUsesHttps() && isMixedContentAvatar(value)) {
    return "Use an HTTPS image link.";
  }
  return "Enter a valid image URL.";
}

export class AvatarTooLargeError extends Error {
  constructor(message = "That image is too large. Choose one under 8 MB.") {
    super(message);
    this.name = "AvatarTooLargeError";
  }
}

export interface PreparedRemoteAvatar {
  /** A locally compressed data URL, or the validated remote URL. */
  src: string;
  compressed: boolean;
  width: number;
  height: number;
}

type FetchAvatarResult = File | "fallback" | "too-large";

/** Read at most `limit` bytes, cancelling the stream as soon as it is exceeded. */
export async function readCappedBody(
  body: ReadableStream<Uint8Array> | null,
  limit = AVATAR_MAX_INPUT_BYTES,
): Promise<Uint8Array | "too-large" | null> {
  if (!body) return null;

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        return "too-large";
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function fetchAvatarFile(url: string): Promise<FetchAvatarResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AVATAR_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    // A host can serve the image while failing the CORS fetch; probe instead.
    if (!response.ok) {
      await response.body?.cancel();
      return "fallback";
    }

    const length = Number(response.headers.get("content-length"));
    if (Number.isFinite(length) && length > AVATAR_MAX_INPUT_BYTES) {
      await response.body?.cancel();
      return "too-large";
    }

    const contentType = response.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (!contentType || !SUPPORTED_TYPES.has(contentType)) {
      await response.body?.cancel();
      return "fallback";
    }

    const bytes = await readCappedBody(response.body);
    if (bytes === "too-large") return bytes;
    if (!bytes || bytes.byteLength === 0) return "fallback";

    return new File([bytes as unknown as BlobPart], "avatar", {
      type: contentType,
    });
  } catch {
    // CORS, network, or timeout; validate with one image load instead.
    return "fallback";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Prepare a remote avatar with one fetch and decode when the host allows CORS.
 * Hosts or formats that cannot be re-encoded are validated with a single image
 * load and keep their URL, matching what the browser can actually display.
 */
export async function prepareRemoteAvatar(
  url: string,
  size = 256,
): Promise<PreparedRemoteAvatar | null> {
  const fetched = await fetchAvatarFile(url);
  if (fetched === "too-large") throw new AvatarTooLargeError();

  if (fetched !== "fallback") {
    try {
      const rendered = await renderAvatarFile(fetched, size);
      return {
        src: rendered.dataUrl,
        compressed: true,
        width: rendered.width,
        height: rendered.height,
      };
    } catch (error) {
      // A decoded dimension limit must not fall back to an unbounded image
      // load: that would decode the same oversized image again.
      if (error instanceof AvatarTooLargeError) throw error;
      // Oversized data URL or decode failure; the URL may still render.
    }
  }

  const measured = await probeImage(url);
  if (!measured) return null;
  return {
    src: url,
    compressed: false,
    width: measured.width,
    height: measured.height,
  };
}

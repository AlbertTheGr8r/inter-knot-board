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

/**
 * Center-crop an image to a square and encode it as WebP (PNG when the browser
 * cannot encode WebP). Re-encoding strips metadata such as EXIF GPS.
 */
export async function resizeAvatarFile(
  file: File,
  size = 256,
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file.");
  }
  if (!SUPPORTED_TYPES.has(file.type)) {
    throw new Error("Choose a PNG, JPEG, WebP, GIF, or AVIF image.");
  }
  if (file.size > AVATAR_MAX_INPUT_BYTES) {
    throw new Error("That image is too large. Choose one under 8 MB.");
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

    return dataUrl;
  } finally {
    closeBitmap(decoded.source);
  }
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
    if (url.username || url.password) return null;
    if (!url.hostname) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Best-effort compression for an image link. CORS-enabled hosts are fetched and
 * re-encoded locally; hosts that block CORS return null and the caller keeps the
 * validated URL instead.
 */
export async function compressRemoteAvatar(
  url: string,
  size = 256,
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AVATAR_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      mode: "cors",
      credentials: "omit",
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const blob = await response.blob();
    if (
      blob.size <= 0 ||
      blob.size > AVATAR_MAX_INPUT_BYTES ||
      !blob.type.startsWith("image/") ||
      !SUPPORTED_TYPES.has(blob.type)
    ) {
      return null;
    }

    return await resizeAvatarFile(
      new File([blob], "avatar", { type: blob.type }),
      size,
    );
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

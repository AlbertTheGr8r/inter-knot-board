export interface ImageSize {
  width: number;
  height: number;
}

/**
 * Load an image without CORS so any public icon can be measured. This is a
 * probe, not a download: the browser caches the response for the real render.
 */
export function probeImage(
  url: string,
  timeoutMs = 4000,
): Promise<ImageSize | null> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") {
      resolve(null);
      return;
    }

    const image = new Image();
    let settled = false;

    const finish = (size: ImageSize | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      if (!size) image.src = "";
      resolve(size);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    image.referrerPolicy = "no-referrer";
    image.decoding = "async";
    image.onload = () => {
      finish(
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? { width: image.naturalWidth, height: image.naturalHeight }
          : null,
      );
    };
    image.onerror = () => finish(null);
    image.src = url;
  });
}

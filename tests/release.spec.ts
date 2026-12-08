import { test as base, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FIXTURE_ORIGIN = "https://fixtures.test";
const FEED_URL = `${FIXTURE_ORIGIN}/feed.xml`;
const SECOND_FEED_URL = `${FIXTURE_ORIGIN}/second.xml`;
const ICON_FEED_URL = `${FIXTURE_ORIGIN}/feed-icon.xml`;
const ICON_2_FEED_URL = `${FIXTURE_ORIGIN}/feed-icon-2.xml`;
const ICON_2_URL = `${FIXTURE_ORIGIN}/icon-2.png`;
const WORDMARK_FEED_URL = "https://wordmark.test/feed-wordmark.xml";
const COVER_URL = `${FIXTURE_ORIGIN}/cover.png`;
const ICON_URL = `${FIXTURE_ORIGIN}/icon.png`;
const REMOTE_AVATAR_URL = "https://remote.test/avatar.png";
const CORS_AVATAR_URL = `${FIXTURE_ORIGIN}/cors-avatar.png`;
const SVG_AVATAR_URL = `${FIXTURE_ORIGIN}/avatar.svg`;
const HUGE_AVATAR_URL = `${FIXTURE_ORIGIN}/huge-avatar.png`;
const CUSTOM_ICON =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const YOUTUBE_FEED_URL =
  "https://www.youtube.com/feeds/videos.xml?channel_id=UCtest";
const YOUTUBE_ICON_URL =
  "https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png";
const FEED_XML = readFileSync(
  fileURLToPath(new URL("./fixtures/feed.xml", import.meta.url)),
  "utf8",
);
const ICON_XML = readFileSync(
  fileURLToPath(new URL("./fixtures/feed-icon.xml", import.meta.url)),
  "utf8",
);
const ICON_2_XML = readFileSync(
  fileURLToPath(new URL("./fixtures/feed-icon-2.xml", import.meta.url)),
  "utf8",
);
const WORDMARK_XML = readFileSync(
  fileURLToPath(new URL("./fixtures/feed-wordmark.xml", import.meta.url)),
  "utf8",
);
const YOUTUBE_XML = readFileSync(
  fileURLToPath(new URL("./fixtures/feed-youtube.xml", import.meta.url)),
  "utf8",
);
const COVER_PNG = fileURLToPath(
  new URL("./fixtures/cover.png", import.meta.url),
);
const ICON_PNG = fileURLToPath(new URL("./fixtures/icon.png", import.meta.url));
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const PROBE_URL = "https://example.com/";
const SECOND_PROBE_URL = "https://example.org/";
const CONTROL_URL = "https://api.github.com/zen";
const SLOW_URL = `${FIXTURE_ORIGIN}/slow.xml`;
// Requests the app expects to fail: the CORS probe and the blocked fixture.
const EXPECTED_BLOCKED = new Set([`${FIXTURE_ORIGIN}/blocked.xml`]);

interface Harness {
  blocked: string[];
  probes: string[];
}

async function installRoutes(
  page: Page,
  blocked: string[],
  probes: string[],
): Promise<void> {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());

    if (LOOPBACK_HOSTS.has(url.hostname)) {
      await route.continue();
      return;
    }

    if (url.origin === FIXTURE_ORIGIN) {
      if (url.pathname === "/feed.xml") {
        await route.fulfill({
          status: 200,
          contentType: "application/rss+xml",
          headers: { "access-control-allow-origin": "*" },
          body: FEED_XML,
        });
        return;
      }

      if (url.pathname === "/second.xml") {
        await route.fulfill({
          status: 200,
          contentType: "application/rss+xml",
          headers: { "access-control-allow-origin": "*" },
          body: FEED_XML,
        });
        return;
      }

      if (url.pathname === "/slow.xml") {
        await new Promise((resolve) => setTimeout(resolve, 800));
        await route.fulfill({
          status: 200,
          contentType: "application/rss+xml",
          headers: { "access-control-allow-origin": "*" },
          body: FEED_XML,
        });
        return;
      }

      if (url.pathname === "/cover.png") {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          headers: { "access-control-allow-origin": "*" },
          path: COVER_PNG,
        });
        return;
      }

      if (url.pathname === "/feed-icon.xml") {
        await route.fulfill({
          status: 200,
          contentType: "application/rss+xml",
          headers: { "access-control-allow-origin": "*" },
          body: ICON_XML,
        });
        return;
      }

      if (url.pathname === "/icon.png") {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          headers: { "access-control-allow-origin": "*" },
          path: ICON_PNG,
        });
        return;
      }

      if (url.pathname === "/feed-icon-2.xml") {
        await route.fulfill({
          status: 200,
          contentType: "application/rss+xml",
          headers: { "access-control-allow-origin": "*" },
          body: ICON_2_XML,
        });
        return;
      }

      if (url.pathname === "/icon-2.png") {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          headers: { "access-control-allow-origin": "*" },
          path: ICON_PNG,
        });
        return;
      }

      if (url.pathname === "/cors-avatar.png") {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          headers: { "access-control-allow-origin": "*" },
          path: ICON_PNG,
        });
        return;
      }

      if (url.pathname === "/huge-avatar.png") {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          headers: {
            "access-control-allow-origin": "*",
            "content-length": String(9 * 1024 * 1024),
          },
          body: "x",
        });
        return;
      }

      if (url.pathname === "/avatar.svg") {
        await route.fulfill({
          status: 200,
          contentType: "image/svg+xml",
          headers: { "access-control-allow-origin": "*" },
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#f1d80a"/></svg>',
        });
        return;
      }

      // The main fixture has no icon; its favicon probe should fail.
      if (url.pathname === "/favicon.ico") {
        await route.fulfill({ status: 404, body: "" });
        return;
      }

      if (url.pathname === "/missing.png") {
        await route.fulfill({ status: 404, body: "" });
        return;
      }
    }

    if (url.origin === "https://wordmark.test") {
      if (url.pathname === "/feed-wordmark.xml") {
        await route.fulfill({
          status: 200,
          contentType: "application/rss+xml",
          headers: { "access-control-allow-origin": "*" },
          body: WORDMARK_XML,
        });
        return;
      }
      if (url.pathname === "/cover.png") {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          headers: { "access-control-allow-origin": "*" },
          path: COVER_PNG,
        });
        return;
      }
      if (url.pathname === "/favicon.ico") {
        await route.fulfill({ status: 404, body: "" });
        return;
      }
    }

    if (
      url.origin === "https://www.youtube.com" &&
      url.pathname === "/feeds/videos.xml"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/atom+xml",
        headers: { "access-control-allow-origin": "*" },
        body: YOUTUBE_XML,
      });
      return;
    }

    if (
      url.origin === "https://www.gstatic.com" &&
      url.pathname === "/youtube/img/branding/favicon/favicon_144x144_v2.png"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
        path: ICON_PNG,
      });
      return;
    }

    // The probe is an image request; the compression fetch is not. Fail the
    // fetch so the URL fallback is exercised without relying on CORS headers.
    if (
      url.origin === "https://remote.test" &&
      url.pathname === "/avatar.png"
    ) {
      const headers = route.request().headers();
      const isImage =
        headers["sec-fetch-dest"] === "image" ||
        (headers.accept ?? "").startsWith("image/");
      if (isImage) {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          path: ICON_PNG,
        });
      } else {
        await route.fulfill({ status: 500, body: "" });
      }
      return;
    }

    if (
      url.href === PROBE_URL ||
      url.href === SECOND_PROBE_URL ||
      url.href === CONTROL_URL
    ) {
      probes.push(url.href);
      if (url.href === CONTROL_URL) {
        await route.fulfill({
          status: 200,
          contentType: "text/plain",
          headers: { "access-control-allow-origin": "*" },
          body: "ok",
        });
      } else {
        await route.abort("failed");
      }
      return;
    }

    // Playwright fulfills bypass CORS, so abort what should be blocked.
    if (EXPECTED_BLOCKED.has(url.href)) {
      await route.abort("failed");
      return;
    }

    blocked.push(url.href);
    await route.abort("blockedbyclient");
  });
}

const test = base.extend<Harness>({
  probes: [
    async ({}, use) => {
      await use([]);
    },
    { auto: true },
  ],
  // Catch every request so an unexpected external host fails the test instead
  // of reaching the network. Loopback stays with the preview server; the feed
  // and its image come from committed fixtures.
  blocked: [
    async ({ page, probes }, use) => {
      const blocked: string[] = [];
      await installRoutes(page, blocked, probes);

      await use(blocked);

      expect(blocked, "the harness must not reach the network").toEqual([]);
    },
    { auto: true },
  ],
});

async function openBoard(page: Page): Promise<void> {
  await page.goto("/");
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.fill("#ik-feed-url", FEED_URL);
  await page.getByRole("button", { name: "Add feed" }).click();
  await expect(page.locator(".ik-source-card__meta")).toContainText("posts", {
    timeout: 15_000,
  });
  await page.locator('ui-tabs-tab[value="board"] button').click();
  await expect(page.locator("ik-card")).toHaveCount(8, { timeout: 10_000 });
  await expect
    .poll(
      () =>
        page.evaluate((coverUrl) => {
          const image = document
            .querySelector("ik-card")
            ?.querySelector<HTMLImageElement>(".ik-card__image");
          return image?.complete && image.currentSrc === coverUrl
            ? image.naturalWidth
            : 0;
        }, COVER_URL),
      { message: "the first card should decode the routed cover image" },
    )
    .toBeGreaterThan(0);
  await boardUpdate(page);
}

async function startNameEdit(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Edit display name" }).click();
}

async function settleFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

async function boardUpdate(page: Page): Promise<void> {
  await page.evaluate(async () => {
    interface Updatable {
      updateComplete: Promise<unknown>;
    }
    const frame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const app = document.querySelector("ik-app");
    const board = document.querySelector("ik-board");
    if (!app || !board) throw new Error("the app or board is missing");

    const appEl = app as unknown as Updatable;
    const boardEl = board as unknown as Updatable;

    await appEl.updateComplete;
    await boardEl.updateComplete; // commits the new article list
    await frame(); // IkBoard.layout() computes the masonry columns
    await boardEl.updateComplete; // commits those columns
    await frame(); // settles the block positions before a measurement
  });
}

async function chooseScope(page: Page, label: string): Promise<void> {
  await page.locator(".ik-filter__button").click();
  const option = page
    .locator(".ik-filter__scope button")
    .filter({ hasText: label })
    .first();
  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "true");
  await boardUpdate(page);
}

async function closePost(page: Page): Promise<void> {
  await page.locator(".ik-post__close").click();
  await expect(page.locator(".ik-post")).toBeHidden({ timeout: 5_000 });
}

function cardById(page: Page, id: string) {
  return page
    .locator("ik-card")
    .filter({ has: page.locator(`.ik-card[data-article-id="${id}"]`) });
}

async function articleIdOf(page: Page, host = "first"): Promise<string> {
  const id = await page
    .locator("ik-card")
    .first()
    .locator(".ik-card")
    .getAttribute("data-article-id");
  if (!id) throw new Error(`the ${host} card has no article id`);
  return id;
}

async function focusedCardId(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const active = document.activeElement;
    const host = active?.closest("ik-card");
    return (
      host?.querySelector(".ik-card")?.getAttribute("data-article-id") ?? null
    );
  });
}

test("#13 opens a History post once and records one reading write", async ({
  page,
}) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await closePost(page);

  await page.locator('ui-tabs-tab[value="history"] button').click();
  await expect(page.locator(".ik-history-row")).toHaveCount(1);

  await page.evaluate(() => {
    const app = document.querySelector("ik-app");
    const dialog = customElements.get("ik-post-dialog");
    if (!app) throw new Error("ik-app is missing");
    if (!dialog) throw new Error("ik-post-dialog is not defined");

    const counters = { opens: 0, marked: 0, persisted: 0 };
    (window as unknown as { __counts: typeof counters }).__counts = counters;

    const wrap = (
      target: object,
      name: string,
      key: keyof typeof counters,
    ): void => {
      const original = (target as Record<string, unknown>)[name];
      if (typeof original !== "function") {
        throw new Error(`${name} is not callable`);
      }
      (target as Record<string, unknown>)[name] = function (
        this: unknown,
        ...args: unknown[]
      ) {
        counters[key] += 1;
        return original.apply(this, args);
      };
    };

    wrap(dialog.prototype, "open", "opens");
    wrap(app, "markOpened", "marked");
    wrap(app, "persistReading", "persisted");
  });

  await page.locator(".ik-history-row").first().click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await settleFrames(page);

  const counts = await page.evaluate(
    () => (window as unknown as { __counts: unknown }).__counts,
  );
  expect(counts).toEqual({ opens: 1, marked: 1, persisted: 1 });
});

test("#14 keeps the opened Unread card mounted and focused", async ({
  page,
}) => {
  await openBoard(page);
  await chooseScope(page, "Unread");

  const before = await page.locator("ik-card").count();
  const id = await articleIdOf(page);
  const card = cardById(page, id);
  await expect(card).toHaveCount(1);

  await card.locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await expect(page.locator("ik-card")).toHaveCount(before);
  await expect(
    page.locator(`.ik-card[data-article-id="${id}"]`),
  ).toHaveAttribute("data-read", "true");

  await closePost(page);
  await expect(card).toHaveCount(1);
  await expect.poll(() => focusedCardId(page)).toBe(id);

  await chooseScope(page, "All");
  await chooseScope(page, "Unread");
  await expect(card).toHaveCount(0);
  await expect(page.locator("ik-card")).toHaveCount(before - 1);
});

test("#14 retains the opened card through a refresh", async ({ page }) => {
  await openBoard(page);
  await chooseScope(page, "Unread");

  const before = await page.locator("ik-card").count();
  const id = await articleIdOf(page);
  const card = cardById(page, id);
  await expect(card).toHaveCount(1);

  await card.locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  const beforeBox = await card.boundingBox();
  expect(beforeBox).not.toBeNull();

  const state = await page.evaluate((articleId) => {
    const app = document.querySelector("ik-app") as unknown as {
      articles: Array<{ id: string; feedId: string }>;
      cache: Record<string, Array<{ id: string }>>;
      graceClearPending: boolean;
      syncArticlesFromState: () => void;
    };
    const article = app.articles.find((item) => item.id === articleId);
    if (!article) throw new Error("opened article is missing");
    app.cache[article.feedId] = app.cache[article.feedId].filter(
      (item) => item.id !== articleId,
    );
    app.syncArticlesFromState();
    return {
      pending: app.graceClearPending,
      retained: app.articles.some((item) => item.id === articleId),
    };
  }, id);

  expect(state).toEqual({ pending: true, retained: true });
  await boardUpdate(page);

  const afterBox = await card.boundingBox();
  expect(afterBox).not.toBeNull();
  expect(Math.abs((afterBox?.x ?? 0) - (beforeBox?.x ?? 0))).toBeLessThan(1);
  expect(Math.abs((afterBox?.y ?? 0) - (beforeBox?.y ?? 0))).toBeLessThan(1);
  expect(
    Math.abs((afterBox?.width ?? 0) - (beforeBox?.width ?? 0)),
  ).toBeLessThan(1);
  expect(
    Math.abs((afterBox?.height ?? 0) - (beforeBox?.height ?? 0)),
  ).toBeLessThan(1);
  await expect(card).toHaveCount(1);
  await expect(page.locator("ik-card")).toHaveCount(before);

  await closePost(page);
  await expect(card).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.activeElement?.classList.contains("ik-filter__button") ??
          false,
      ),
    )
    .toBe(true);
});

test("#15 opens and closes the post and Proxy dialogs", async ({ page }) => {
  await openBoard(page);

  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await closePost(page);

  await page.locator(".ik-profile").click();
  await expect(page.locator(".ik-proxy")).toBeVisible();
  await expect(page.locator(".ik-proxy__build-version")).toHaveText(
    /^v\d+\.\d+\.\d+$/,
  );
  await expect(page.locator(".ik-proxy__build-link")).toHaveAttribute(
    "href",
    "https://github.com/AlbertTheGr8r/inter-knot-board",
  );
  await page.getByRole("button", { name: "Close Proxy menu" }).click();
  await expect(page.locator(".ik-proxy")).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.activeElement?.classList.contains("ik-profile") ?? false,
      ),
    )
    .toBe(true);
});

test("feed status uses the persistent live regions", async ({ page }) => {
  await page.goto("/");

  const status = page.locator("ik-app > .ik-live--status");
  const alert = page.locator("ik-app > .ik-live--alert");

  await expect(status).toHaveAttribute("role", "status");
  await expect(status).toHaveAttribute("aria-live", "polite");
  await expect(status).toHaveAttribute("aria-atomic", "true");
  await expect(alert).toHaveAttribute("role", "alert");
  await expect(alert).toHaveAttribute("aria-live", "assertive");
  await expect(alert).toHaveAttribute("aria-atomic", "true");

  await page.evaluate(() => {
    const statusEl = document.querySelector("ik-app > .ik-live--status");
    const alertEl = document.querySelector("ik-app > .ik-live--alert");
    (
      window as unknown as {
        __live?: { status: Element | null; alert: Element | null };
      }
    ).__live = { status: statusEl, alert: alertEl };
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.fill("#ik-feed-url", "not a url");
  await page.getByRole("button", { name: "Add feed" }).click();

  await expect(alert).toHaveText("Enter a valid http(s) feed URL.");
  await expect(page.locator("#ik-feed-url")).toHaveValue("not a url");

  expect(
    await page.evaluate(() => {
      const refs = (
        window as unknown as {
          __live?: { status: Element | null; alert: Element | null };
        }
      ).__live;
      return (
        document.querySelector("ik-app > .ik-live--status") === refs?.status &&
        document.querySelector("ik-app > .ik-live--alert") === refs?.alert
      );
    }),
  ).toBe(true);
});

test("read state updates immediately", async ({ page }) => {
  await openBoard(page);

  const id = await articleIdOf(page);
  const card = cardById(page, id);

  await card.locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await expect(
    page.locator(`.ik-card[data-article-id="${id}"]`),
  ).toHaveAttribute("data-read", "true");

  await closePost(page);
  await expect(
    page.locator(`.ik-card[data-article-id="${id}"]`),
  ).toHaveAttribute("data-read", "true");
});

test("guides a blocked feed with a per-site unblocker", async ({ page }) => {
  await openBoard(page);
  await page.locator('ui-tabs-tab[value="sources"] button').click();

  await expect(page.locator(".ik-source-cors")).toContainText(
    "Sites like YouTube",
  );

  await page.fill("#ik-feed-url", "https://fixtures.test/blocked.xml");
  await page.getByRole("button", { name: "Add feed" }).click();

  await expect(page.locator(".ik-source-card__error").last()).toContainText(
    "cors",
  );
  await expect(page.locator(".ik-source-card__cors").last()).toContainText(
    "CORS unblocker",
  );
});

test("announces repeated status and keeps aria-busy", async ({ page }) => {
  await openBoard(page);
  await page.locator('ui-tabs-tab[value="sources"] button').click();

  await page.fill("#ik-feed-url", "not a url");
  const add = page.getByRole("button", { name: "Add feed" });
  await add.click();
  await add.click();

  await expect(page.locator("ik-app > .ik-live--alert")).toHaveText(
    "Enter a valid http(s) feed URL.",
  );

  await page.fill("#ik-feed-url", SLOW_URL);
  await add.click();

  const refresh = page.locator("ik-topbar .ik-refresh");
  await expect(refresh).toHaveAttribute("aria-busy", "true");
  await expect(refresh).toHaveAttribute("aria-busy", "false", {
    timeout: 10_000,
  });
});

test("guards a dirty Journal draft in the browser", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();

  await page.getByRole("button", { name: "Write to Journal" }).click();
  const textarea = page.locator("#ik-journal-entry");
  await textarea.fill("half-written");
  await textarea.press("Escape");

  const keep = page.getByRole("button", { name: "Keep editing" });
  await expect(keep).toBeVisible();
  await expect(page.locator(".ik-post")).toBeVisible();

  await keep.click();
  await expect(keep).toBeHidden();
  await expect(textarea).toBeFocused();
  await expect(textarea).toHaveValue("half-written");

  await page.locator(".ik-post__close").click();
  await expect(keep).toBeVisible();
  await keep.click();

  await page.mouse.click(5, 5);
  await expect(keep).toBeVisible();

  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.locator(".ik-post")).toBeHidden();
});

test("read state survives a close and reopen", async ({ page, context }) => {
  await openBoard(page);
  const id = await articleIdOf(page);

  await cardById(page, id).locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await closePost(page);
  await page.close();

  const reopened = await context.newPage();
  const blocked: string[] = [];
  const probes: string[] = [];
  await installRoutes(reopened, blocked, probes);
  await reopened.goto("/");

  await expect(
    reopened.locator(`.ik-card[data-article-id="${id}"]`),
  ).toHaveAttribute("data-read", "true");
  expect(blocked).toEqual([]);
  await reopened.close();
});

test("keeps a pending Journal save non-dismissible", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();

  await page.getByRole("button", { name: "Write to Journal" }).click();
  await page.locator("#ik-journal-entry").fill("pending note");

  await page.evaluate(() => {
    const app = document.querySelector("ik-app") as unknown as {
      requestJournalWrite: () => Promise<void>;
    };
    const original = app.requestJournalWrite.bind(app);
    let release: (() => void) | undefined;
    app.requestJournalWrite = () =>
      new Promise<void>((resolve) => {
        release = () => resolve(original());
      });
    (
      window as unknown as { __releaseJournalWrite?: () => void }
    ).__releaseJournalWrite = () => release?.();
  });

  await page.getByRole("button", { name: "Add note" }).click();

  const close = page.locator(".ik-post__close");
  await expect(close).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Keep editing" })).toBeHidden();
  await expect(page.locator(".ik-post")).toBeVisible();

  await page.evaluate(() =>
    (
      window as unknown as { __releaseJournalWrite?: () => void }
    ).__releaseJournalWrite?.(),
  );

  await expect(page.locator(".ik-post__rail-item")).toHaveCount(1);
});

test("does not restore a discarded draft", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await page.getByRole("button", { name: "Write to Journal" }).click();
  await page.locator("#ik-journal-entry").fill("discard me");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.locator(".ik-post")).toBeHidden();

  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await page.getByRole("button", { name: "Write to Journal" }).click();

  await expect(page.locator("#ik-journal-entry")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Keep editing" })).toBeHidden();
});

test("recovers a failed Journal add", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await page.getByRole("button", { name: "Write to Journal" }).click();
  await page.locator("#ik-journal-entry").fill("retry me");

  await page.evaluate(() => {
    type PutFn = (this: IDBObjectStore, ...args: unknown[]) => IDBRequest;
    const original = IDBObjectStore.prototype.put as unknown as PutFn;
    let fail = true;
    (IDBObjectStore.prototype as unknown as { put: PutFn }).put = function (
      this: IDBObjectStore,
      ...args: unknown[]
    ) {
      if (fail) {
        fail = false;
        throw new DOMException("quota", "QuotaExceededError");
      }
      return original.apply(this, args);
    };
  });

  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator(".ik-post__composer-error")).toContainText(
    "Not saved",
  );
  await expect(page.locator("#ik-journal-entry")).toHaveValue("retry me");

  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".ik-post__rail-item")).toHaveCount(1);
});

test("recovers a failed Journal delete", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await page.getByRole("button", { name: "Write to Journal" }).click();
  await page.locator("#ik-journal-entry").fill("delete me");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator(".ik-post__rail-item")).toHaveCount(1);

  await page.evaluate(() => {
    type PutFn = (this: IDBObjectStore, ...args: unknown[]) => IDBRequest;
    const original = IDBObjectStore.prototype.put as unknown as PutFn;
    let fail = true;
    (IDBObjectStore.prototype as unknown as { put: PutFn }).put = function (
      this: IDBObjectStore,
      ...args: unknown[]
    ) {
      if (fail) {
        fail = false;
        throw new DOMException("quota", "QuotaExceededError");
      }
      return original.apply(this, args);
    };
  });

  await page.locator("[data-ask-delete]").click();
  await page.locator("[data-confirm-delete]").click();
  await expect(page.locator("[data-retry-delete]")).toBeVisible();

  await page.locator("[data-retry-delete]").click();
  await expect(page.locator(".ik-post__rail-item")).toHaveCount(0);
});

test("announces add success from the status region", async ({ page }) => {
  await page.goto("/");
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.fill("#ik-feed-url", FEED_URL);
  await page.getByRole("button", { name: "Add feed" }).click();

  await expect(page.locator("ik-app > .ik-live--status")).toHaveText(
    "Feed added.",
  );
});

test("announces import results and failures", async ({ page }) => {
  await openBoard(page);
  await page.locator('ui-tabs-tab[value="sources"] button').click();

  const opml = `<?xml version="1.0" encoding="UTF-8"?>
    <opml version="2.0"><body>
      <outline text="Second" type="rss" xmlUrl="https://fixtures.test/second.xml" />
    </body></opml>`;
  await page.setInputFiles("#ik-opml-input", {
    name: "feeds.opml",
    mimeType: "text/xml",
    buffer: Buffer.from(opml),
  });

  await expect(page.locator("ik-app > .ik-live--status")).toHaveText(
    "1 imported · 1 loaded",
  );

  await page.setInputFiles("#ik-opml-input", {
    name: "bad.opml",
    mimeType: "text/xml",
    buffer: Buffer.from("not opml"),
  });
  await expect(page.locator("ik-app > .ik-live--alert")).toContainText(
    "The OPML file is not valid XML.",
  );
});

test("announces refresh results from the Board", async ({ page }) => {
  await openBoard(page);
  await page.locator('ui-tabs-tab[value="board"] button').click();

  await page.locator("ik-topbar .ik-refresh").click();
  await expect(page.locator("ik-app > .ik-live--status")).toHaveText(
    "Refreshed 1 feed.",
  );

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.fill("#ik-feed-url", "https://fixtures.test/blocked.xml");
  await page.getByRole("button", { name: "Add feed" }).click();
  await expect(page.locator(".ik-source-card__error").last()).toContainText(
    "cors",
  );

  await page.locator('ui-tabs-tab[value="board"] button').click();
  await page.locator("ik-topbar .ik-refresh").click();
  await expect(page.locator("ik-app > .ik-live--alert")).toHaveText(
    "Refreshed 2 feeds; 1 failed.",
  );
});

test("probes only when Sources opens", async ({ page, probes }) => {
  await page.goto("/");
  await expect(page.locator("ik-topbar")).toBeVisible();
  await page.waitForTimeout(300);
  expect(probes).toEqual([]);

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect.poll(() => probes.length).toBe(3);
  expect(probes.filter((href) => href === PROBE_URL)).toHaveLength(1);
  expect(probes.filter((href) => href === SECOND_PROBE_URL)).toHaveLength(1);
  expect(probes.filter((href) => href === CONTROL_URL)).toHaveLength(1);
  const count = probes.length;

  await page.locator('ui-tabs-tab[value="board"] button').click();
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.waitForTimeout(300);
  expect(probes.length).toBe(count);
});

test("keeps a pending Journal delete non-dismissible", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await page.getByRole("button", { name: "Write to Journal" }).click();
  await page.locator("#ik-journal-entry").fill("delete pending");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator(".ik-post__rail-item")).toHaveCount(1);

  await page.evaluate(() => {
    const app = document.querySelector("ik-app") as unknown as {
      requestJournalWrite: () => Promise<void>;
    };
    const original = app.requestJournalWrite.bind(app);
    let release: (() => void) | undefined;
    app.requestJournalWrite = () =>
      new Promise<void>((resolve) => {
        release = () => resolve(original());
      });
    (
      window as unknown as { __releaseJournalWrite?: () => void }
    ).__releaseJournalWrite = () => release?.();
  });

  await page.locator("[data-ask-delete]").click();
  await page.locator("[data-confirm-delete]").click();

  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(page.locator(".ik-post")).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep editing" })).toBeHidden();

  await page.evaluate(() =>
    (
      window as unknown as { __releaseJournalWrite?: () => void }
    ).__releaseJournalWrite?.(),
  );
  await expect(page.locator(".ik-post__rail-item")).toHaveCount(0);
});

test("announces a refresh that overlaps an add", async ({ page }) => {
  await openBoard(page);
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.fill("#ik-feed-url", SLOW_URL);
  await page.getByRole("button", { name: "Add feed" }).click();
  await expect(page.locator("ik-app > .ik-live--status")).toHaveText(
    "Feed added.",
  );

  await page.locator('ui-tabs-tab[value="board"] button').click();
  await page.locator("ik-topbar .ik-refresh").click();

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.fill("#ik-feed-url", "not a url");
  await page.getByRole("button", { name: "Add feed" }).click();

  await expect(page.locator("ik-app > .ik-live--status")).toHaveText(
    "Refreshed 2 feeds.",
    { timeout: 5000 },
  );
});

test("post images fit the column width", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await expect(page.locator(".ik-post__image")).toBeVisible();

  const box = await page.evaluate(() => {
    const image = document.querySelector<HTMLImageElement>(".ik-post__image");
    const pane = document.querySelector<HTMLElement>(".ik-post__media-scroll");
    if (!image || !pane) return null;
    const imageBox = image.getBoundingClientRect();
    const paneBox = pane.getBoundingClientRect();
    return {
      rendered: imageBox.width / imageBox.height,
      natural: image.naturalWidth / image.naturalHeight,
      widthDelta: Math.abs(imageBox.width - paneBox.width),
      centerDelta: Math.abs(
        imageBox.top - paneBox.top - (paneBox.height - imageBox.height) / 2,
      ),
    };
  });

  expect(box).not.toBeNull();
  expect(box!.widthDelta).toBeLessThan(1);
  expect(Math.abs(box!.rendered - box!.natural)).toBeLessThan(0.01);
  expect(box!.centerDelta).toBeLessThan(1);
  await expect(page.locator(".ik-post__media-arrow.is-down")).toBeHidden();
});

test("keeps the square top-right post corner", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();

  const radii = await page.evaluate(() => {
    const dialog = document.querySelector('[data-slot="dialog-content"]');
    const post = document.querySelector(".ik-post");
    return {
      dialog: dialog ? getComputedStyle(dialog).borderTopRightRadius : "",
      post: post ? getComputedStyle(post).borderTopRightRadius : "",
    };
  });

  expect(radii.dialog).toBe("0px");
  expect(radii.post).toBe("0px");
});

async function addSingleFeed(page: Page, url: string): Promise<void> {
  await page.goto("/");
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.fill("#ik-feed-url", url);
  await page.getByRole("button", { name: "Add feed" }).click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1, {
    timeout: 15_000,
  });
  await expect(page.locator(".ik-source-card__meta")).toContainText("post", {
    timeout: 15_000,
  });
}

async function chooseCustomSourceAvatar(page: Page): Promise<void> {
  await page.locator(".ik-source-card__avatar").click();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
}

test("uses a declared feed icon for sources, cards, and the post", async ({
  page,
}) => {
  await addSingleFeed(page, ICON_FEED_URL);

  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", ICON_URL);
  await expect(
    page.locator(".ik-source-card__avatar ui-avatar-fallback"),
  ).toBeHidden();

  await page.locator('ui-tabs-tab[value="board"] button').click();
  await expect(page.locator("ik-card")).toHaveCount(1);
  await expect(
    page.locator("ik-card .ik-avatar--card .ik-avatar__image"),
  ).toHaveAttribute("src", ICON_URL);

  await page.locator("ik-card .ik-card").click();
  await expect(page.locator(".ik-post__bar .ik-avatar__image")).toHaveAttribute(
    "src",
    ICON_URL,
  );
});

async function seedStoredFeed(
  page: Page,
  feed: Record<string, unknown>,
): Promise<void> {
  await page.goto("/");
  await page.evaluate(async (value) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("inter-knot-board");
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("feeds")) {
          request.result.createObjectStore("feeds");
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("feeds", "readwrite");
        transaction.objectStore("feeds").put([value], "ik.feeds.v1");
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      };
    });
  }, feed);
  await page.reload();
}

test("uses YouTube's high-resolution platform icon", async ({ page }) => {
  await addSingleFeed(page, YOUTUBE_FEED_URL);

  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", YOUTUBE_ICON_URL);

  await page.locator('ui-tabs-tab[value="board"] button').click();
  await expect(page.locator("ik-card")).toHaveCount(1);
  await expect(
    page.locator("ik-card .ik-avatar--card .ik-avatar__image"),
  ).toHaveAttribute("src", YOUTUBE_ICON_URL);
});

test("resets a stale YouTube source icon to the 144px mark", async ({
  page,
}) => {
  await seedStoredFeed(page, {
    id: "fyoutube",
    url: YOUTUBE_FEED_URL,
    title: "YouTube Test Channel",
    siteUrl: "https://www.youtube.com/channel/UCtest",
    color: "#f1d80a",
    addedAt: new Date().toISOString(),
    lastFetchedAt: new Date().toISOString(),
    lastCheckedAt: new Date().toISOString(),
    icon: ICON_URL,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", ICON_URL);

  await page.locator(".ik-source-card__avatar").click();
  const reset = page.getByRole("button", { name: "Reset to feed icon" });
  await expect(reset).toBeEnabled();
  await reset.click();

  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", YOUTUBE_ICON_URL, { timeout: 15_000 });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              feeds?: Array<{ iconVersion?: number }>;
            } | null
          )?.feeds?.[0]?.iconVersion,
      ),
    )
    .toBe(1);

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeDisabled();
});

test("keeps Reset available when a refresh finds no icon", async ({ page }) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "fnoicon",
    url: FEED_URL,
    title: "Release Smoke Feed",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    iconVersion: 0,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);
  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByRole("button", { name: "Refresh feeds" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              busyIds?: string[];
            } | null
          )?.busyIds?.length ?? 0,
      ),
    )
    .toBe(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              iconJobs?: { size: number };
            } | null
          )?.iconJobs?.size ?? 0,
      ),
    )
    .toBe(0);

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              feeds?: Array<{ iconVersion?: number }>;
            } | null
          )?.feeds?.[0]?.iconVersion,
      ),
    )
    .toBe(0);
});

test("records the icon version when a refresh finds an icon", async ({
  page,
}) => {
  await addSingleFeed(page, ICON_FEED_URL);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              feeds?: Array<{ iconVersion?: number }>;
            } | null
          )?.feeds?.[0]?.iconVersion,
      ),
    )
    .toBe(1);

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeDisabled();
});

test("does not rediscover the icon while a custom avatar is set", async ({
  page,
}) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "fcustom",
    url: ICON_FEED_URL,
    title: "Icon Feed",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    icon: ICON_URL,
    iconVersion: 0,
    customIcon: CUSTOM_ICON,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);

  await page.getByRole("button", { name: "Refresh feeds" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              busyIds?: string[];
              iconJobs?: { size: number };
            } | null
          )?.busyIds?.length ?? 0,
      ),
    )
    .toBe(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              iconJobs?: { size: number };
            } | null
          )?.iconJobs?.size ?? 0,
      ),
    )
    .toBe(0);

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              feeds?: Array<{ iconVersion?: number }>;
            } | null
          )?.feeds?.[0]?.iconVersion,
      ),
    )
    .toBe(0);

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
});

test("recovers from a stored icon that stops rendering", async ({ page }) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "fbroken",
    url: FEED_URL,
    title: "Release Smoke Feed",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    icon: `${FIXTURE_ORIGIN}/missing.png`,
    iconVersion: 1,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);
  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByRole("button", { name: "Refresh feeds" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              busyIds?: string[];
            } | null
          )?.busyIds?.length ?? 0,
      ),
    )
    .toBe(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              iconJobs?: { size: number };
            } | null
          )?.iconJobs?.size ?? 0,
      ),
    )
    .toBe(0);

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  let withIcon = false;
  await page.route(FEED_URL, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/rss+xml",
      headers: { "access-control-allow-origin": "*" },
      body: withIcon ? ICON_XML : FEED_XML,
    });
  });
  withIcon = true;

  await page.locator(".ik-source-card__avatar").click();
  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", ICON_URL, { timeout: 15_000 });
});

test("retries reset after the feed adds artwork", async ({ page }) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "fnoicon2",
    url: FEED_URL,
    title: "Release Smoke Feed",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    iconVersion: 0,
  });

  let withIcon = false;
  await page.route(FEED_URL, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/rss+xml",
      headers: { "access-control-allow-origin": "*" },
      body: withIcon ? ICON_XML : FEED_XML,
    });
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);

  await page.getByRole("button", { name: "Refresh feeds" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              busyIds?: string[];
              iconJobs?: { size: number };
            } | null
          )?.busyIds?.length ?? 0,
      ),
    )
    .toBe(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              iconJobs?: { size: number };
            } | null
          )?.iconJobs?.size ?? 0,
      ),
    )
    .toBe(0);

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();

  withIcon = true;
  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", ICON_URL, { timeout: 15_000 });
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Release Smoke Feed icon refreshed.",
  );

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeDisabled();
});

test("rejects a wordmark feed icon and keeps initials", async ({ page }) => {
  const wordmarkProbe = page.waitForRequest("https://wordmark.test/cover.png");
  await addSingleFeed(page, WORDMARK_FEED_URL);
  await wordmarkProbe;

  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveCount(0);
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__initials"),
  ).toHaveText("WF");
  await expect(
    page.locator(".ik-source-card__avatar ui-avatar-fallback"),
  ).toBeVisible();
});

test("sets and persists a custom source avatar without a feed icon", async ({
  page,
}) => {
  await addSingleFeed(page, FEED_URL);
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveCount(0);

  await page.locator(".ik-source-card__avatar").hover();
  await expect(page.locator(".ik-source-card__avatar-pencil")).toHaveCSS(
    "opacity",
    "1",
  );
  await page.locator(".ik-source-card__avatar").click();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);

  await page.reload();
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);

  await page.locator(".ik-source-card__avatar").click();
  await page.getByRole("button", { name: "Reset to feed icon" }).click();

  // The fixture has no usable icon, so the custom avatar must survive.
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Release Smoke Feed has no usable feed icon; the current avatar was kept.",
  );

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
});

test("keeps a custom avatar when the reset fetch fails", async ({ page }) => {
  await addSingleFeed(page, ICON_FEED_URL);
  await chooseCustomSourceAvatar(page);

  await page.route(ICON_FEED_URL, (route) =>
    route.fulfill({ status: 500, body: "" }),
  );

  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(page.locator(".ik-live--alert")).toContainText(
    "Icon Feed icon could not refresh",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();

  await page.reload();
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
});

test("keeps an identical avatar re-applied during reset", async ({ page }) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "ficon2",
    url: ICON_2_FEED_URL,
    title: "Icon Feed Two",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    icon: ICON_URL,
    iconVersion: 1,
    customIcon: CUSTOM_ICON,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);

  await page.locator(".ik-source-card__avatar").click();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  const saved = await page.evaluate(
    () =>
      (
        document.querySelector("ik-app") as unknown as {
          feeds?: Array<{ customIcon?: string }>;
        } | null
      )?.feeds?.[0]?.customIcon,
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();

  let unblock: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route(ICON_2_URL, async (route) => {
    await Promise.race([
      gate,
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      path: ICON_PNG,
    });
  });

  await page.locator(".ik-source-card__avatar").click();
  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Refreshing Icon Feed Two icon…",
  );

  await page.evaluate(() => {
    const statuses: string[] = [];
    (window as unknown as { __ikStatuses?: string[] }).__ikStatuses = statuses;
    const region = document.querySelector(".ik-live--status");
    if (region) {
      new MutationObserver(() => {
        const text = region.textContent?.trim() ?? "";
        if (text) statuses.push(text);
      }).observe(region, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
  });

  await page.locator(".ik-source-card__avatar").click();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );

  unblock();

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as { __ikStatuses?: string[] }
          ).__ikStatuses?.includes(
            "Icon Feed Two icon reset was skipped because the avatar changed.",
          ) ?? false,
      ),
    )
    .toBe(true);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              feeds?: Array<{ customIcon?: string }>;
            } | null
          )?.feeds?.[0]?.customIcon,
      ),
    )
    .toBe(saved);
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
});

test("keeps a custom avatar when reset discovery fails", async ({ page }) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "fmissing",
    url: FEED_URL,
    title: "Release Smoke Feed",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    icon: `${FIXTURE_ORIGIN}/missing.png`,
    iconVersion: 1,
    customIcon: CUSTOM_ICON,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);
  await page.locator(".ik-source-card__avatar").click();
  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Release Smoke Feed has no usable feed icon; the current avatar was kept.",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\//);

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
});

test("replaces a custom avatar after delayed reset discovery", async ({
  page,
}) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "ficon2",
    url: ICON_2_FEED_URL,
    title: "Icon Feed Two",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    icon: ICON_URL,
    iconVersion: 1,
    customIcon: CUSTOM_ICON,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);

  let unblock: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route(ICON_2_URL, async (route) => {
    // Stay under probeImage's 4s timeout even if assertions stall.
    await Promise.race([
      gate,
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      path: ICON_PNG,
    });
  });

  await page.locator(".ik-source-card__avatar").click();
  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Refreshing Icon Feed Two icon…",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\//);

  unblock();

  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", ICON_2_URL, { timeout: 15_000 });
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Icon Feed Two icon refreshed.",
  );

  await page.locator(".ik-source-card__avatar").click();
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeDisabled();
});

test("keeps an avatar chosen while a reset is running", async ({ page }) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "ficon",
    url: ICON_FEED_URL,
    title: "Icon Feed",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    icon: ICON_URL,
    iconVersion: 1,
    customIcon: CUSTOM_ICON,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);

  let unblock: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route(ICON_URL, async (route) => {
    await Promise.race([
      gate,
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      path: ICON_PNG,
    });
  });

  await page.locator(".ik-source-card__avatar").click();
  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Refreshing Icon Feed icon…",
  );

  // Replace the avatar while discovery is still pending.
  await page.locator(".ik-source-card__avatar").click();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  const saved = await page.evaluate(
    () =>
      (
        document.querySelector("ik-app") as unknown as {
          feeds?: Array<{ customIcon?: string }>;
        } | null
      )?.feeds?.[0]?.customIcon,
  );
  expect(saved).toMatch(/^data:image\/webp/);

  unblock();

  await expect(page.locator(".ik-live--status")).toHaveText(
    "Icon Feed icon reset was skipped because the avatar changed.",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              feeds?: Array<{ customIcon?: string }>;
            } | null
          )?.feeds?.[0]?.customIcon,
      ),
    )
    .toBe(saved);
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
});

test("keeps an avatar chosen while a failing reset is running", async ({
  page,
}) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "ficon",
    url: ICON_FEED_URL,
    title: "Icon Feed",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    icon: ICON_URL,
    iconVersion: 1,
    customIcon: CUSTOM_ICON,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);

  let unblock: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route(ICON_FEED_URL, async (route) => {
    await Promise.race([
      gate,
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
    await route.fulfill({ status: 500, body: "" });
  });

  await page.locator(".ik-source-card__avatar").click();
  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Refreshing Icon Feed icon…",
  );

  // Replace the avatar while the refetch is still pending.
  await page.locator(".ik-source-card__avatar").click();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  const saved = await page.evaluate(
    () =>
      (
        document.querySelector("ik-app") as unknown as {
          feeds?: Array<{ customIcon?: string }>;
        } | null
      )?.feeds?.[0]?.customIcon,
  );
  expect(saved).toMatch(/^data:image\/webp/);
  const pending = await page.evaluate(() => {
    const app = document.querySelector("ik-app") as unknown as {
      busyIds?: string[];
      feeds?: Array<{ lastError?: unknown }>;
    } | null;
    return {
      busy: app?.busyIds?.includes("ficon") ?? false,
      failed: Boolean(app?.feeds?.[0]?.lastError),
    };
  });
  expect(pending).toEqual({ busy: true, failed: false });

  unblock();

  await expect(page.locator(".ik-live--alert")).toContainText(
    "Icon Feed icon could not refresh",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              feeds?: Array<{ customIcon?: string }>;
            } | null
          )?.feeds?.[0]?.customIcon,
      ),
    )
    .toBe(saved);
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
});

test("keeps an avatar chosen while a reset fetch succeeds", async ({
  page,
}) => {
  const now = new Date().toISOString();
  await seedStoredFeed(page, {
    id: "ficon",
    url: ICON_FEED_URL,
    title: "Icon Feed",
    siteUrl: FIXTURE_ORIGIN,
    color: "#f1d80a",
    addedAt: now,
    lastFetchedAt: now,
    lastCheckedAt: now,
    icon: ICON_URL,
    iconVersion: 1,
    customIcon: CUSTOM_ICON,
  });

  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card")).toHaveCount(1);

  let unblock: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route(ICON_FEED_URL, async (route) => {
    await Promise.race([
      gate,
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
    await route.fulfill({
      status: 200,
      contentType: "application/rss+xml",
      headers: { "access-control-allow-origin": "*" },
      body: ICON_XML,
    });
  });

  await page.locator(".ik-source-card__avatar").click();
  await page.getByRole("button", { name: "Reset to feed icon" }).click();
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Refreshing Icon Feed icon…",
  );

  // Replace the avatar during the refetch, before success is written.
  await page.locator(".ik-source-card__avatar").click();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  const saved = await page.evaluate(
    () =>
      (
        document.querySelector("ik-app") as unknown as {
          feeds?: Array<{ customIcon?: string }>;
        } | null
      )?.feeds?.[0]?.customIcon,
  );
  expect(saved).toMatch(/^data:image\/webp/);
  expect(
    await page.evaluate(() =>
      (
        document.querySelector("ik-app") as unknown as {
          busyIds?: string[];
        } | null
      )?.busyIds?.includes("ficon"),
    ),
  ).toBe(true);

  unblock();

  await expect(page.locator(".ik-live--status")).toHaveText(
    "Icon Feed icon reset was skipped because the avatar changed.",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            document.querySelector("ik-app") as unknown as {
              feeds?: Array<{ customIcon?: string }>;
            } | null
          )?.feeds?.[0]?.customIcon,
      ),
    )
    .toBe(saved);
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
  await expect(
    page.getByRole("button", { name: "Reset to feed icon" }),
  ).toBeEnabled();
});

test("compresses a CORS-enabled custom source avatar URL", async ({ page }) => {
  await addSingleFeed(page, FEED_URL);

  await page.locator(".ik-source-card__avatar").click();
  await page.fill('input[id^="ik-avatar-url-"]', ICON_URL);
  await page.getByRole("button", { name: "Use URL" }).click();

  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved locally.",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
});

test("fetches a CORS-enabled avatar once", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url() === CORS_AVATAR_URL) requests.push(request.url());
  });

  await addSingleFeed(page, FEED_URL);
  await page.locator(".ik-source-card__avatar").click();
  await page.fill('input[id^="ik-avatar-url-"]', CORS_AVATAR_URL);
  await page.getByRole("button", { name: "Use URL" }).click();

  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved locally.",
  );
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Custom avatar saved locally.",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
  expect(requests).toHaveLength(1);
});

test("keeps a renderable avatar link that cannot be re-encoded", async ({
  page,
}) => {
  await addSingleFeed(page, FEED_URL);
  await page.locator(".ik-source-card__avatar").click();
  await page.fill('input[id^="ik-avatar-url-"]', SVG_AVATAR_URL);
  await page.getByRole("button", { name: "Use URL" }).click();

  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", SVG_AVATAR_URL);
});

test("rejects an oversized avatar without probing it", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url() === HUGE_AVATAR_URL) requests.push(request.url());
  });

  await addSingleFeed(page, FEED_URL);
  await page.locator(".ik-source-card__avatar").click();
  await page.fill('input[id^="ik-avatar-url-"]', HUGE_AVATAR_URL);
  await page.getByRole("button", { name: "Use URL" }).click();

  await expect(page.locator(".ik-source-avatar__error")).toHaveText(
    "That image is too large. Choose one under 8 MB.",
  );
  await expect(page.locator('input[id^="ik-avatar-url-"]')).toBeFocused();
  expect(requests).toHaveLength(1);
});

test("keeps a source avatar URL when compression fails", async ({ page }) => {
  await addSingleFeed(page, FEED_URL);

  await page.locator(".ik-source-card__avatar").click();
  await page.fill('input[id^="ik-avatar-url-"]', REMOTE_AVATAR_URL);
  await page.getByRole("button", { name: "Use URL" }).click();

  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", REMOTE_AVATAR_URL);
});

test("reverts a source avatar when the feed write fails and retries", async ({
  page,
}) => {
  await addSingleFeed(page, FEED_URL);

  await page.evaluate(() => {
    const proto = IDBObjectStore.prototype as unknown as {
      put: (...args: unknown[]) => IDBRequest;
    };
    const original = proto.put;
    (window as unknown as { __ikFailFeedWrites?: boolean }).__ikFailFeedWrites =
      true;
    proto.put = function (
      this: IDBObjectStore,
      ...args: unknown[]
    ): IDBRequest {
      const flag = (window as unknown as { __ikFailFeedWrites?: boolean })
        .__ikFailFeedWrites;
      if (flag && this.name === "feeds") {
        throw new DOMException(
          "The quota has been exceeded.",
          "QuotaExceededError",
        );
      }
      return original.apply(this, args);
    };
  });

  await page.locator(".ik-source-card__avatar").click();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__error")).toContainText(
    "The quota has been exceeded.",
  );
  await expect(page.locator(".ik-live--alert")).toContainText(
    "The quota has been exceeded.",
  );
  await expect(page.locator(".ik-write-error")).toContainText(
    /Feed( and article)? data could not be saved\./,
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveCount(0);

  await page.evaluate(() => {
    (window as unknown as { __ikFailFeedWrites?: boolean }).__ikFailFeedWrites =
      false;
  });
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  await expect(
    page.locator(".ik-source-card__avatar .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
});

test("exposes avatar editor relationships and one live announcement", async ({
  page,
}) => {
  await addSingleFeed(page, FEED_URL);
  const trigger = page.locator(".ik-source-card__avatar");
  const feedId = await trigger.getAttribute("data-set-avatar");
  await expect(trigger).not.toHaveAttribute("aria-controls", /.+/);

  await trigger.click();
  await expect(trigger).toHaveAttribute(
    "aria-controls",
    `ik-source-avatar-${feedId}`,
  );
  const panel = page.locator(".ik-source-avatar");
  await expect(panel).toHaveAttribute("aria-busy", "false");
  await expect(panel).not.toHaveAttribute("aria-describedby", /.+/);

  const error = page.locator(".ik-source-avatar__error");
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not an image"),
  });
  await expect(error).toHaveText("Choose an image file.");
  await expect(error).not.toHaveAttribute("role");
  await expect(panel).toHaveAttribute(
    "aria-describedby",
    `ik-avatar-error-${feedId}`,
  );
  await expect(page.locator(".ik-live--alert")).toHaveText(
    "Choose an image file.",
  );
  await expect(page.locator('input[id^="ik-avatar-file-"]')).toBeFocused();

  await page.fill('input[id^="ik-avatar-url-"]', "not a url");
  await page.getByRole("button", { name: "Use URL" }).click();
  await expect(error).toHaveText("Enter a valid image URL.");
  await expect(panel).toHaveAttribute(
    "aria-describedby",
    `ik-avatar-error-${feedId}`,
  );
  await expect(page.locator(".ik-live--alert")).toHaveText(
    "Enter a valid image URL.",
  );
  await expect(page.locator('input[id^="ik-avatar-url-"]')).toBeFocused();

  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(trigger).not.toHaveAttribute("aria-controls", /.+/);
});

test.describe("coarse pointer avatar controls", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 800 } });

  test("keeps source avatar targets and inputs usable", async ({ page }) => {
    await addSingleFeed(page, FEED_URL);
    await expect(page.locator(".ik-source-card__avatar-pencil")).toHaveCSS(
      "opacity",
      "1",
    );

    const trigger = page.locator(".ik-source-card__avatar");
    expect((await trigger.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      44,
    );

    await trigger.click();
    const urlInput = page.locator('input[id^="ik-avatar-url-"]');
    await expect(urlInput).toHaveCSS("font-size", "16px");
    expect((await urlInput.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      44,
    );
    expect(
      (await page.locator(".ik-source-avatar__button").first().boundingBox())
        ?.height ?? 0,
    ).toBeGreaterThanOrEqual(44);
    expect(
      (await page.locator(".ik-source-card__action").first().boundingBox())
        ?.height ?? 0,
    ).toBeGreaterThanOrEqual(44);
  });

  test("keeps profile avatar targets and inputs usable", async ({ page }) => {
    await page.goto("/");
    await page.locator(".ik-profile").click();

    await expect(page.locator(".ik-proxy__name-edit")).toHaveCSS(
      "opacity",
      "1",
    );
    await expect(page.locator(".ik-proxy__avatar-pencil")).toHaveCSS(
      "opacity",
      "1",
    );
    await expect
      .poll(
        async () =>
          (await page.locator(".ik-proxy__name-edit").boundingBox())?.height ??
          0,
      )
      .toBeGreaterThanOrEqual(44);

    await page.locator(".ik-proxy__name-edit").click();
    const nameInput = page.locator(".ik-proxy__name-input");
    await expect
      .poll(async () => (await nameInput.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(44);
    const save = page.getByRole("button", { name: "Save" });
    await expect
      .poll(async () => (await save.boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual(44);
    await page.getByRole("button", { name: "Cancel" }).click();

    expect(
      (
        await page
          .getByRole("button", { name: "Close Proxy menu" })
          .boundingBox()
      )?.height ?? 0,
    ).toBeGreaterThanOrEqual(44);

    const avatarButton = page.locator(".ik-proxy__avatar-edit");
    // Wait out the dialog's opening scale before measuring targets.
    await expect
      .poll(async () => (await avatarButton.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(44);

    await avatarButton.click();
    const urlInput = page.locator("#ik-profile-photo-url");
    await expect(urlInput).toHaveCSS("font-size", "16px");
    await expect
      .poll(async () => (await urlInput.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(44);
  });
});

test("restores focus after source and profile avatar saves", async ({
  page,
}) => {
  await addSingleFeed(page, FEED_URL);
  const sourceClose = page.locator("[data-avatar-close]");
  await page.locator(".ik-source-card__avatar").click();

  await page.fill('input[id^="ik-avatar-url-"]', ICON_URL);
  await page.getByRole("button", { name: "Use URL" }).click();
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved locally.",
  );
  await expect(sourceClose).toBeFocused();

  await page.locator('input[id^="ik-avatar-file-"]').focus();
  await page.locator('input[id^="ik-avatar-file-"]').setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Custom avatar saved.",
  );
  await expect(sourceClose).toBeFocused();

  await page.goto("/");
  await page.locator(".ik-profile").click();
  await page.locator(".ik-proxy__avatar-edit").click();
  const photoClose = page.locator("[data-photo-close]");

  await page.fill("#ik-profile-photo-url", ICON_URL);
  await page.getByRole("button", { name: "Use URL" }).click();
  await expect(page.locator(".ik-proxy__photo-status")).toHaveText(
    "Photo saved locally.",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => document.activeElement?.hasAttribute("data-photo-close") ?? false,
      ),
    )
    .toBe(true);

  await page.locator("#ik-profile-photo").focus();
  await page.locator("#ik-profile-photo").setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-proxy__photo-status")).toHaveText(
    "Photo saved.",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => document.activeElement?.hasAttribute("data-photo-close") ?? false,
      ),
    )
    .toBe(true);
});

test.describe("narrow Proxy header", () => {
  test.use({ hasTouch: true });

  for (const width of [320, 360]) {
    test(`keeps Cancel clear of Close at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await page.locator(".ik-profile").click();
      await page.locator(".ik-proxy__name-edit").click();

      const cancel = page.getByRole("button", { name: "Cancel" });
      const close = page.getByRole("button", { name: "Close Proxy menu" });
      const cancelBox = await cancel.boundingBox();
      const closeBox = await close.boundingBox();
      expect(cancelBox).not.toBeNull();
      expect(closeBox).not.toBeNull();

      const overlap =
        cancelBox!.x < closeBox!.x + closeBox!.width &&
        closeBox!.x < cancelBox!.x + cancelBox!.width &&
        cancelBox!.y < closeBox!.y + closeBox!.height &&
        closeBox!.y < cancelBox!.y + cancelBox!.height;
      expect(overlap).toBe(false);

      const hit = await page.evaluate(
        ([x, y]) => {
          const element = document.elementFromPoint(x, y);
          return element?.closest("button")?.textContent?.trim() ?? "";
        },
        [
          cancelBox!.x + cancelBox!.width / 2,
          cancelBox!.y + cancelBox!.height / 2,
        ],
      );
      expect(hit).toBe("Cancel");
    });
  }
});

test.describe("narrow source cards", () => {
  test.use({ hasTouch: true });

  for (const width of [320, 360]) {
    test(`keeps actions and editor gutters at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await addSingleFeed(page, FEED_URL);

      const card = page.locator(".ik-source-card").first();
      const actions = page.locator(".ik-source-card__actions").first();
      const cardBox = await card.boundingBox();
      const actionsBox = await actions.boundingBox();
      expect(cardBox).not.toBeNull();
      expect(actionsBox).not.toBeNull();
      expect(actionsBox!.y).toBeLessThan(cardBox!.y + 60);

      await card.locator(".ik-source-card__avatar").click();
      const editor = page.locator(".ik-source-avatar");
      const editorBox = await editor.boundingBox();
      expect(editorBox).not.toBeNull();
      expect(editorBox!.x).toBeGreaterThanOrEqual(12);
      expect(editorBox!.x + editorBox!.width).toBeLessThanOrEqual(width - 12);

      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    });
  }
});

test("ignores a source avatar result after switching editors", async ({
  page,
}) => {
  await addSingleFeed(page, FEED_URL);
  await page.fill("#ik-feed-url", SECOND_FEED_URL);
  await page.getByRole("button", { name: "Add feed" }).click();
  await expect(page.locator(".ik-source-card")).toHaveCount(2, {
    timeout: 15_000,
  });

  let unblock: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route(REMOTE_AVATAR_URL, async (route) => {
    await gate;
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      path: ICON_PNG,
    });
  });

  await page.locator(".ik-source-card__avatar").nth(0).click();
  await page.fill('input[id^="ik-avatar-url-"]', REMOTE_AVATAR_URL);
  await page.getByRole("button", { name: "Use URL" }).click();
  await expect(page.locator(".ik-source-avatar")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect(page.locator(".ik-source-avatar__status")).toHaveText(
    "Working…",
  );

  // Switch editors before the first probe resolves.
  await page.locator(".ik-source-card__avatar").nth(1).click();
  unblock();
  await settleFrames(page);
  await settleFrames(page);

  await expect(page.locator(".ik-source-avatar__status")).toHaveCount(0);
  await expect(page.locator(".ik-source-avatar__error")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          document.querySelector("ik-app") as unknown as {
            feeds?: Array<{ customIcon?: string }>;
          } | null
        )?.feeds?.map((feed) => feed.customIcon ?? null),
      ),
    )
    .toEqual([null, null]);
});

test("ignores a photo result after closing Proxy", async ({ page }) => {
  await page.goto("/");
  await page.locator(".ik-profile").click();
  await page.locator(".ik-proxy__avatar-edit").click();

  let unblock: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route(REMOTE_AVATAR_URL, async (route) => {
    await gate;
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      path: ICON_PNG,
    });
  });

  await page.fill("#ik-profile-photo-url", REMOTE_AVATAR_URL);
  await page.getByRole("button", { name: "Use URL" }).click();
  await expect(page.locator(".ik-proxy__photo-status")).toHaveText("Working…");

  await page.getByRole("button", { name: "Close Proxy menu" }).click();
  await expect(page.locator(".ik-proxy")).toBeHidden();
  unblock();
  await settleFrames(page);
  await settleFrames(page);

  // Closing alone discards the pending photo; no write or avatar swap occurs.
  expect(
    await page.evaluate(
      () =>
        (
          JSON.parse(localStorage.getItem("ik.profile.v1") ?? "{}") as {
            avatar?: string;
          }
        ).avatar,
    ),
  ).toBeUndefined();
  await expect(page.locator(".ik-profile .ik-avatar__image")).toHaveCount(0);

  await page.locator(".ik-profile").click();
  await expect(page.locator(".ik-proxy")).toBeVisible();
});

test("edits the local name in place and the photo from the header avatar", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".ik-profile").click();
  await page.locator(".ik-proxy__name-line").hover();
  await expect(page.locator(".ik-proxy__name-edit")).toHaveCSS("opacity", "1");

  await startNameEdit(page);
  await page.fill(".ik-proxy__name-input", "Albert");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ik-profile__name")).toHaveText("Albert");
  await expect(page.locator(".ik-proxy__name-text")).toHaveText("Albert");
  await expect(page.locator(".ik-proxy__name-input")).toHaveCount(0);

  await page.locator(".ik-proxy__avatar-edit").click();
  await page.locator("#ik-profile-photo").setInputFiles(ICON_PNG);
  await expect(page.locator(".ik-proxy__photo-status")).toHaveText(
    "Photo saved.",
  );
  await expect(
    page.locator(".ik-proxy__head .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
  await expect(page.locator(".ik-profile .ik-avatar__image")).toHaveAttribute(
    "src",
    /^data:image\/webp/,
  );

  await page.reload();
  await expect(page.locator(".ik-profile__name")).toHaveText("Albert");
  await expect(page.locator(".ik-profile .ik-avatar__image")).toHaveCount(1);

  await page.locator(".ik-profile").click();
  await page.locator(".ik-proxy__avatar-edit").click();
  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.locator(".ik-proxy__photo-status")).toHaveText(
    "Photo removed.",
  );
  await expect(page.locator(".ik-proxy__head .ik-avatar__image")).toHaveCount(
    0,
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => document.activeElement?.hasAttribute("data-photo-close") ?? false,
      ),
    )
    .toBe(true);
});

test("saves and cancels the inline name from the header actions", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".ik-profile").click();

  await startNameEdit(page);
  await page.fill(".ik-proxy__name-input", "Temporary");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".ik-proxy__name-input")).toHaveCount(0);
  await expect(page.locator(".ik-proxy__identity h2")).toContainText("Proxy");
  await expect(page.locator(".ik-profile__name")).toHaveText("Proxy");

  await startNameEdit(page);
  await page.fill(".ik-proxy__name-input", "Albert");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".ik-proxy__name-input")).toHaveCount(0);
  await expect(page.locator(".ik-profile__name")).toHaveText("Albert");
  await expect(page.locator(".ik-live--status")).toHaveText(
    "Profile name updated.",
  );

  await page.reload();
  await expect(page.locator(".ik-profile__name")).toHaveText("Albert");
});

test("keeps the dialog title stable and restores name-edit focus", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".ik-profile").click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Proxy");

  await startNameEdit(page);
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Proxy");
  await expect(
    page.locator("ui-dialog-title .ik-proxy__name-input"),
  ).toHaveCount(0);

  await page.fill(".ik-proxy__name-input", "Albert");
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Proxy");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".ik-proxy__name-input")).toHaveCount(0);
  await expect(page.locator(".ik-proxy__name-edit")).toBeFocused();

  await startNameEdit(page);
  await page.fill(".ik-proxy__name-input", "Temporary");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".ik-proxy__name-edit")).toBeFocused();
  await expect(page.locator(".ik-proxy__name-text")).toHaveText("Albert");

  // The name itself remains a large edit target, not only the pencil.
  await page.locator(".ik-proxy__name-line").hover();
  await expect(page.locator(".ik-proxy__name-text")).toHaveCSS(
    "color",
    "rgb(241, 216, 10)",
  );
  await page.locator(".ik-proxy__name-edit").focus();
  await expect(page.locator(".ik-proxy__name-text")).toHaveCSS(
    "color",
    "rgb(241, 216, 10)",
  );

  await page.locator(".ik-proxy__name-text").click();
  await expect(page.locator(".ik-proxy__name-input")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
});

test("blocks accidental dismissal of dirty profile drafts", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".ik-profile").click();
  await startNameEdit(page);
  await page.fill(".ik-proxy__name-input", "Draft name");

  await page.keyboard.press("Escape");
  await expect(page.locator(".ik-proxy__name-input")).toBeVisible();
  await expect(page.locator(".ik-proxy__name-guard")).toHaveText(
    "Save or cancel the name before closing.",
  );

  await page.mouse.click(4, 4);
  await expect(page.locator(".ik-proxy")).toBeVisible();
  await expect(page.locator(".ik-proxy__name-guard")).toHaveText(
    "Save or cancel the name before closing.",
  );

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".ik-proxy__name-edit")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ik-proxy")).toBeHidden();

  await page.locator(".ik-profile").click();
  await expect(page.locator(".ik-proxy__name-input")).toHaveCount(0);
  await expect(page.locator(".ik-proxy__name-guard")).toHaveCount(0);
  await page.locator(".ik-proxy__avatar-edit").click();
  await page.fill("#ik-profile-photo-url", "https://example.com/photo.png");
  await page.keyboard.press("Escape");
  await expect(page.locator(".ik-proxy")).toBeVisible();
  await expect(page.locator(".ik-proxy__photo-error")).toHaveText(
    "Save or clear the photo URL before closing.",
  );
  await page.getByRole("button", { name: "Close Proxy menu" }).click();
  await expect(page.locator(".ik-proxy")).toBeHidden();
});

test("keeps a failed name save in the editor with its error", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".ik-profile").click();
  await startNameEdit(page);
  await page.fill(".ik-proxy__name-input", "Albert");

  await page.evaluate(() => {
    const proto = Storage.prototype;
    const original = proto.setItem;
    proto.setItem = function (key: string, value: string): void {
      if (key === "ik.profile.v1") {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      }
      original.call(this, key, value);
    };
  });

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".ik-proxy__name-input")).toBeVisible();
  await expect(page.locator(".ik-proxy__name-error")).toHaveText(
    "The profile could not be saved in this browser.",
  );
  await expect(page.locator(".ik-proxy__name-input")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator(".ik-proxy__name-input")).toHaveAttribute(
    "aria-describedby",
    "ik-profile-name-error",
  );
  await expect(page.locator(".ik-proxy__name-input")).toBeFocused();
  await expect(page.locator(".ik-profile__name")).toHaveText("Proxy");
});

test("blocks dismissal while a photo is still being prepared", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".ik-profile").click();
  await page.locator(".ik-proxy__avatar-edit").click();

  await page.evaluate(() => {
    const w = window as unknown as {
      createImageBitmap: (...args: unknown[]) => Promise<ImageBitmap>;
      __releaseBitmap?: () => void;
    };
    const original = w.createImageBitmap.bind(window);
    w.createImageBitmap = (...args: unknown[]) =>
      new Promise<ImageBitmap>((resolve) => {
        w.__releaseBitmap = () => resolve(original(...args));
      });
  });

  await page.locator("#ik-profile-photo").setInputFiles(ICON_PNG);
  await expect(page.locator("#ik-profile-photo")).toBeDisabled();
  await expect(page.locator(".ik-proxy__photo")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect(page.locator(".ik-proxy__photo-status")).toHaveText("Working…");

  await page.keyboard.press("Escape");
  await expect(page.locator(".ik-proxy")).toBeVisible();
  await expect(page.locator(".ik-proxy__photo-error")).toHaveText(
    "The photo is still saving. Use Close to discard it.",
  );

  await page.getByRole("button", { name: "Close Proxy menu" }).click();
  await expect(page.locator(".ik-proxy")).toBeHidden();

  // Releasing the discarded upload must not write an avatar afterwards.
  await page.evaluate(() => {
    (window as unknown as { __releaseBitmap?: () => void }).__releaseBitmap?.();
  });
  await settleFrames(page);
  await settleFrames(page);
  expect(
    await page.evaluate(
      () =>
        (
          JSON.parse(localStorage.getItem("ik.profile.v1") ?? "{}") as {
            avatar?: string;
          }
        ).avatar,
    ),
  ).toBeUndefined();
});

test("validates a profile photo URL", async ({ page }) => {
  await page.goto("/");
  await page.locator(".ik-profile").click();
  const trigger = page.locator(".ik-proxy__avatar-edit");
  await expect(trigger).not.toHaveAttribute("aria-controls", /.+/);
  await trigger.click();
  await expect(trigger).toHaveAttribute(
    "aria-controls",
    "ik-profile-photo-editor",
  );

  await page.fill("#ik-profile-photo-url", "not a url");
  await page.getByRole("button", { name: "Use URL" }).click();
  await expect(page.locator(".ik-proxy__photo-error")).toHaveText(
    "Enter a valid image URL.",
  );
  await expect(page.locator(".ik-proxy__photo")).toHaveAttribute(
    "aria-describedby",
    "ik-profile-photo-error",
  );
  await expect(page.locator("#ik-profile-photo-url")).not.toHaveAttribute(
    "aria-describedby",
    /.+/,
  );
  await expect(page.locator("#ik-profile-photo-url")).toBeFocused();

  await page.fill("#ik-profile-photo-url", `${FIXTURE_ORIGIN}/missing.png`);
  await page.getByRole("button", { name: "Use URL" }).click();
  await expect(page.locator(".ik-proxy__photo-error")).toHaveText(
    "That image could not be loaded.",
  );

  await page.fill("#ik-profile-photo-url", ICON_URL);
  await page.getByRole("button", { name: "Use URL" }).click();
  await expect(page.locator(".ik-proxy__photo-status")).toHaveText(
    "Photo saved locally.",
  );
  await expect(
    page.locator(".ik-proxy__head .ik-avatar__image"),
  ).toHaveAttribute("src", /^data:image\/webp/);
});

test("#47 keeps a custom feed name across reload", async ({ page }) => {
  await openBoard(page);
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await page.locator(".ik-source-card").first().hover();
  await page.locator("[data-rename-feed]").first().click();

  const input = page.locator(".ik-source-title__input");
  await expect(input).toBeFocused();
  await input.fill("My source");
  await page
    .locator(".ik-source-title__row")
    .getByRole("button", { name: "Save" })
    .click();

  await expect(page.locator(".ik-source-card__body strong").first()).toHaveText(
    "My source",
  );
  await expect(page.locator(".ik-live--status")).toContainText(
    "Source renamed.",
  );

  await page.locator('ui-tabs-tab[value="board"] button').click();
  await expect(page.locator(".ik-card__author").first()).toHaveText(
    "My source",
  );
  await page.locator(".ik-card").first().click();
  await expect(page.locator(".ik-post__identity strong")).toHaveText(
    "My source",
  );
  await expect(page.locator(".ik-post__meta strong")).toHaveText("My source");
  await closePost(page);

  await page.reload();
  await page.locator('ui-tabs-tab[value="board"] button').click();
  await expect(page.locator(".ik-card__author").first()).toHaveText(
    "My source",
  );
  await page.locator('ui-tabs-tab[value="sources"] button').click();
  await expect(page.locator(".ik-source-card__body strong").first()).toHaveText(
    "My source",
  );
});

test("#57 opens the board filtered to a source from its title", async ({
  page,
}) => {
  await openBoard(page);
  await page.locator('ui-tabs-tab[value="sources"] button').click();

  const title = page.locator(".ik-source-card__title-row strong").first();
  await expect(title).toHaveText("Release Smoke Feed");
  const box = await title.boundingBox();
  if (!box) throw new Error("the feed title has no box");
  // Click the rendered title position so the browser's real hit test decides
  // which element receives the event (the title itself must not swallow it).
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(page.locator('ui-tabs-panel[value="board"]')).toBeVisible();
  await boardUpdate(page);
  await expect(page.locator("ik-card")).toHaveCount(8);
  await expect(page.locator(".ik-filter__button")).toContainText(
    "Release Smoke Feed",
  );
  await page.locator(".ik-filter__button").click();
  await expect(
    page.locator('.ik-filter__sources ui-listbox-item[aria-selected="true"]'),
  ).toContainText("Release Smoke Feed");
});

test("#48 exposes the post image as a new-tab link", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();

  const link = page.getByRole("link", { name: "Open image in a new tab" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", COVER_URL);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
});

test("#49 scrolls content and journal with triangle controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();

  const mediaPath = await page
    .locator(".ik-post__media-arrow.is-up svg path")
    .getAttribute("d");
  expect(mediaPath).toContain("M3.2 10.8");

  await page.evaluate(() => {
    const content = document.querySelector(".ik-post__content");
    const scroller = document.querySelector<HTMLElement>(
      ".ik-post__content-scroll",
    );
    if (!content || !scroller) throw new Error("content pane is missing");
    const tall = document.createElement("div");
    tall.style.height = "2000px";
    content.append(tall);
    scroller.scrollTop = 100;
    scroller.dispatchEvent(new Event("scroll"));
  });

  const contentDown = page.locator(
    ".ik-post__content-pane .ik-post__scroll-arrow.is-down",
  );
  await expect(contentDown).toBeVisible();
  await expect(
    page.locator(".ik-post__content-pane .ik-post__scroll-arrow.is-up"),
  ).toBeVisible();

  await contentDown.focus();
  await page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>(
      ".ik-post__content-scroll",
    );
    if (!scroller) throw new Error("content scroller is missing");
    scroller.scrollTop = scroller.scrollHeight;
    scroller.dispatchEvent(new Event("scroll"));
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        document.activeElement?.classList.contains("ik-post__content-scroll"),
      ),
    )
    .toBe(true);

  await page.getByRole("button", { name: "Write to Journal" }).click();
  await expect(page.locator(".ik-post__rail-pane")).toBeVisible();
  await page.evaluate(() => {
    const rail = document.querySelector<HTMLElement>(".ik-post__rail-scroll");
    if (!rail) throw new Error("journal rail is missing");
    const tall = document.createElement("div");
    tall.style.height = "2000px";
    rail.append(tall);
    rail.scrollTop = 100;
    rail.dispatchEvent(new Event("scroll"));
  });

  await expect(
    page.locator(".ik-post__rail-pane .ik-post__scroll-arrow.is-down"),
  ).toBeVisible();
  await expect(
    page.locator(".ik-post__rail-pane .ik-post__scroll-arrow.is-up"),
  ).toBeVisible();

  await page.evaluate(() => {
    const rail = document.querySelector<HTMLElement>(".ik-post__rail-scroll");
    if (!rail) throw new Error("journal rail is missing");
    rail.scrollTop = rail.scrollHeight;
    rail.dispatchEvent(new Event("scroll"));
  });
  await expect(
    page.locator(".ik-post__rail-pane .ik-post__scroll-arrow.is-down"),
  ).toBeHidden();
});

test.describe("coarse pointer post panes", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("#49 keeps mobile padding and grows coarse targets", async ({
    page,
  }) => {
    await openBoard(page);
    await page.locator("ik-card").first().locator(".ik-card").click();
    await expect(page.locator(".ik-post")).toBeVisible();

    const padding = await page
      .locator(".ik-post__content-scroll")
      .evaluate((element) => getComputedStyle(element).paddingRight);
    expect(padding).toBe("18px");

    const star = await page.locator(".ik-post__save").evaluate((element) => {
      const style = getComputedStyle(element);
      return { width: style.width, height: style.height };
    });
    expect(star).toEqual({ width: "44px", height: "44px" });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      const content = document.querySelector(".ik-post__content");
      const scroller = document.querySelector<HTMLElement>(
        ".ik-post__content-scroll",
      );
      if (!content || !scroller) throw new Error("content pane is missing");
      const tall = document.createElement("div");
      tall.style.height = "2000px";
      content.append(tall);
      scroller.scrollTop = 100;
      scroller.dispatchEvent(new Event("scroll"));
    });

    const target = await page
      .locator(".ik-post__content-pane .ik-post__scroll-arrow.is-down")
      .evaluate((element) => {
        const style = getComputedStyle(element);
        return { width: style.width, height: style.height };
      });
    expect(target).toEqual({ width: "44px", height: "44px" });
  });
});

test("#50 shows a journal-only post in Saved", async ({ page }) => {
  await openBoard(page);
  const journalId = await page
    .locator("ik-card")
    .nth(1)
    .locator(".ik-card")
    .getAttribute("data-article-id");
  if (!journalId) throw new Error("the second card has no article id");

  await cardById(page, journalId).locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await page.getByRole("button", { name: "Write to Journal" }).click();
  await page.fill("#ik-journal-entry", "A private note.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator("#ik-journal-entry")).toBeHidden();
  await closePost(page);

  const savedPanel = page.locator('ui-tabs-panel[value="saved"]');
  await page.locator('ui-tabs-tab[value="saved"] button').click();
  await boardUpdate(page);
  await expect(savedPanel.locator("ik-card")).toHaveCount(1);
  await expect(
    savedPanel.locator(`.ik-card[data-article-id="${journalId}"]`),
  ).toHaveCount(1);
});

test("#50 collects starred and journaled posts in Saved", async ({ page }) => {
  await openBoard(page);
  const starredId = await articleIdOf(page);
  const journalId = await page
    .locator("ik-card")
    .nth(1)
    .locator(".ik-card")
    .getAttribute("data-article-id");
  if (!journalId) throw new Error("the second card has no article id");

  await cardById(page, starredId).locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await page.getByRole("button", { name: /Star post/ }).click();
  await closePost(page);

  await cardById(page, journalId).locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await page.getByRole("button", { name: "Write to Journal" }).click();
  await expect(page.locator(".ik-post__rail")).toContainText("Journal");
  await page.fill("#ik-journal-entry", "A private note.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator("#ik-journal-entry")).toBeHidden();
  await page.getByRole("button", { name: /Star post/ }).click();
  await closePost(page);

  const savedPanel = page.locator('ui-tabs-panel[value="saved"]');
  await page.locator('ui-tabs-tab[value="saved"] button').click();
  await boardUpdate(page);
  await expect(savedPanel.locator("ik-card")).toHaveCount(2);
  await expect(
    savedPanel.locator(
      `.ik-card[data-article-id="${starredId}"] .ik-card__star`,
    ),
  ).toHaveAttribute("data-saved", "true");
  await expect(
    savedPanel.locator(
      `.ik-card[data-article-id="${journalId}"] .ik-card__journal`,
    ),
  ).toHaveAttribute("aria-label", "Has journal entries");
  await expect(
    savedPanel.locator(
      `.ik-card[data-article-id="${journalId}"] .ik-card__star`,
    ),
  ).toHaveAttribute("data-saved", "true");

  await page.locator(".ik-filter__button").click();
  await expect(page.locator(".ik-filter__sources")).toHaveCount(0);
  await page.getByRole("button", { name: "Starred", exact: true }).click();
  await boardUpdate(page);
  await expect(savedPanel.locator("ik-card")).toHaveCount(2);
  await expect(
    savedPanel.locator(`.ik-card[data-article-id="${starredId}"]`),
  ).toHaveCount(1);
  await expect(
    savedPanel.locator(`.ik-card[data-article-id="${journalId}"]`),
  ).toHaveCount(1);

  await page.locator(".ik-filter__button").click();
  await page.getByRole("button", { name: "Journals", exact: true }).click();
  await boardUpdate(page);
  await expect(savedPanel.locator("ik-card")).toHaveCount(1);
  await expect(
    savedPanel.locator(`.ik-card[data-article-id="${journalId}"]`),
  ).toHaveCount(1);
});

test("#51 moves through the board with arrows and one tab stop", async ({
  page,
}) => {
  await openBoard(page);
  const first = page.locator("ik-card").first();
  await expect(first.locator(".ik-card__open")).toHaveAttribute(
    "tabindex",
    "0",
  );
  await expect(first.locator(".ik-card__open")).toHaveAttribute(
    "aria-haspopup",
    "dialog",
  );
  await expect(
    page.locator("ik-card").nth(1).locator(".ik-card__open"),
  ).toHaveAttribute("tabindex", "-1");
  await expect(page.locator('ik-card[role="listitem"]')).toHaveCount(8);
  await expect(page.locator('.ik-card[role="button"]')).toHaveCount(0);

  const firstId = await articleIdOf(page);
  await first.locator(".ik-card__open").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => focusedCardId(page)).not.toBe(firstId);
  const rightId = await focusedCardId(page);

  await page.keyboard.press("ArrowDown");
  await expect.poll(() => focusedCardId(page)).not.toBe(rightId);
  const downId = await focusedCardId(page);

  await page.keyboard.press("Tab");
  await expect.poll(() => focusedCardId(page)).toBeNull();
  await page.keyboard.press("Shift+Tab");
  await expect.poll(() => focusedCardId(page)).toBe(downId);

  await page.keyboard.press("ArrowUp");
  await expect.poll(() => focusedCardId(page)).not.toBeNull();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => focusedCardId(page)).not.toBeNull();
  const beforeHome = await page.evaluate(() => {
    const card = document.activeElement?.closest("ik-card");
    return card?.getBoundingClientRect().left ?? -1;
  });
  await page.keyboard.press("Home");
  const afterHome = await page.evaluate(() => {
    const card = document.activeElement?.closest("ik-card");
    return card?.getBoundingClientRect().left ?? -1;
  });
  expect(afterHome).toBe(beforeHome);
  await page.keyboard.press("End");
  const afterEnd = await page.evaluate(() => {
    const card = document.activeElement?.closest("ik-card");
    return card?.getBoundingClientRect().left ?? -1;
  });
  expect(afterEnd).toBe(beforeHome);

  await page.keyboard.press("Enter");
  await expect(page.locator(".ik-post")).toBeVisible();
});

test("#55 names the star control stably and describes card badges", async ({
  page,
}) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card__open").click();
  const star = page.getByRole("button", { name: "Star post" });
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(star).toHaveAttribute("title", "Unstar post");
  await page.locator(".ik-post__close").click();
  await boardUpdate(page);
  await expect(
    page.locator('ik-card .ik-card__open[aria-label*="Starred"]'),
  ).toHaveCount(1);

  await page.reload();
  await page.locator('ui-tabs-tab[value="board"] button').click();
  await expect(
    page.locator('ik-card .ik-card__open[aria-label*="Starred"]'),
  ).toHaveCount(1);
});

test("#55 keeps card focus when reading state changes", async ({ page }) => {
  await openBoard(page);
  await page.evaluate(() => {
    (window as unknown as { focusCount: number }).focusCount = 0;
    document.addEventListener("focusin", (event) => {
      if ((event.target as HTMLElement).classList.contains("ik-card__open")) {
        (window as unknown as { focusCount: number }).focusCount += 1;
      }
    });
  });
  const ids = await page.evaluate(() =>
    Array.from(document.querySelectorAll(".ik-card")).map((card) =>
      card.getAttribute("data-article-id"),
    ),
  );
  const activeId = ids[0]!;
  const focusedId = ids[1]!;
  await page
    .locator(`.ik-card[data-article-id="${focusedId}"] .ik-card__open`)
    .focus();
  // Make the board's active card differ from the focused one so an old-style
  // restoration would visibly steal focus.
  await page.evaluate((id) => {
    (
      document.querySelector("ik-board") as unknown as { activeId: string }
    ).activeId = id;
  }, activeId);
  const beforeScroll = await page.evaluate(
    () => document.scrollingElement?.scrollTop ?? 0,
  );
  await page.evaluate((articleId) => {
    document.querySelector("ik-board")?.dispatchEvent(
      new CustomEvent("ik-mark-read", {
        detail: [articleId],
        bubbles: true,
      }),
    );
  }, activeId);
  await boardUpdate(page);

  expect(await focusedCardId(page)).toBe(focusedId);
  expect(
    await page.evaluate(
      () => (window as unknown as { focusCount: number }).focusCount,
    ),
  ).toBe(1);
  expect(
    await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0),
  ).toBe(beforeScroll);
});

test("#55 moves right to the vertically nearest card", async ({ page }) => {
  await openBoard(page);
  await settleFrames(page);
  await page.evaluate(() => {
    const columns = Array.from(
      document.querySelectorAll<HTMLElement>(".ik-board__col"),
    );
    columns.forEach((column, index) => {
      Array.from(column.querySelectorAll<HTMLElement>("ik-card")).forEach(
        (card) => {
          card.style.height = index === 0 ? "180px" : "420px";
        },
      );
    });
  });
  await settleFrames(page);
  const layout = await page.evaluate(() => {
    const columns = Array.from(
      document.querySelectorAll<HTMLElement>(".ik-board__col"),
    );
    const cards = (column: HTMLElement) =>
      Array.from(column.querySelectorAll<HTMLElement>("ik-card")).map(
        (host) => ({
          id: host
            .querySelector<HTMLElement>(".ik-card")
            ?.getAttribute("data-article-id"),
          rect: host.getBoundingClientRect(),
        }),
      );
    for (let column = 0; column < columns.length - 1; column += 1) {
      const from = cards(columns[column]!);
      const to = cards(columns[column + 1]!);
      for (let row = 1; row < from.length; row += 1) {
        const source = from[row]!;
        const byIndex = to[Math.min(row, to.length - 1)];
        const overlap = (rect: DOMRect): number =>
          Math.max(
            0,
            Math.min(source.rect.bottom, rect.bottom) -
              Math.max(source.rect.top, rect.top),
          );
        const nearest = to.reduce(
          (best, candidate) =>
            overlap(candidate.rect) > overlap(best.rect) ? candidate : best,
          to[0]!,
        );
        if (byIndex && byIndex.id !== nearest.id) {
          return { source: source.id, expected: nearest.id };
        }
      }
    }
    return { source: undefined, expected: undefined };
  });
  expect(layout.source, "expected unequal-height columns").toBeTruthy();
  const focusedSource = await page.evaluate((source) => {
    const button = document.querySelector<HTMLElement>(
      `.ik-card[data-article-id="${source}"] .ik-card__open`,
    );
    button?.focus();
    return Boolean(button);
  }, layout.source);
  expect(focusedSource, "source card should still be rendered").toBe(true);
  await page.keyboard.press("ArrowRight");

  await expect.poll(() => focusedCardId(page)).toBe(layout.expected);
});

test("#55 returns focus to the filter trigger after selecting", async ({
  page,
}) => {
  await openBoard(page);
  const details = page.locator(".ik-filter");
  await details.locator("summary").click();
  await details
    .locator('ui-listbox-item[aria-selected="false"]')
    .first()
    .focus();
  await details
    .locator('ui-listbox-item[aria-selected="false"]')
    .first()
    .click();
  await boardUpdate(page);

  await expect(details.locator("summary")).toBeFocused();
});

test("#56 card star and journal affordances", async ({ page }) => {
  await openBoard(page);
  const firstId = await articleIdOf(page);
  const firstCard = cardById(page, firstId);
  await expect(firstCard.locator(".ik-card__star")).toBeHidden();

  await firstCard.locator(".ik-card").hover();
  await expect(firstCard.locator(".ik-card__star")).toBeVisible();
  await firstCard.locator(".ik-card__star").click();
  await boardUpdate(page);
  await expect(firstCard.locator(".ik-card__star")).toHaveAttribute(
    "data-saved",
    "true",
  );
  await expect(page.locator(".ik-post")).toBeHidden();
  await page.mouse.move(0, 0);
  await expect(firstCard.locator(".ik-card__star")).toBeVisible();

  const secondId = await page
    .locator("ik-card")
    .nth(1)
    .locator(".ik-card")
    .getAttribute("data-article-id");
  if (!secondId) throw new Error("the second card has no article id");
  const secondCard = cardById(page, secondId);
  await secondCard.locator(".ik-card").hover();
  await page.keyboard.press("f");
  await boardUpdate(page);
  await expect(secondCard.locator(".ik-card__star")).toHaveAttribute(
    "data-saved",
    "true",
  );

  await expect(page.locator(".ik-card__flags")).toHaveCount(0);

  await secondCard.locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await page.getByRole("button", { name: "Write to Journal" }).click();
  await page.fill("#ik-journal-entry", "A private note.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator("#ik-journal-entry")).toBeHidden();
  await page.keyboard.press("f");
  await expect(page.locator(".ik-post__save")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await closePost(page);

  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.mouse.move(0, 0);
  const journal = secondCard.locator(".ik-card__journal");
  await expect(journal).toBeVisible();
  await journal.hover();
  await expect(journal.locator("span")).toBeVisible();
});

test("#56 ignores f with no card hovered or focused", async ({ page }) => {
  await openBoard(page);
  const firstId = await articleIdOf(page);
  const firstCard = cardById(page, firstId);
  await page.mouse.move(0, 0);
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.evaluate(() => {
    window.addEventListener("keydown", (event) => {
      (window as Window & { fPrevented?: boolean }).fPrevented =
        event.defaultPrevented;
    });
  });
  await page.keyboard.press("f");
  await boardUpdate(page);
  await expect(firstCard.locator(".ik-card__star")).toHaveAttribute(
    "data-saved",
    "false",
  );
  await expect(page.locator('.ik-card__star[data-saved="true"]')).toHaveCount(
    0,
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as Window & { fPrevented?: boolean }).fPrevented,
      ),
    )
    .toBe(false);
});

test("#56 saves the focused card with f", async ({ page }) => {
  await openBoard(page);
  const secondId = await page
    .locator("ik-card")
    .nth(1)
    .locator(".ik-card")
    .getAttribute("data-article-id");
  if (!secondId) throw new Error("the second card has no article id");
  const secondCard = cardById(page, secondId);
  await page.mouse.move(0, 0);
  await secondCard.locator(".ik-card__open").focus();
  await page.keyboard.press("f");
  await boardUpdate(page);
  await expect(secondCard.locator(".ik-card__star")).toHaveAttribute(
    "data-saved",
    "true",
  );
});

test("#56 aligns the card star and journal stack", async ({ page }) => {
  await openBoard(page);
  const id = await articleIdOf(page);
  const card = cardById(page, id);

  await card.locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await page.getByRole("button", { name: "Write to Journal" }).click();
  await page.fill("#ik-journal-entry", "Stack note.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator("#ik-journal-entry")).toBeHidden();
  await closePost(page);
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.mouse.move(0, 0);

  const journal = card.locator(".ik-card__journal");
  const star = card.locator(".ik-card__star");
  await expect(journal).toBeVisible();
  await expect(star).toBeHidden();
  const journalTop = await journal.boundingBox();
  if (!journalTop) throw new Error("missing journal box");

  await card.locator(".ik-card").hover();
  await expect(star).toBeVisible();
  const starBox = await star.boundingBox();
  const journalBox = await journal.boundingBox();
  if (!starBox || !journalBox) throw new Error("missing stack boxes");
  expect(starBox.y + starBox.height).toBeLessThanOrEqual(journalBox.y + 1);
  expect(starBox.x + starBox.width / 2).toBeCloseTo(
    journalBox.x + journalBox.width / 2,
    0,
  );
  expect(journalBox.x).toBeCloseTo(journalTop.x, 0);

  await star.click();
  await boardUpdate(page);
  await expect(star).toHaveAttribute("data-saved", "true");
  const savedStarBox = await star.boundingBox();
  const savedJournalBox = await journal.boundingBox();
  if (!savedStarBox || !savedJournalBox) {
    throw new Error("missing saved stack boxes");
  }
  expect(savedStarBox.y + savedStarBox.height).toBeLessThanOrEqual(
    savedJournalBox.y + 1,
  );
  expect(savedStarBox.x + savedStarBox.width / 2).toBeCloseTo(
    savedJournalBox.x + savedJournalBox.width / 2,
    0,
  );
});

test.describe("coarse pointer card affordances", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("#56 keeps source rename reachable on touch", async ({ page }) => {
    await openBoard(page);
    await page.locator('ui-tabs-tab[value="sources"] button').click();
    const pencil = page.locator("[data-rename-feed]").first();
    await expect(pencil).toBeVisible();
    await pencil.click();
    await expect(page.locator(".ik-source-title__input")).toBeVisible();
  });

  test("#56 shows the star on a mostly visible touch card", async ({
    page,
  }) => {
    await openBoard(page);
    const first = page.locator("ik-card").first();
    await expect(first.locator(".ik-card__star")).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(first.locator(".ik-card__star")).toBeHidden();
  });
});

test("#56 does not toggle cards behind the Proxy", async ({ page }) => {
  await openBoard(page);
  const firstId = await articleIdOf(page);
  const firstCard = cardById(page, firstId);
  await firstCard.locator(".ik-card").hover();
  await page.getByRole("button", { name: /Open Proxy menu/ }).click();
  await expect(page.locator(".ik-proxy__title")).toBeVisible();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.keyboard.press("f");
  await expect(firstCard.locator(".ik-card__star")).toHaveAttribute(
    "data-saved",
    "false",
  );
});

test("danger hover keeps its red border instead of the accent", async ({
  page,
}) => {
  await addSingleFeed(page, FEED_URL);

  // Resolve the token through a probe so the assertion tracks the CSS variable.
  const dangerBorder = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.borderColor = "var(--ik-danger-border)";
    document.body.append(probe);
    const color = getComputedStyle(probe).borderTopColor;
    probe.remove();
    return color;
  });

  const remove = page.locator(".ik-source-card__action--remove");
  await expect(remove).toHaveCount(1);
  await remove.hover();
  // Let the 0.15s border-color transition settle before sampling.
  await page.waitForTimeout(400);
  await expect(remove).toHaveCSS("border-top-color", dangerBorder);
});

test("#27 uses SDK tabs for the Comments and Journal rail", async ({
  page,
}) => {
  await openBoard(page);

  await page.evaluate(async () => {
    const dialog = document.querySelector("ik-post-dialog") as unknown as {
      journalEntries: unknown[];
      rail: string;
      updateComplete: Promise<unknown>;
      open: (article: unknown) => Promise<void>;
    };
    if (!dialog) throw new Error("the post dialog is missing");
    const now = new Date().toISOString();
    dialog.journalEntries = [
      {
        id: "tabs-note",
        articleId: "tabs-article",
        body: "A private note",
        createdAt: now,
        articleTitle: "Tabs and focus",
        feedTitle: "Release Smoke Feed",
        articlePublishedAt: now,
      },
    ];
    await dialog.open({
      id: "tabs-article",
      feedId: "feed",
      feedTitle: "Release Smoke Feed",
      feedColor: "#f1d80a",
      author: "Author",
      authorColor: "#f1d80a",
      title: "Tabs and focus",
      excerpt: "Testing the rail.",
      content: ["The rail uses the SDK tabs now."],
      tag: "Notice",
      publishedAt: now,
      unread: false,
      starred: false,
      aspect: 1.2,
      minutes: 1,
      comments: [
        {
          id: "tabs-comment-1",
          author: "Mika",
          color: "#f1d80a",
          text: "First comment",
          likes: 3,
        },
        {
          id: "tabs-comment-2",
          author: "Ren",
          color: "#7dd3fc",
          text: "Second comment",
          likes: 1,
        },
      ],
    });
    // The board opens a post that already has notes on the journal rail.
    dialog.rail = "comments";
    await dialog.updateComplete;
  });

  await expect(page.locator(".ik-post")).toBeVisible();
  await expect(page.locator(".ik-post")).toHaveAttribute(
    "data-layout",
    "three",
  );
  await expect(page.locator(".ik-post__rail-panel").first()).toBeVisible();

  const comments = page.getByRole("tab", { name: /Comments/ });
  const journal = page.getByRole("tab", { name: /Journal/ });
  await expect(comments).toHaveAttribute("aria-selected", "true");
  await expect(journal).toHaveAttribute("aria-selected", "false");

  const commentsPanelId = await comments.getAttribute("aria-controls");
  const journalPanelId = await journal.getAttribute("aria-controls");
  expect(commentsPanelId).toBeTruthy();
  expect(journalPanelId).toBeTruthy();

  const commentsPanel = page.locator(`[id="${commentsPanelId}"]`);
  const journalPanel = page.locator(`[id="${journalPanelId}"]`);
  await expect(commentsPanel).toHaveAttribute(
    "aria-labelledby",
    (await comments.getAttribute("id")) ?? "",
  );
  await expect(journalPanel).toHaveAttribute(
    "aria-labelledby",
    (await journal.getAttribute("id")) ?? "",
  );
  await expect(commentsPanel).toBeVisible();
  await expect(journalPanel).toBeHidden();

  await comments.focus();
  await comments.press("ArrowRight");
  await expect(journal).toBeFocused();
  await expect(journal).toHaveAttribute("aria-selected", "true");
  await expect(journalPanel).toBeVisible();
  await expect(commentsPanel).toBeHidden();

  await journal.press("Home");
  await expect(comments).toBeFocused();
  await expect(comments).toHaveAttribute("aria-selected", "true");

  await comments.press("End");
  await expect(journal).toBeFocused();
  await expect(journal).toHaveAttribute("aria-selected", "true");

  await closePost(page);
});

test("#29 dialogs expose descriptions and declare the SDK layer", async ({
  page,
}) => {
  await openBoard(page);

  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();

  const postContent = page.locator("ik-post-dialog ui-dialog-content");
  const postDescriptionId = await postContent.getAttribute("aria-describedby");
  expect(postDescriptionId).toBeTruthy();
  const postDescription = page.locator(`[id="${postDescriptionId}"]`);
  await expect(postDescription).toBeVisible();
  await expect(postDescription).toContainText("min read");
  const postTitleId = await postContent.getAttribute("aria-labelledby");
  expect(postTitleId).toBeTruthy();
  await expect(page.locator(`[id="${postTitleId}"]`)).toContainText(
    /Release smoke|Tabs and focus/,
  );
  await closePost(page);

  await page.locator(".ik-profile").click();
  await expect(page.locator(".ik-proxy")).toBeVisible();

  const proxyContent = page.locator("ik-proxy ui-dialog-content");
  const proxyDescriptionId =
    await proxyContent.getAttribute("aria-describedby");
  expect(proxyDescriptionId).toBeTruthy();
  const proxyDescription = page.locator(`[id="${proxyDescriptionId}"]`);
  await expect(proxyDescription).toBeVisible();
  await expect(proxyDescription).toContainText("Local profile");
  await page.getByRole("button", { name: "Close Proxy menu" }).click();
  await expect(page.locator(".ik-proxy")).toBeHidden();

  const hasLayer = await page.evaluate(() => {
    for (const sheet of document.styleSheets) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of rules) {
        if (
          rule instanceof CSSLayerStatementRule &&
          Array.from(rule.nameList).includes("ui-sdk")
        ) {
          return true;
        }
      }
    }
    return false;
  });
  expect(hasLayer).toBe(true);
});

test("#28 source filter uses the SDK listbox keyboard model", async ({
  page,
}) => {
  await openBoard(page);
  await page.locator(".ik-filter__button").click();

  const listbox = page.locator(".ik-filter__sources ui-listbox");
  await expect(listbox).toHaveAttribute("role", "listbox");
  await expect(listbox).toHaveAttribute("aria-label", "Filter by source");
  await expect(listbox.locator(".ik-filter__label")).toHaveCount(0);

  const all = page.getByRole("option", { name: "All Feeds" });
  const source = page.getByRole("option", { name: /Release Smoke Feed/ });
  await all.focus();
  await expect(all).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page.locator(".ik-filter")).not.toHaveAttribute("open", "");
  await expect(page.locator(".ik-filter__button")).toBeFocused();
  await page.locator(".ik-filter__button").click();
  await all.focus();
  await expect(all).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(source).toBeFocused();
  await page.keyboard.press("Home");
  await expect(all).toBeFocused();
  await page.keyboard.press("End");
  await expect(source).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("r");
  await expect(source).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.locator(".ik-filter")).not.toHaveAttribute("open", "");
  await expect(page.locator(".ik-filter__button")).toBeFocused();
  await expect(page.locator(".ik-filter__button")).toContainText(
    "Release Smoke Feed",
  );
  await boardUpdate(page);

  await page.locator(".ik-filter__button").click();
  await source.click();
  await expect(page.locator(".ik-filter")).not.toHaveAttribute("open", "");
  await expect(page.locator(".ik-filter__button")).toBeFocused();

  await page.locator(".ik-filter__button").click();
  const unread = page
    .locator(".ik-filter__scope button")
    .filter({ hasText: "Unread" })
    .first();
  await unread.click();
  await expect(unread).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".ik-filter")).not.toHaveAttribute("open", "");

  // The journal note lives in the Saved filter on the current board.
  await page.locator('ui-tabs-tab[value="saved"] button').click();
  await page.locator(".ik-filter__button").click();
  const info = page.getByRole("button", { name: /About Journal/ });
  await expect(info).not.toHaveAttribute("aria-controls");
  await info.click();
  await expect(info).toHaveAttribute("aria-expanded", "true");
  await expect(info).toHaveAttribute("aria-controls", "ik-journal-info");
  await expect(page.locator("#ik-journal-info")).toBeVisible();
  await info.click();
  await expect(info).toHaveAttribute("aria-expanded", "false");
  await expect(info).not.toHaveAttribute("aria-controls");
  await expect(page.locator("#ik-journal-info")).toHaveCount(0);
});

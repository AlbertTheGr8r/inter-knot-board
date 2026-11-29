import { test as base, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FIXTURE_ORIGIN = "https://fixtures.test";
const FEED_URL = `${FIXTURE_ORIGIN}/feed.xml`;
const FEED_XML = readFileSync(
  fileURLToPath(new URL("./fixtures/feed.xml", import.meta.url)),
  "utf8",
);
const COVER_PNG = fileURLToPath(
  new URL("./fixtures/cover.png", import.meta.url),
);
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

interface Harness {
  blocked: string[];
}

const test = base.extend<Harness>({
  // Catch every request so an unexpected external host fails the test instead
  // of reaching the network. Loopback stays with the preview server; the feed
  // and its image come from committed fixtures.
  blocked: [
    async ({ page }, use) => {
      const blocked: string[] = [];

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

          if (url.pathname === "/cover.png") {
            await route.fulfill({
              status: 200,
              contentType: "image/png",
              headers: { "access-control-allow-origin": "*" },
              path: COVER_PNG,
            });
            return;
          }
        }

        blocked.push(url.href);
        await route.abort("blockedbyclient");
      });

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
        page.evaluate(() => {
          const image =
            document.querySelector<HTMLImageElement>(".ik-card__image");
          return image?.complete ? image.naturalWidth : 0;
        }),
      { message: "the routed cover image should decode" },
    )
    .toBeGreaterThan(0);
}

async function chooseScope(page: Page, label: string): Promise<void> {
  await page.locator(".ik-filter__button").click();
  await page
    .locator(".ik-filter__scope button")
    .filter({ hasText: label })
    .first()
    .click();
  await page.waitForTimeout(250);
}

async function closePost(page: Page): Promise<void> {
  await page.locator(".ik-post__close").click();
  await expect(page.locator(".ik-post")).toBeHidden({ timeout: 5_000 });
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

async function openCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as { __opens?: number }).__opens ?? 0);
}

test("#13 opens a History post once", async ({ page }) => {
  await openBoard(page);
  await page.locator("ik-card").first().locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await closePost(page);

  await page.locator('ui-tabs-tab[value="history"] button').click();
  await expect(page.locator(".ik-history-row")).toHaveCount(1);

  await page.evaluate(() => {
    const dialog = customElements.get("ik-post-dialog");
    if (!dialog) throw new Error("ik-post-dialog is not defined");
    const target = window as { __opens?: number };
    target.__opens = 0;
    const original = dialog.prototype.open;
    dialog.prototype.open = function (
      this: HTMLElement,
      ...args: Parameters<typeof original>
    ) {
      target.__opens = (target.__opens ?? 0) + 1;
      return original.apply(this, args);
    };
  });

  await page.locator(".ik-history-row").first().click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await expect.poll(() => openCount(page)).toBe(1);
});

test("#14 keeps the opened Unread card mounted and focused", async ({
  page,
}) => {
  await openBoard(page);
  await chooseScope(page, "Unread");

  const before = await page.locator("ik-card").count();
  const host = page.locator("ik-card").first();
  const id = await host.locator(".ik-card").getAttribute("data-article-id");
  expect(id).toBeTruthy();

  await host.locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await expect(page.locator("ik-card")).toHaveCount(before);
  await expect(page.locator(`.ik-card[data-article-id="${id}"]`)).toHaveCount(
    1,
  );
  await expect(
    page.locator(`.ik-card[data-article-id="${id}"]`),
  ).toHaveAttribute("data-read", "true");

  await closePost(page);
  await expect(page.locator(`.ik-card[data-article-id="${id}"]`)).toHaveCount(
    1,
  );
  await expect.poll(() => focusedCardId(page)).toBe(id);

  await chooseScope(page, "All");
  await chooseScope(page, "Unread");
  await expect(page.locator(`.ik-card[data-article-id="${id}"]`)).toHaveCount(
    0,
  );
  await expect(page.locator("ik-card")).toHaveCount(before - 1);
});

test("#14 retains the opened card through a refresh", async ({ page }) => {
  await openBoard(page);
  await chooseScope(page, "Unread");

  const before = await page.locator("ik-card").count();
  const host = page.locator("ik-card").first();
  const id = await host.locator(".ik-card").getAttribute("data-article-id");
  expect(id).toBeTruthy();

  await host.locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  const beforeBox = await host.boundingBox();

  const state = await page.evaluate((articleId) => {
    const app = document.querySelector("ik-app") as {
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
  await page.waitForTimeout(250);

  const afterBox = await host.boundingBox();
  expect(afterBox).not.toBeNull();
  expect(Math.abs((afterBox?.x ?? 0) - (beforeBox?.x ?? 0))).toBeLessThan(1);
  expect(Math.abs((afterBox?.y ?? 0) - (beforeBox?.y ?? 0))).toBeLessThan(1);
  expect(
    Math.abs((afterBox?.width ?? 0) - (beforeBox?.width ?? 0)),
  ).toBeLessThan(1);
  expect(
    Math.abs((afterBox?.height ?? 0) - (beforeBox?.height ?? 0)),
  ).toBeLessThan(1);
  await expect(page.locator(`.ik-card[data-article-id="${id}"]`)).toHaveCount(
    1,
  );
  await expect(page.locator("ik-card")).toHaveCount(before);

  await closePost(page);
  await page.waitForTimeout(300);
  await expect(page.locator(`.ik-card[data-article-id="${id}"]`)).toHaveCount(
    0,
  );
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

test("read state updates immediately", async ({ page }) => {
  await openBoard(page);

  const host = page.locator("ik-card").first();
  const id = await host.locator(".ik-card").getAttribute("data-article-id");
  expect(id).toBeTruthy();

  await host.locator(".ik-card").click();
  await expect(page.locator(".ik-post")).toBeVisible();
  await expect(
    page.locator(`.ik-card[data-article-id="${id}"]`),
  ).toHaveAttribute("data-read", "true");

  await closePost(page);
  await expect(
    page.locator(`.ik-card[data-article-id="${id}"]`),
  ).toHaveAttribute("data-read", "true");
});

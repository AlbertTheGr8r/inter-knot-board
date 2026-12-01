// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Feed } from "../data/types";
import { IkSources } from "./ik-sources";

vi.mock("../lib/cors-probe", () => ({
  probeCorsOverride: vi.fn(async () => "blocked"),
}));

const feed = (overrides: Partial<Feed> = {}): Feed => ({
  id: "f1",
  url: "https://example.com/feed.xml",
  title: "Example",
  color: "#b18cff",
  addedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

const submitForm = (sources: IkSources): void => {
  sources
    .querySelector("form")
    ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
};

describe("IkSources add form", () => {
  it("keeps the typed URL after a submit until the app accepts it", async () => {
    const sources = new IkSources();
    document.body.append(sources);
    await sources.updateComplete;

    sources.feedUrl = "https://example.com/feed.xml";
    await sources.updateComplete;

    submitForm(sources);

    expect(sources.feedUrl).toBe("https://example.com/feed.xml");
    expect(sources.querySelector<HTMLInputElement>("#ik-feed-url")?.value).toBe(
      "https://example.com/feed.xml",
    );

    sources.remove();
  });

  it("clears and focuses the input when the app asks", async () => {
    const sources = new IkSources();
    document.body.append(sources);
    await sources.updateComplete;

    sources.feedUrl = "not a feed";
    await sources.updateComplete;

    sources.focusAdd(true);
    const input = sources.querySelector<HTMLInputElement>("#ik-feed-url");
    expect(document.activeElement).toBe(input);
    expect(input?.selectionStart).toBe(0);
    expect(input?.selectionEnd).toBe(input?.value.length);

    sources.clearFeedUrl();
    await sources.updateComplete;
    expect(sources.feedUrl).toBe("");
    expect(input?.value).toBe("");

    sources.remove();
  });
});

describe("IkSources removal confirmation", () => {
  it("asks before removing a feed", async () => {
    const sources = new IkSources();
    document.body.append(sources);
    sources.feeds = [feed()];
    await sources.updateComplete;

    const removed: string[] = [];
    sources.addEventListener("ik-remove-feed", (event) => {
      removed.push((event as CustomEvent<string>).detail);
    });

    sources.querySelector<HTMLButtonElement>('[data-ask-remove="f1"]')?.click();
    await sources.updateComplete;

    expect(removed).toEqual([]);
    expect(sources.querySelector('[data-confirm-remove="f1"]')).not.toBeNull();

    sources
      .querySelector<HTMLButtonElement>('[data-confirm-remove="f1"]')
      ?.click();
    await sources.updateComplete;

    expect(removed).toEqual(["f1"]);
    sources.remove();
  });

  it("cancels a feed removal", async () => {
    const sources = new IkSources();
    document.body.append(sources);
    sources.feeds = [feed()];
    await sources.updateComplete;

    const removed: string[] = [];
    sources.addEventListener("ik-remove-feed", (event) => {
      removed.push((event as CustomEvent<string>).detail);
    });

    sources.querySelector<HTMLButtonElement>('[data-ask-remove="f1"]')?.click();
    await sources.updateComplete;

    const confirm = sources.querySelector('[data-confirm-remove="f1"]');
    (
      confirm?.parentElement?.querySelectorAll("button")[1] as
        HTMLButtonElement | undefined
    )?.click();
    await sources.updateComplete;

    expect(removed).toEqual([]);
    expect(sources.querySelector('[data-ask-remove="f1"]')).not.toBeNull();
    sources.remove();
  });

  it("asks before removing failed feeds", async () => {
    const sources = new IkSources();
    document.body.append(sources);
    sources.feeds = [
      feed({
        lastError: {
          code: "network",
          message: "offline",
          at: "2026-01-01T00:00:00.000Z",
        },
      }),
    ];
    await sources.updateComplete;

    let removals = 0;
    sources.addEventListener("ik-remove-failed", () => {
      removals += 1;
    });

    sources
      .querySelector<HTMLButtonElement>("[data-ask-remove-failed]")
      ?.click();
    await sources.updateComplete;

    expect(removals).toBe(0);
    expect(
      sources.querySelector("[data-confirm-remove-failed]"),
    ).not.toBeNull();

    sources
      .querySelector<HTMLButtonElement>("[data-confirm-remove-failed]")
      ?.click();
    await sources.updateComplete;

    expect(removals).toBe(1);
    sources.remove();
  });
});

describe("IkSources announcements", () => {
  it("announces an unreadable OPML file", async () => {
    const sources = new IkSources();
    document.body.append(sources);
    await sources.updateComplete;

    const announced: Array<{ kind: string; message: string }> = [];
    sources.addEventListener("ik-announce", (event) => {
      announced.push(
        (event as CustomEvent<{ kind: string; message: string }>).detail,
      );
    });

    const input = sources.querySelector<HTMLInputElement>("#ik-opml-input");
    const file = new File(["not opml"], "bad.opml", { type: "text/xml" });
    Object.defineProperty(input, "files", {
      value: [file],
      configurable: true,
    });
    input?.dispatchEvent(new Event("change"));

    await vi.waitFor(() => expect(announced).toHaveLength(1));
    expect(announced[0]).toEqual({
      kind: "alert",
      message: "The OPML file is not valid XML.",
    });
    sources.remove();
  });
});

describe("IkSources display names", () => {
  const mount = async (feeds: Feed[]): Promise<IkSources> => {
    const sources = new IkSources();
    sources.feeds = feeds;
    document.body.append(sources);
    await sources.updateComplete;
    return sources;
  };

  const openEditor = async (sources: IkSources): Promise<HTMLInputElement> => {
    sources
      .querySelector<HTMLButtonElement>('[data-rename-feed="f1"]')
      ?.click();
    await sources.updateComplete;
    return sources.querySelector<HTMLInputElement>("#ik-title-input-f1")!;
  };

  const collect = (sources: IkSources): Array<Record<string, unknown>> => {
    const details: Array<Record<string, unknown>> = [];
    sources.addEventListener("ik-rename-feed", (event) => {
      details.push((event as CustomEvent<Record<string, unknown>>).detail);
    });
    return details;
  };

  const submit = (sources: IkSources): void => {
    sources
      .querySelector("form.ik-source-title")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  };

  it("dispatches a trimmed name and closes on success", async () => {
    const sources = await mount([feed()]);
    const details = collect(sources);
    const input = await openEditor(sources);
    await vi.waitFor(() => expect(document.activeElement).toBe(input));

    input.value = "  My   source  ";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    submit(sources);

    expect(details).toHaveLength(1);
    expect(details[0]).toMatchObject({ id: "f1", title: "My source" });
    (details[0]!.settle as (result: { ok: boolean }) => boolean)({
      ok: true,
    });
    await sources.updateComplete;

    expect(sources.querySelector("#ik-title-input-f1")).toBeNull();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        sources.querySelector('[data-rename-feed="f1"]'),
      ),
    );
    sources.remove();
  });

  it("clears the custom name", async () => {
    const sources = await mount([{ ...feed(), customTitle: "Mine" }]);
    const details = collect(sources);
    await openEditor(sources);

    sources.querySelector<HTMLButtonElement>("[data-clear-title]")?.click();

    expect(details).toHaveLength(1);
    expect(details[0]).toMatchObject({ id: "f1", title: null });
    sources.remove();
  });

  it("keeps the editor open and shows an error when saving fails", async () => {
    const sources = await mount([feed()]);
    const details = collect(sources);
    await openEditor(sources);
    submit(sources);

    (
      details[0]!.settle as (result: { ok: boolean; error?: string }) => boolean
    )({
      ok: false,
      error: "disk",
    });
    await sources.updateComplete;

    expect(
      sources.querySelector(".ik-source-title__error")?.textContent,
    ).toContain("disk");
    expect(sources.querySelector("#ik-title-input-f1")).not.toBeNull();
    sources.remove();
  });
});

describe("IkSources rename editor lifecycle", () => {
  it("disables other rename editors while a save is pending", async () => {
    const sources = new IkSources();
    sources.feeds = [
      feed(),
      {
        ...feed(),
        id: "f2",
        title: "Second",
        url: "https://example.com/2.xml",
      },
    ];
    document.body.append(sources);
    await sources.updateComplete;

    const details: Array<Record<string, unknown>> = [];
    sources.addEventListener("ik-rename-feed", (event) => {
      details.push((event as CustomEvent<Record<string, unknown>>).detail);
    });

    sources
      .querySelector<HTMLButtonElement>('[data-rename-feed="f1"]')
      ?.click();
    await sources.updateComplete;
    const input =
      sources.querySelector<HTMLInputElement>("#ik-title-input-f1")!;
    input.value = "One";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    sources
      .querySelector("form.ik-source-title")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await sources.updateComplete;

    expect(
      sources.querySelector<HTMLButtonElement>('[data-rename-feed="f2"]')
        ?.disabled,
    ).toBe(true);

    (details[0]!.settle as (result: { ok: boolean }) => boolean)({ ok: true });
    await sources.updateComplete;

    expect(
      sources.querySelector<HTMLButtonElement>('[data-rename-feed="f2"]')
        ?.disabled,
    ).toBe(false);
    sources.remove();
  });

  it("does not let a cancelled rename settle into a later editor", async () => {
    const sources = new IkSources();
    sources.feeds = [
      feed(),
      {
        ...feed(),
        id: "f2",
        title: "Second",
        url: "https://example.com/2.xml",
      },
    ];
    document.body.append(sources);
    await sources.updateComplete;

    const details: Array<Record<string, unknown>> = [];
    sources.addEventListener("ik-rename-feed", (event) => {
      details.push((event as CustomEvent<Record<string, unknown>>).detail);
    });

    sources
      .querySelector<HTMLButtonElement>('[data-rename-feed="f1"]')
      ?.click();
    await sources.updateComplete;
    const firstInput =
      sources.querySelector<HTMLInputElement>("#ik-title-input-f1")!;
    firstInput.value = "One";
    firstInput.dispatchEvent(new Event("input", { bubbles: true }));
    sources
      .querySelector("form.ik-source-title")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await sources.updateComplete;

    firstInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await sources.updateComplete;
    sources
      .querySelector<HTMLButtonElement>('[data-rename-feed="f2"]')
      ?.click();
    await sources.updateComplete;

    const settled = (
      details[0]!.settle as (result: { ok: boolean; error?: string }) => boolean
    )({ ok: false, error: "disk" });
    await sources.updateComplete;

    expect(settled).toBe(false);
    expect(sources.querySelector("#ik-title-input-f2")).not.toBeNull();
    expect(sources.querySelector(".ik-source-title__error")).toBeNull();
    sources.remove();
  });

  it("cancels the editor with Escape", async () => {
    const sources = new IkSources();
    sources.feeds = [feed()];
    document.body.append(sources);
    await sources.updateComplete;

    sources
      .querySelector<HTMLButtonElement>('[data-rename-feed="f1"]')
      ?.click();
    await sources.updateComplete;
    const input =
      sources.querySelector<HTMLInputElement>("#ik-title-input-f1")!;
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await sources.updateComplete;

    expect(sources.querySelector("#ik-title-input-f1")).toBeNull();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        sources.querySelector('[data-rename-feed="f1"]'),
      ),
    );
    sources.remove();
  });
});

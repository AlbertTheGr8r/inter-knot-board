// @vitest-environment jsdom
import "@ui-sdk/web/tabs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Article, JournalEntry } from "../data/types";
import { IkPostDialog } from "./ik-post-dialog";

beforeAll(() => {
  if (!Element.prototype.getAnimations) {
    Object.defineProperty(Element.prototype, "getAnimations", {
      configurable: true,
      value: () => [],
    });
  }
});

class TestDialog extends HTMLElement {}
customElements.define("ui-dialog", TestDialog);

const resizeObservers: Array<{
  observe: ReturnType<typeof vi.fn>;
  unobserve: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}> = [];

class TestResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();

  constructor() {
    resizeObservers.push(this);
  }
}

vi.stubGlobal("ResizeObserver", TestResizeObserver);

const article = (overrides: Partial<Article> = {}): Article => ({
  id: "a",
  feedId: "feed",
  feedTitle: "Feed",
  feedColor: "#f1d80a",
  author: "Author",
  authorColor: "#f1d80a",
  title: "Title",
  excerpt: "Excerpt",
  content: ["Body"],
  tag: "Notice",
  publishedAt: "2026-01-01T00:00:00.000Z",
  unread: false,
  starred: false,
  aspect: 1.2,
  minutes: 1,
  image: "https://example.com/a.jpg",
  comments: [],
  ...overrides,
});

const showDialog = (dialog: IkPostDialog): void => {
  dialog.querySelector("ui-dialog-content")?.removeAttribute("hidden");
  dialog.querySelector("ui-dialog-backdrop")?.removeAttribute("hidden");
};

const closeDialog = (dialog: IkPostDialog): void => {
  dialog
    .querySelector("ui-dialog")
    ?.dispatchEvent(
      new CustomEvent("openchange", { detail: { value: false } }),
    );
};

const entry = (overrides: Partial<JournalEntry> = {}): JournalEntry => ({
  id: "e1",
  articleId: "a",
  body: "A private note",
  createdAt: "2026-01-01T00:00:00.000Z",
  articleTitle: "Title",
  feedTitle: "Feed",
  articlePublishedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("IkPostDialog description", () => {
  it("uses the meta line as the dialog description", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    document.body.append(dialog);
    await dialog.updateComplete;

    const description = dialog.querySelector("ui-dialog-description");
    expect(description).not.toBeNull();
    expect(description?.querySelector(".ik-post__meta")?.textContent).toContain(
      "min read",
    );
    dialog.remove();
  });
});

describe("IkPostDialog rail tabs", () => {
  const comment = {
    id: "c1",
    author: "Mika",
    color: "#f1d80a",
    text: "First note",
    likes: 3,
  };

  const renderTabs = async (): Promise<IkPostDialog> => {
    const dialog = new IkPostDialog();
    dialog.article = article({ comments: [comment] });
    dialog.journalEntries = [entry()];
    dialog.rail = "comments";
    document.body.append(dialog);
    await dialog.updateComplete;
    await customElements.whenDefined("ui-tabs");
    await vi.waitFor(() => {
      expect(
        dialog
          .querySelector('ui-tabs-tab[value="comments"] button')
          ?.getAttribute("aria-controls"),
      ).toBeTruthy();
    });
    return dialog;
  };

  it("wires each tab to a labelled panel", async () => {
    const dialog = await renderTabs();

    const commentsTab = dialog.querySelector<HTMLButtonElement>(
      'ui-tabs-tab[value="comments"] button',
    );
    const journalTab = dialog.querySelector<HTMLButtonElement>(
      'ui-tabs-tab[value="journal"] button',
    );
    const commentsPanel = dialog.querySelector(
      'ui-tabs-panel[value="comments"]',
    );
    const journalPanel = dialog.querySelector('ui-tabs-panel[value="journal"]');

    expect(commentsTab?.getAttribute("aria-controls")).toBe(commentsPanel?.id);
    expect(journalTab?.getAttribute("aria-controls")).toBe(journalPanel?.id);
    expect(commentsPanel?.getAttribute("aria-labelledby")).toBe(
      commentsTab?.id,
    );
    expect(journalPanel?.getAttribute("aria-labelledby")).toBe(journalTab?.id);
    expect(commentsPanel?.hasAttribute("hidden")).toBe(false);
    expect(journalPanel?.hasAttribute("hidden")).toBe(true);

    dialog.remove();
  });

  it("switches rails on a tabs valuechange", async () => {
    const dialog = await renderTabs();

    dialog
      .querySelector("ui-tabs")
      ?.dispatchEvent(
        new CustomEvent("valuechange", { detail: { value: "journal" } }),
      );
    await dialog.updateComplete;

    expect(dialog.rail).toBe("journal");
    dialog.remove();
  });
});

describe("IkPostDialog journal deletion", () => {
  it("asks before deleting a journal entry", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.journalEntries = [entry()];
    dialog.rail = "journal";
    document.body.append(dialog);
    await dialog.updateComplete;

    const deleted: Array<{ entryId: string; operationId: string }> = [];
    dialog.addEventListener("ik-journal-delete", (event) => {
      deleted.push(
        (event as CustomEvent<{ entryId: string; operationId: string }>).detail,
      );
    });

    dialog.querySelector<HTMLButtonElement>('[data-ask-delete="e1"]')?.click();
    await dialog.updateComplete;

    expect(deleted).toEqual([]);
    expect(dialog.querySelector('[data-confirm-delete="e1"]')).not.toBeNull();

    dialog
      .querySelector<HTMLButtonElement>('[data-confirm-delete="e1"]')
      ?.click();
    await dialog.updateComplete;

    expect(deleted).toHaveLength(1);
    expect(deleted[0].entryId).toBe("e1");
    expect(deleted[0].operationId).toBeTruthy();
    dialog.remove();
  });
});

describe("IkPostDialog dirty draft", () => {
  it("guards a dirty draft against dismissal", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.rail = "journal";
    dialog.journalComposerOpen = true;
    dialog.journalDraft = "half-written";
    document.body.append(dialog);
    await dialog.updateComplete;

    const ui = dialog.querySelector("ui-dialog");
    expect(ui?.getAttribute("dismissible")).toBe("false");

    ui?.dispatchEvent(new Event("dismissattempt"));
    await dialog.updateComplete;
    expect(dialog.querySelector("[data-keep-editing]")).not.toBeNull();
    expect(dialog.journalDraft).toBe("half-written");

    dialog.querySelector<HTMLButtonElement>("[data-keep-editing]")?.click();
    await dialog.updateComplete;
    expect(dialog.querySelector("[data-keep-editing]")).toBeNull();
    expect(dialog.journalDraft).toBe("half-written");

    ui?.dispatchEvent(new Event("dismissattempt"));
    await dialog.updateComplete;
    dialog
      .querySelector<HTMLButtonElement>(".ik-post__discard-button")
      ?.click();
    await dialog.updateComplete;

    expect(dialog.journalDraft).toBe("");
    expect(dialog.journalComposerOpen).toBe(false);
    dialog.remove();
  });

  it("keeps a clean composer dismissible", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.rail = "journal";
    dialog.journalComposerOpen = true;
    dialog.journalDraft = "   ";
    document.body.append(dialog);
    await dialog.updateComplete;

    expect(dialog.querySelector("ui-dialog")?.hasAttribute("dismissible")).toBe(
      false,
    );
    dialog.remove();
  });
});

describe("IkPostDialog submission identity", () => {
  it("ignores a result for another submission", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.rail = "journal";
    dialog.journalComposerOpen = true;
    dialog.journalDraft = "half-written";
    document.body.append(dialog);
    await dialog.updateComplete;

    let submissionId = "";
    dialog.addEventListener("ik-journal-add", (event) => {
      submissionId = (event as CustomEvent<{ submissionId: string }>).detail
        .submissionId;
    });

    dialog
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await dialog.updateComplete;

    expect(dialog.journalSaving).toBe(true);
    expect(submissionId).toBeTruthy();

    dialog.notifyJournalSaved("another-submission");
    expect(dialog.journalDraft).toBe("half-written");
    expect(dialog.journalSaving).toBe(true);

    dialog.notifyJournalSaved(submissionId);
    expect(dialog.journalDraft).toBe("");
    expect(dialog.journalSaving).toBe(false);
    dialog.remove();
  });
});

describe("IkPostDialog delete failure", () => {
  it("shows a retry and keeps focus in the dialog", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.journalEntries = [entry()];
    dialog.rail = "journal";
    document.body.append(dialog);
    await dialog.updateComplete;
    showDialog(dialog);

    let operationId = "";
    dialog.addEventListener("ik-journal-delete", (event) => {
      operationId = (event as CustomEvent<{ operationId: string }>).detail
        .operationId;
    });

    dialog.querySelector<HTMLButtonElement>('[data-ask-delete="e1"]')?.click();
    await dialog.updateComplete;
    dialog
      .querySelector<HTMLButtonElement>('[data-confirm-delete="e1"]')
      ?.click();
    await dialog.updateComplete;

    dialog.notifyJournalDeleteFailed(
      operationId,
      "Could not delete that note.",
    );
    await dialog.updateComplete;

    expect(dialog.querySelector("[data-retry-delete]")).not.toBeNull();
    expect(dialog.journalDeleteError?.entryId).toBe("e1");

    dialog.querySelector<HTMLButtonElement>("[data-retry-delete]")?.click();
    await dialog.updateComplete;

    expect(dialog.journalDeleteError).toBeNull();
    dialog.remove();
  });
});

describe("IkPostDialog discard guard lifecycle", () => {
  it("clears the discard prompt when the draft is cancelled", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.rail = "journal";
    dialog.journalComposerOpen = true;
    dialog.journalDraft = "draft";
    document.body.append(dialog);
    await dialog.updateComplete;

    dialog
      .querySelector("ui-dialog")
      ?.dispatchEvent(new Event("dismissattempt"));
    await dialog.updateComplete;
    expect(dialog.querySelector("[data-keep-editing]")).not.toBeNull();

    dialog
      .querySelector<HTMLButtonElement>(".ik-post__composer-cancel")
      ?.click();
    await dialog.updateComplete;
    expect(dialog.discardConfirm).toBe(false);

    dialog.querySelector<HTMLButtonElement>(".ik-post__journal")?.click();
    await dialog.updateComplete;
    expect(dialog.discardConfirm).toBe(false);
    dialog.remove();
  });

  it("disables the composer while a save is pending", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.rail = "journal";
    dialog.journalComposerOpen = true;
    dialog.journalDraft = "draft";
    document.body.append(dialog);
    await dialog.updateComplete;

    dialog
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await dialog.updateComplete;

    expect(
      dialog.querySelector<HTMLTextAreaElement>("#ik-journal-entry")?.disabled,
    ).toBe(true);
    expect(
      dialog.querySelector<HTMLButtonElement>(".ik-post__composer-cancel")
        ?.disabled,
    ).toBe(true);
    dialog.remove();
  });
});

describe("IkPostDialog pending operations", () => {
  it("blocks closing and deletes while a save is pending", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.journalEntries = [entry()];
    dialog.rail = "journal";
    dialog.journalComposerOpen = true;
    dialog.journalDraft = "draft";
    dialog.journalSaving = true;
    document.body.append(dialog);
    await dialog.updateComplete;
    showDialog(dialog);

    const close = dialog.querySelector<HTMLButtonElement>(".ik-post__close");
    expect(close?.disabled).toBe(true);
    close?.click();
    await dialog.updateComplete;
    expect(dialog.discardConfirm).toBe(false);

    dialog
      .querySelector("ui-dialog")
      ?.dispatchEvent(new Event("dismissattempt"));
    await dialog.updateComplete;
    expect(dialog.discardConfirm).toBe(false);

    const ask = dialog.querySelector<HTMLButtonElement>(
      '[data-ask-delete="e1"]',
    );
    expect(ask?.disabled).toBe(true);
    ask?.click();
    await dialog.updateComplete;
    expect(dialog.pendingDeleteId).toBeNull();
    dialog.remove();
  });

  it("returns focus to the ask button when a delete is cancelled", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.journalEntries = [entry()];
    dialog.rail = "journal";
    document.body.append(dialog);
    await dialog.updateComplete;
    showDialog(dialog);

    let deletes = 0;
    dialog.addEventListener("ik-journal-delete", () => {
      deletes += 1;
    });

    dialog.querySelector<HTMLButtonElement>('[data-ask-delete="e1"]')?.click();
    await dialog.updateComplete;
    dialog.querySelector<HTMLButtonElement>("[data-cancel-delete]")?.click();
    await dialog.updateComplete;

    expect(deletes).toBe(0);
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(
        dialog.querySelector('[data-ask-delete="e1"]'),
      );
    });
    dialog.remove();
  });

  it("focuses the retry and starts a new operation", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.journalEntries = [entry()];
    dialog.rail = "journal";
    document.body.append(dialog);
    await dialog.updateComplete;
    showDialog(dialog);

    const operations: string[] = [];
    dialog.addEventListener("ik-journal-delete", (event) => {
      operations.push(
        (event as CustomEvent<{ operationId: string }>).detail.operationId,
      );
    });

    dialog.querySelector<HTMLButtonElement>('[data-ask-delete="e1"]')?.click();
    await dialog.updateComplete;
    dialog
      .querySelector<HTMLButtonElement>('[data-confirm-delete="e1"]')
      ?.click();
    await dialog.updateComplete;

    dialog.notifyJournalDeleteFailed(
      operations[0]!,
      "Could not delete that note.",
    );
    await dialog.updateComplete;

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(
        dialog.querySelector("[data-retry-delete]"),
      );
    });

    dialog.querySelector<HTMLButtonElement>("[data-retry-delete]")?.click();
    await dialog.updateComplete;

    expect(operations).toHaveLength(2);
    expect(operations[1]).not.toBe(operations[0]);
    dialog.remove();
  });

  it("focuses the close button after deleting the last entry", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.journalEntries = [entry()];
    dialog.rail = "journal";
    document.body.append(dialog);
    await dialog.updateComplete;
    showDialog(dialog);

    let operationId = "";
    dialog.addEventListener("ik-journal-delete", (event) => {
      operationId = (event as CustomEvent<{ operationId: string }>).detail
        .operationId;
    });

    dialog.querySelector<HTMLButtonElement>('[data-ask-delete="e1"]')?.click();
    await dialog.updateComplete;
    dialog
      .querySelector<HTMLButtonElement>('[data-confirm-delete="e1"]')
      ?.click();
    await dialog.updateComplete;

    dialog.journalEntries = [];
    await dialog.updateComplete;
    dialog.notifyJournalDeleteSaved(operationId);

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(
        dialog.querySelector(".ik-post__close"),
      );
    });
    dialog.remove();
  });

  it("stays non-dismissible while a delete is pending", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.journalEntries = [entry()];
    dialog.rail = "journal";
    document.body.append(dialog);
    await dialog.updateComplete;

    dialog.querySelector<HTMLButtonElement>('[data-ask-delete="e1"]')?.click();
    await dialog.updateComplete;
    dialog
      .querySelector<HTMLButtonElement>('[data-confirm-delete="e1"]')
      ?.click();
    await dialog.updateComplete;

    expect(dialog.querySelector("ui-dialog")?.getAttribute("dismissible")).toBe(
      "false",
    );

    dialog
      .querySelector("ui-dialog")
      ?.dispatchEvent(new Event("dismissattempt"));
    await dialog.updateComplete;

    expect(dialog.discardConfirm).toBe(false);
    expect(dialog.querySelector("ui-dialog")?.getAttribute("dismissible")).toBe(
      "false",
    );
    dialog.remove();
  });
});

describe("IkPostDialog lifecycle", () => {
  it("reports closes after the element reconnects", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    document.body.append(dialog);
    await dialog.updateComplete;

    const closed = vi.fn();
    dialog.addEventListener("ik-post-closed", closed);

    closeDialog(dialog);
    expect(closed).toHaveBeenCalledTimes(1);

    dialog.remove();
    document.body.append(dialog);
    await dialog.updateComplete;

    closeDialog(dialog);
    expect(closed).toHaveBeenCalledTimes(2);
    dialog.remove();
  });

  it("does not attach listeners after an aborted upgrade", async () => {
    const dialog = new IkPostDialog();
    document.body.append(dialog);
    dialog.remove();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const closed = vi.fn();
    dialog.addEventListener("ik-post-closed", closed);
    closeDialog(dialog);
    expect(closed).not.toHaveBeenCalled();

    document.body.append(dialog);
    await dialog.updateComplete;
    closeDialog(dialog);
    expect(closed).toHaveBeenCalledTimes(1);
    dialog.remove();
  });

  it("disconnects the media observer when the dialog closes", async () => {
    const baseline = resizeObservers.length;
    const dialog = new IkPostDialog();
    document.body.append(dialog);
    await dialog.updateComplete;
    await dialog.open(article());

    await vi.waitFor(() => {
      expect(resizeObservers.length).toBeGreaterThan(baseline);
    });
    const observer = resizeObservers.at(-1)!;

    closeDialog(dialog);

    expect(observer.disconnect).toHaveBeenCalled();
    dialog.remove();
  });

  it("does not re-observe panes after a close with a dirty composer", async () => {
    const dialog = new IkPostDialog();
    document.body.append(dialog);
    await dialog.updateComplete;
    await dialog.open(article());
    await vi.waitFor(() => {
      expect(resizeObservers.length).toBeGreaterThan(0);
    });

    dialog.journalComposerOpen = true;
    await dialog.updateComplete;
    const countAtClose = resizeObservers.length;

    closeDialog(dialog);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(resizeObservers.length).toBe(countAtClose);
    dialog.remove();
  });
});

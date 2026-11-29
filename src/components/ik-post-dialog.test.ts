// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Article, JournalEntry } from "../data/types";
import { IkPostDialog } from "./ik-post-dialog";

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

describe("IkPostDialog journal deletion", () => {
  it("asks before deleting a journal entry", async () => {
    const dialog = new IkPostDialog();
    dialog.article = article();
    dialog.journalEntries = [entry()];
    dialog.rail = "journal";
    document.body.append(dialog);
    await dialog.updateComplete;

    const deleted: string[] = [];
    dialog.addEventListener("ik-journal-delete", (event) => {
      deleted.push((event as CustomEvent<string>).detail);
    });

    dialog.querySelector<HTMLButtonElement>('[data-ask-delete="e1"]')?.click();
    await dialog.updateComplete;

    expect(deleted).toEqual([]);
    expect(dialog.querySelector('[data-confirm-delete="e1"]')).not.toBeNull();

    dialog
      .querySelector<HTMLButtonElement>('[data-confirm-delete="e1"]')
      ?.click();
    await dialog.updateComplete;

    expect(deleted).toEqual(["e1"]);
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

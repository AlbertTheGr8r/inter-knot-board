// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { IkSources } from "./ik-sources";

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

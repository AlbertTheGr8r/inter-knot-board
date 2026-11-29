// @vitest-environment jsdom
import { render } from "lit";
import { describe, expect, it } from "vitest";
import { avatar } from "./avatar";

describe("avatar", () => {
  it("renders the SDK avatar with a lazy, low-priority image", () => {
    const host = document.createElement("div");
    render(
      avatar({
        name: "Ada",
        src: "https://example.com/a.png",
        color: "#f1d80a",
      }),
      host,
    );

    const root = host.querySelector("ui-avatar");
    expect(root).not.toBeNull();
    expect(root?.getAttribute("aria-hidden")).toBe("true");
    expect(root?.getAttribute("class")).toContain("ik-avatar");
    expect(root?.getAttribute("style")).toContain("--ik-avatar:#f1d80a");

    const image = host.querySelector<HTMLImageElement>(".ik-avatar__image");
    expect(image).not.toBeNull();
    expect(image?.getAttribute("loading")).toBe("lazy");
    expect(image?.getAttribute("fetchpriority")).toBe("low");
    expect(image?.getAttribute("decoding")).toBe("async");
    expect(image?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(image?.getAttribute("alt")).toBe("");

    expect(host.querySelector("ui-avatar-fallback")?.textContent).toBe("A");
  });

  it("uses an eager, automatic-priority image when requested", () => {
    const host = document.createElement("div");
    render(
      avatar({
        name: "Ada",
        src: "https://example.com/a.png",
        loading: "eager",
      }),
      host,
    );

    const image = host.querySelector<HTMLImageElement>(".ik-avatar__image");
    expect(image?.getAttribute("loading")).toBe("eager");
    expect(image?.getAttribute("fetchpriority")).toBe("auto");
  });

  it("keeps the initials when there is no image", () => {
    const host = document.createElement("div");
    render(avatar({ name: "Proxy", fallback: "PX" }), host);

    expect(host.querySelector(".ik-avatar__image")).toBeNull();
    expect(host.querySelector("ui-avatar-fallback")?.textContent).toBe("PX");
    expect(host.querySelector("ui-avatar")).not.toBeNull();
  });
});

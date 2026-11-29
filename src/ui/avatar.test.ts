// @vitest-environment jsdom
import { render } from "lit";
import { describe, expect, it } from "vitest";
import { avatar } from "./avatar";

describe("avatar", () => {
  it("hides a broken image and reveals a replacement after it loads", () => {
    const host = document.createElement("div");
    render(avatar({ name: "Ada", src: "https://example.com/a.png" }), host);

    const image = host.querySelector<HTMLImageElement>(".ik-avatar__image");
    expect(image).not.toBeNull();

    image!.dispatchEvent(new Event("error"));
    expect(image!.hidden).toBe(true);

    image!.dispatchEvent(new Event("load"));
    expect(image!.hidden).toBe(false);
  });
});

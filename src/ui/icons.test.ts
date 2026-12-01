// @vitest-environment jsdom
import { render, type TemplateResult } from "lit";
import { describe, expect, it } from "vitest";
import * as icons from "./icons";

const outlineIcons = ["trashIcon", "closeIcon", "externalIcon"] as const;

const filledIcons = [
  "clockIcon",
  "refreshIcon",
  "triangleDownIcon",
  "triangleUpIcon",
  "penIcon",
  "journalIcon",
  "lockIcon",
  "heartIcon",
  "starIcon",
  "gearIcon",
  "infoIcon",
  "eyeIcon",
] as const;

function draw(icon: TemplateResult): HTMLElement {
  const host = document.createElement("div");
  render(icon, host);
  return host;
}

describe("icons", () => {
  it("uses the shared weight class for every outline icon", () => {
    for (const name of outlineIcons) {
      const host = draw(icons[name]);
      const svg = host.querySelector("svg");
      expect(svg?.classList.contains("ik-icon"), name).toBe(true);
      expect(host.querySelectorAll("[stroke-width]").length, name).toBe(0);
    }
  });

  it("keeps filled icons free of the shared stroke class", () => {
    for (const name of filledIcons) {
      const host = draw(icons[name]);
      expect(host.querySelector("svg")?.classList.contains("ik-icon")).toBe(
        false,
      );
    }
  });

  it("gives every filled glyph a black outline except the refresh arrow", () => {
    for (const name of filledIcons) {
      if (name === "refreshIcon") continue;
      const host = draw(icons[name]);
      const svg = host.querySelector("svg");
      expect(svg?.getAttribute("stroke"), name).toBe("#000");
      expect(svg?.getAttribute("stroke-width"), name).toBe("1.4");
    }
  });

  it("draws the pencil as one simplified silhouette", () => {
    const host = draw(icons.penIcon);
    expect(host.querySelectorAll("path")).toHaveLength(1);
  });
});

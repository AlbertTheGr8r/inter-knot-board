// @vitest-environment jsdom
import { render, type TemplateResult } from "lit";
import { describe, expect, it } from "vitest";
import * as icons from "./icons";

const outlineIcons = [
  "clockIcon",
  "refreshIcon",
  "gearIcon",
  "chevronDownIcon",
  "chevronUpIcon",
  "penIcon",
  "lockIcon",
  "bookIcon",
  "trashIcon",
  "closeIcon",
  "externalIcon",
  "infoIcon",
  "expandIcon",
] as const;

const filledIcons = [
  "triangleDownIcon",
  "triangleUpIcon",
  "heartIcon",
  "starIcon",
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

  it("keeps filled icons free of the stroke class", () => {
    for (const name of filledIcons) {
      const host = draw(icons[name]);
      expect(host.querySelector("svg")?.classList.contains("ik-icon")).toBe(
        false,
      );
    }
  });

  it("keeps the badge clock at its intentional heavy weight", () => {
    const host = draw(icons.badgeClockIcon);
    expect(host.querySelector("svg")?.classList.contains("ik-icon")).toBe(
      false,
    );
    expect(host.querySelector("circle")?.getAttribute("stroke-width")).toBe(
      "5.6",
    );
  });

  it("draws the pencil as one simplified silhouette", () => {
    const host = draw(icons.penIcon);
    expect(host.querySelectorAll("path")).toHaveLength(1);
  });
});

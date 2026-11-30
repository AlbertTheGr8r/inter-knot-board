import { describe, expect, it } from "vitest";
import { isCardFullyVisible, isCardMostlyVisible } from "./read-on-scroll";

describe("isCardFullyVisible", () => {
  it("requires the whole card when it fits in the reading area", () => {
    expect(
      isCardFullyVisible({
        cardHeight: 400,
        visibleHeight: 400,
        rootHeight: 800,
      }),
    ).toBe(true);
    expect(
      isCardFullyVisible({
        cardHeight: 400,
        visibleHeight: 399,
        rootHeight: 800,
      }),
    ).toBe(false);
  });

  it("accepts a tall card that fills the reading area", () => {
    expect(
      isCardFullyVisible({
        cardHeight: 1200,
        visibleHeight: 800,
        rootHeight: 800,
      }),
    ).toBe(true);
  });

  it("rejects empty or partial tall cards", () => {
    expect(
      isCardFullyVisible({
        cardHeight: 1200,
        visibleHeight: 500,
        rootHeight: 800,
      }),
    ).toBe(false);
    expect(
      isCardFullyVisible({
        cardHeight: 0,
        visibleHeight: 0,
        rootHeight: 800,
      }),
    ).toBe(false);
  });
});

describe("isCardMostlyVisible", () => {
  it("accepts 80% of a card that fits", () => {
    expect(
      isCardMostlyVisible({
        cardHeight: 400,
        visibleHeight: 320,
        rootHeight: 800,
      }),
    ).toBe(true);
    expect(
      isCardMostlyVisible({
        cardHeight: 400,
        visibleHeight: 319,
        rootHeight: 800,
      }),
    ).toBe(false);
  });

  it("accepts 80% of the reading area for a tall card", () => {
    expect(
      isCardMostlyVisible({
        cardHeight: 1200,
        visibleHeight: 640,
        rootHeight: 800,
      }),
    ).toBe(true);
    expect(
      isCardMostlyVisible({
        cardHeight: 1200,
        visibleHeight: 639,
        rootHeight: 800,
      }),
    ).toBe(false);
  });
});

import { describe, expect, it, vi } from "vitest";
import { memoizeOne } from "./memoize";

describe("memoizeOne", () => {
  it("computes once and returns the same reference for equal arguments", () => {
    const compute = vi.fn((label: string, count: number) => ({ label, count }));
    const memo = memoizeOne(compute);

    const first = memo("a", 1);

    expect(memo("a", 1)).toBe(first);
    expect(memo("a", 1)).toBe(first);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("recomputes when any argument changes", () => {
    const compute = vi.fn((label: string, count: number) => ({ label, count }));
    const memo = memoizeOne(compute);

    const first = memo("a", 1);
    const second = memo("b", 1);
    const third = memo("b", 2);

    expect(second).not.toBe(first);
    expect(third).not.toBe(second);
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("compares arguments by identity", () => {
    const compute = vi.fn((items: string[]) => items.length);
    const memo = memoizeOne(compute);

    const items = ["a"];
    memo(items);
    memo(items);
    memo([...items]);

    expect(compute).toHaveBeenCalledTimes(2);
  });
});

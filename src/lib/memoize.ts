/**
 * Keep the last result for the last arguments. Arguments are compared by
 * identity, so immutable state updates invalidate the cache and unrelated
 * renders reuse the previous reference.
 */
export function memoizeOne<Args extends unknown[], Result>(
  compute: (...args: Args) => Result,
): (...args: Args) => Result {
  let cached = false;
  let lastArgs: Args | null = null;
  let lastResult: Result;

  return (...args: Args): Result => {
    if (
      cached &&
      lastArgs !== null &&
      lastArgs.length === args.length &&
      lastArgs.every((arg, index) => Object.is(arg, args[index]))
    ) {
      return lastResult;
    }

    const result = compute(...args);
    lastArgs = args;
    lastResult = result;
    cached = true;
    return result;
  };
}

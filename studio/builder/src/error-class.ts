/** What a fixer was refused with, as kinds of problem: how the build tells "the same problem again" from progress. */

/**
 * A checker error as a kind of problem: where it is (indices dropped, only the last key kept) and what it says, with its
 * quoted names, numbers and "did you mean" left out. Two refusals of one kind are the same problem tried again, whatever
 * the fixer guessed this time ("location.lat", "$p.location.lat", "locationLat" are one kind).
 */
export function errorClass(e: string): string {
  const at = e.indexOf(': ');
  const where = at > 0 ? e.slice(0, at) : '';
  const what = at > 0 ? e.slice(at + 2) : e;
  const key = where.split('/').filter((x) => x && !/^\d+$/.test(x)).pop() ?? '';
  return `${key}: ${what.replace(/\s*\(did you mean[^)]*\)/g, '').replace(/"[^"]*"|`[^`]*`/g, '"…"').replace(/\d+(\.\d+)?/g, '#').trim()}`;
}
/** The kinds of problem in a list of errors, as one comparable string. */
export const classesOf = (errors: string[]) => [...new Set(errors.map(errorClass))].sort().join(' | ');

/**
 * Where errors are, as places (the error's path with its indices dropped). A place that still fails after a whole fixer
 * session, and after the next one, is the problem the fixers can't solve however they word their guess.
 */
export const placesOf = (errors: string[]) => new Set(errors.map((e) => (e.indexOf(': ') > 0 ? e.slice(0, e.indexOf(': ')) : e).split('/').filter((x) => x && !/^\d+$/.test(x)).join('/')));

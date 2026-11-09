/**
 * What several reads say together, for the state a screen shows in their place: still loading (the first time), failed (and why), being read
 * again, and one Try again that asks the failed ones again. Pure over what react-query's results carry.
 */
export type Readable = { isLoading: boolean; isError: boolean; error: unknown; isFetching: boolean; refetch: () => unknown };
export type Read = { loading: boolean; error: unknown; fetching: boolean; retry: () => void };

/** A read that is not failing: what a region of notices is given when there is nothing to say. */
export const NO_READ: Read = { loading: false, error: null, fetching: false, retry: () => undefined };

export function readOf(...queries: Readable[]): Read {
  const failed = queries.filter((q) => q.isError);
  return {
    loading: !failed.length && queries.some((q) => q.isLoading),
    error: failed.length ? failed[0].error : null,
    fetching: queries.some((q) => q.isFetching),
    retry: () => { for (const q of failed) void q.refetch(); },
  };
}

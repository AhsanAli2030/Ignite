import { useState } from 'react';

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

/**
 * `readOf` for the reads that ask again by themselves (the brief, every few seconds while it has failed): a failure stays told while it is asked again. react-query clears a failed
 * read's error the moment the next try starts when there is no data yet, so the sentence and Try again would give way to the loading state on every try and come back with the
 * answer (and focus with them). Held until a try answers: it then goes with the data, or is replaced by the next failure.
 * ponytail: if another read of the set is loading for the first time just as the held one answers, the old sentence stays for that moment; a held error for each read is the way out.
 */
export function useRead(...queries: Readable[]): Read {
  const read = readOf(...queries);
  const [told, setTold] = useState<unknown>(null);
  if (read.error && told !== read.error) setTold(read.error);
  else if (!read.error && !read.loading && told) setTold(null);
  return !read.error && read.loading && told ? { ...read, loading: false, error: told } : read;
}

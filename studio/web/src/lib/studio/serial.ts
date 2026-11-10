/** Runs jobs one at a time, in the order given. A job that throws goes to `failed`, and the jobs after it still run (a rejected chain would skip them all). */
export function serial() {
  let chain: Promise<unknown> = Promise.resolve();
  return (job: () => Promise<unknown>, failed: (e: unknown) => void) => { chain = chain.then(job).catch(failed); };
}

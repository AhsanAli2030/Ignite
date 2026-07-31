/** Options shared by the install / remove commands. */
export interface CommandOpts {
  dry?: boolean;
  force?: boolean;
  /** Target app tree — a generated project under gen-projects/<name>
   *  (defaults to the repo's real apps/). Projects are gitignored, so the
   *  dirty-tree guard is skipped when this is set. */
  root?: string;
}

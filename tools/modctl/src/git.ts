/** Minimal git helpers for the install/remove preflight guards. */
import { execa } from 'execa';
import { REPO } from './manifests';

/** True if `git status --porcelain` for the given repo-relative paths is empty. */
export async function isTreeClean(paths: string[]): Promise<boolean> {
  const { stdout } = await execa('git', ['status', '--porcelain', '--', ...paths], { cwd: REPO });
  return stdout.trim().length === 0;
}

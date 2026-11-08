'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SPEC_FILE_ABSENT, type SpecVersion } from 'studio-shared';
import type { SpecNode } from '@/lib/mock/studio/schemas';
import { StudioError, useJobs, useSpec, useSpecFile, type SpecAt } from '@/lib/studio/api';
import { versionTitles } from '@/lib/studio/changes';
import { diffLines, linesOf, type Diff } from '@/lib/studio/spec/diff';
import { compareOf, shownVersion } from '@/lib/studio/spec/versions';
import { prettyJson } from './json-view';
import type { CompareState } from './version-pick';

/** Every file path in the tree, in display order. */
const flatten = (nodes: SpecNode[]): string[] => nodes.flatMap((n) => (n.kind === 'dir' ? flatten(n.children ?? []) : [n.path]));
/** The version has no such file (not: the request failed). */
const absent = (e: unknown) => e instanceof StudioError && e.status === 404 && e.message === SPEC_FILE_ABSENT;

/** A file against the version before it: the diff, and that version's number. */
export type Compared = { diff: Diff; since: number };
/** What the document shows: a sentence (the file is not there, or nothing loaded), a markdown file, or a JSON one; each with its Compare when it is on. */
export type View =
  | { kind: 'say'; text: string }
  | { kind: 'md'; content: string; compare: Compared | null }
  | { kind: 'json'; content: string; compare: Compared | null };

const NONE: SpecVersion[] = [];

/**
 * The spec beside the map as the person reads it: which version (or the spec as a run that stopped left it), which file, and with
 * Compare on, the file against the version before it (or, for the stopped run, against the latest version). The versions come from the
 * API's list (the last list that loaded stays while a refetch fails); a version chosen that is no longer in it falls back to what is
 * shown first. Another version loading keeps the document on screen (`busy`) and swaps when it is there, so the page never jumps; a
 * file the version lacks, or one that did not load, is one sentence.
 */
export function useSpecDoc(slug: string) {
  const list = useSpec(slug);
  const versions = list.data?.versions ?? NONE;
  const current = list.data?.current ?? null;
  const latest = versions.at(-1)?.version;
  const [asked, setAsked] = useState<number | 'current' | null>(null);
  const viewing = shownVersion(versions, asked, current);
  // with no version the API answers with the spec as a stopped run left it, else the latest version: that is the list's own tree
  const tree = useSpec(slug, typeof viewing !== 'number' || (viewing === latest && !current) ? undefined : viewing);
  const files = useMemo(() => (tree.data?.tree ? flatten(tree.data.tree) : []), [tree.data]);
  const [chosen, setChosen] = useState<string | null>(null);
  const first = files.find((f) => f.startsWith('modules/')) ?? files.find((f) => f === 'README.md') ?? files[0] ?? null;
  // the file read first is kept as the one chosen, so a version whose files do not load still has a header and its pickers
  if (chosen === null && first) setChosen(first);
  const path = chosen ?? first;

  // a job that started, passed or stopped changes what there is to read (a version, or a run that stopped): read the list again when the jobs change
  const { data: jobs } = useJobs(slug);
  const jobsNow = jobs?.map((j) => `${j.id}:${j.status}`).join(',');
  const jobsThen = useRef<string | undefined>(undefined);
  const { refetch } = list;
  useEffect(() => {
    if (jobsNow === undefined) return;
    if (jobsThen.current !== undefined && jobsThen.current !== jobsNow && list.data) void refetch();
    jobsThen.current = jobsNow;
  }, [jobsNow, list.data, refetch]);

  // Compare reads this version's file against the one before it, and a stopped run's against the latest version, when that one was kept
  const { can, why, base } = compareOf(versions, viewing);
  const [compare, setCompare] = useState(false);
  const comparing = compare && can;
  const at: SpecAt | undefined = viewing === 'current' ? { current: current!.jobId } : viewing;
  const cur = useSpecFile(slug, path, at);
  const old = useSpecFile(slug, path, comparing ? base : undefined, comparing);

  const isJson = !!path?.endsWith('.json');
  const now = cur.data?.content;
  const before = old.data?.content ?? (absent(old.error) ? '' : undefined);   // a file the earlier version lacks: all of it is new
  const diff = useMemo(() => (comparing && now !== undefined && before !== undefined
    ? diffLines(linesOf(isJson ? prettyJson(before) : before), linesOf(isJson ? prettyJson(now) : now)) : null), [comparing, now, before, isJson]);

  const failed = (!!cur.error && !absent(cur.error)) || (!tree.data && !!tree.error) || (comparing && !!old.error && !absent(old.error));
  const lacks = absent(cur.error);
  const view = useMemo((): View | null =>
    failed ? { kind: 'say', text: typeof viewing === 'number' ? 'That version didn’t load.' : 'This file didn’t open.' }
    : lacks ? { kind: 'say', text: typeof viewing === 'number' ? `This file isn’t in version ${viewing}.` : 'This file isn’t there.' }
    : now === undefined ? null
    : { kind: isJson ? 'json' : 'md', content: now, compare: diff && base !== undefined ? { diff, since: base } : null },
  [failed, lacks, viewing, now, isJson, diff, base]);
  // a version, or Compare, on its way: the document that is there stays until the new one is
  const busy = tree.isPlaceholderData || cur.isPlaceholderData || (comparing && (old.isPlaceholderData || old.isPending));
  const [held, setHeld] = useState<View | null>(null);
  if (!busy && held !== view) setHeld(view);

  const pick = useCallback((v: number | 'current') => {
    setAsked(v);
    setCompare((c) => c && compareOf(versions, v).can);   // picking one with nothing to compare with turns Compare off
  }, [versions]);
  const toggle = useCallback(() => setCompare((c) => !c), []);
  const state: CompareState = { on: comparing, can, why, base, toggle };

  return {
    versions, current, viewing, titles: useMemo(() => versionTitles(versions), [versions]), pick, compare: state,
    files, path, choose: setChosen, busy,
    body: busy && held ? held : view,
    /** Nothing to show: the words for it (none yet while the first load is on its way); null when there is a file. */
    empty: path ? null : list.data ? 'No spec yet' : list.error ? 'The spec didn’t load.' : '',
  };
}

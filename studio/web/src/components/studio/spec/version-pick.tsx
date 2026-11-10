'use client';

import type { SpecCurrent, SpecVersion } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { stoppedTitle, whenOf } from '@/lib/studio/changes';
import { useListbox } from './use-listbox';

const KIND_ICON = { build: 'cube', change: 'pencil-simple' } as const;
/** SpecDoc draws the time as "Today 10:42". */
const when = (at: string) => whenOf(at).replace(',', '');

/** Compare's state: on, whether it can be (`why` is the tooltip when it cannot), and the version it reads against (`base`). */
export type CompareState = { on: boolean; can: boolean; why: string; base?: number; toggle: () => void };

/**
 * SpecDoc's version picker and its Compare button (`plan-spec.js` `pickHtml`), in the header of a spec file: "Version N" opens the
 * versions newest first, a check on the one viewed, the time on the right and what it was under it. A version that was made before
 * versions were kept is listed but off, with the reason. When a run stopped after the latest version, a row above them, "Where it
 * stopped", is the spec as that run left it: not a version, so it has no number, and it is what is shown first. Compare is a toggle
 * (`aria-pressed`); with nothing to compare with it is `aria-disabled` and says why.
 */
export function VersionPick({ versions, viewing, current, titles, onPick, compare }: {
  versions: readonly SpecVersion[]; viewing: number | 'current'; current: SpecCurrent | null; titles: ReadonlyMap<number, string>; onPick: (v: number | 'current') => void; compare: CompareState;
}) {
  const { open, btn, menu, close, toggle, wrapper, menuProps } = useListbox('s-plan-versions');
  const latest = versions.at(-1)?.version;
  // a list that has builds or changes in it gives each its icon; the rows without one keep its place, so every label starts at the same x
  const mixed = versions.some((v) => v.kind !== 'plan');
  const gap = mixed ? <span className="s-plan-versions__gap" aria-hidden="true" /> : null;
  const pick = (e: { detail: number }, v: number | 'current') => { close(e.detail === 0); if (v !== viewing) onPick(v); };
  return (
    <>
      <div className="k-specdoc__pick k-specdoc__pick--head s-plan-versions" {...wrapper}>
        <button ref={btn} type="button" className="k-btn k-btn--secondary k-btn--sm" aria-haspopup="listbox" aria-expanded={open} onClick={toggle}>
          <span className="k-btn__label"><span>{viewing === 'current' ? 'Where it stopped' : `Version ${viewing}`}</span><Icon name="caret-up-down" size="sm" /></span>
        </button>
        <div ref={menu} className="k-specdoc__menu k-specdoc__menu--scroll" role="listbox" aria-label="Versions" {...menuProps}>
          {current && (
            <button type="button" className="k-specdoc__opt" role="option" aria-selected={viewing === 'current'} onClick={(e) => pick(e, 'current')}>
              <Icon name="check" size="sm" />
              <span className="k-specdoc__opt-t">Where it stopped</span>
              <span className="k-specdoc__opt-w">{when(current.at)}</span>
              <span className="k-specdoc__opt-d" data-trunc>{gap}Not a version · {stoppedTitle(current)}</span>
            </button>
          )}
          {[...versions].reverse().map((v) => {
            // the latest is always there to read: made before versions were kept, it is the spec as it is
            const off = !v.kept && v.version !== latest;
            return (
              <button
                key={v.version} type="button" className="k-specdoc__opt" role="option" aria-selected={v.version === viewing} aria-disabled={off ? true : undefined}
                {...(off ? tip('Made before versions were kept') : {})}
                onClick={(e) => { if (!off) pick(e, v.version); }}
              >
                <Icon name="check" size="sm" />
                <span className="k-specdoc__opt-t">Version {v.version}</span>
                <span className="k-specdoc__opt-w">{when(v.at)}</span>
                <span className="k-specdoc__opt-d" data-trunc>
                  {v.kind === 'plan' ? gap : <Icon name={KIND_ICON[v.kind]} size="sm" className="s-plan-versions__kind" />}{titles.get(v.version)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <button
        type="button" className="k-iconbtn k-specdoc__compare" aria-label={`Compare with version ${compare.base ?? 1}`} {...tip(compare.can ? `Compare with version ${compare.base}` : compare.why)}
        aria-pressed={compare.on} aria-disabled={compare.can ? undefined : true} onClick={() => { if (compare.can) compare.toggle(); }}
      >
        <Icon name="git-diff" />
      </button>
    </>
  );
}

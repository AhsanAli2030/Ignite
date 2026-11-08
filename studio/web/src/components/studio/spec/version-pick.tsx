'use client';

import type { SpecVersion } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { whenOf } from '@/lib/studio/changes';
import { useListbox } from './use-listbox';

const KIND_ICON = { build: 'cube', change: 'pencil-simple' } as const;

/** Why Compare is off, in the tooltip (`plan-spec.js`: "Nothing earlier to compare with"). */
export type CompareState = { on: boolean; can: boolean; why: string; toggle: () => void };

/**
 * SpecDoc's version picker and its Compare button (`plan-spec.js` `pickHtml`), in the header of a spec file: "Version N" opens the
 * versions newest first, a check on the one viewed, the time on the right and what it was under it. A version that was made before
 * versions were kept is listed but off, with the reason. Compare is a toggle (`aria-pressed`); with nothing to compare with it is
 * `aria-disabled` and says why.
 */
export function VersionPick({ versions, version, titles, onPick, compare }: { versions: readonly SpecVersion[]; version: number; titles: ReadonlyMap<number, string>; onPick: (v: number) => void; compare: CompareState }) {
  const { open, btn, menu, close, toggle, wrapper, menuProps } = useListbox('s-plan-versions');
  const latest = versions.at(-1)?.version;
  const earlier = version - 1;
  return (
    <>
      <div className="k-specdoc__pick s-plan-versions" {...wrapper}>
        <button ref={btn} type="button" className="k-btn k-btn--secondary k-btn--sm" aria-haspopup="listbox" aria-expanded={open} onClick={toggle}>
          <span className="k-btn__label"><span>Version {version}</span><Icon name="caret-up-down" size="sm" /></span>
        </button>
        <div ref={menu} className="k-specdoc__menu" role="listbox" aria-label="Versions" {...menuProps}>
          {[...versions].reverse().map((v) => {
            // the latest is always there to read: made before versions were kept, it is the spec as it is
            const off = !v.kept && v.version !== latest;
            return (
              <button
                key={v.version} type="button" className="k-specdoc__opt" role="option" aria-selected={v.version === version} aria-disabled={off ? true : undefined}
                {...(off ? tip('Made before versions were kept') : {})}
                onClick={(e) => { if (off) return; close(e.detail === 0); if (v.version !== version) onPick(v.version); }}
              >
                <Icon name="check" size="sm" />
                <span className="k-specdoc__opt-t">Version {v.version}</span>
                <span className="k-specdoc__opt-w">{whenOf(v.at).replace(',', '')}</span>
                <span className="k-specdoc__opt-d" data-trunc>
                  {v.kind !== 'plan' && <Icon name={KIND_ICON[v.kind]} size="sm" className="s-plan-versions__kind" />}{titles.get(v.version)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <button
        type="button" className="k-iconbtn k-specdoc__compare" aria-label={`Compare with version ${Math.max(earlier, 1)}`} {...tip(compare.can ? `Compare with version ${earlier}` : compare.why)}
        aria-pressed={compare.on} aria-disabled={compare.can ? undefined : true} onClick={() => { if (compare.can) compare.toggle(); }}
      >
        <Icon name="git-diff" />
      </button>
    </>
  );
}

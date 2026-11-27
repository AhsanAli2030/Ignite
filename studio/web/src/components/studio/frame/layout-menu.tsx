'use client';

import { Icon } from '@/components/kiln/icon';
import { Menu, MenuItem, MenuSep } from '@/components/kiln/menu';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useSplits, type Side } from '@/hooks/use-split';

/** The top bar's Layout menu (shell.js `layoutMenu`): every pane that can fold, checked while open; Swap sides; Reset layout. */
export function LayoutMenu({ onSwap, without }: { onSwap: () => void; /** A split with nothing to fold on this view (the conversation, on Build). */ without?: string }) {
  const splits = useSplits();
  const rows = splits.filter((s) => s.key !== without).flatMap((s) => (['a', 'b'] as Side[]).filter((k) => s.spec[k]).map((k) => ({ s, k, label: s.spec[k]!.label })));
  return (
    <Menu
      label="Layout"
      end
      trigger={(t) => <button type="button" className="k-iconbtn" aria-label="Layout" {...tip('Layout')} {...t}><Icon name="columns" /></button>}
    >
      {rows.map(({ s, k, label }) => <MenuItem key={`${s.key}:${k}`} label={label} checked={!s.folded(k)} keep onSelect={() => s.toggle(k)} />)}
      {rows.length > 0 && <MenuSep />}
      <MenuItem icon="arrows-left-right" label="Swap sides" keys={['⌘', '\\']} onSelect={onSwap} />
      <MenuItem icon="arrow-counter-clockwise" label="Reset layout" onSelect={() => splits.forEach((s) => s.reset())} />
    </Menu>
  );
}

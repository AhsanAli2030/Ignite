'use client';

/**
 * What a drag does, without dragging: a tile's (or an Archived row's) menu, Kiln's Menu. A quiet button on hover and on focus; a held
 * press that did not move opens it (the hand's `menu`). Open, Ask about it, Archive (Restore on an archived row). It is the keyboard and touch path.
 */
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { RefObject } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Menu, MenuItem } from '@/components/kiln/menu';
import { toast } from '@/components/kiln/toast';
import { hoverTile, pinnedProject } from './carry';
import { tip } from '@/components/kiln/tooltip-attrs';
import type { Project } from '@/lib/mock/studio/schemas';
import { keys, useArchiveProject } from '@/lib/studio/api';
import { actionFailed, whyFailed } from '@/lib/studio/failure';
import { homeHref } from '@/lib/studio/views';
import { askAbout } from './ask-about';

/** The three things a person can do with a project from Home, as the tile's drag and its menu both do them. `archive(false)` restores. Resolves true once it is done, false when it was refused, `gone` when the project is not there any more. */
export function useProjectActions(p: Project) {
  const router = useRouter();
  const qc = useQueryClient();
  const { mutateAsync } = useArchiveProject(p.slug);
  const archive = async (archived: boolean): Promise<boolean | 'gone'> => {
    try {
      await mutateAsync(archived);
    } catch (e) {
      toast.error(actionFailed(e, archived ? 'Studio couldn’t archive this project.' : 'Studio couldn’t restore this project.'));
      if (whyFailed(e) !== 'gone') return false;
      void qc.invalidateQueries({ queryKey: keys.projects });   // the list does not have it either
      return 'gone';
    }
    // the person's own act is not a change to hold back from the tile under the pointer (carry.ts): it is let go, and goes to its group now
    if (pinnedProject()?.slug === p.slug) hoverTile(null);
    // the list says so at once; the next read says it again
    if (archived) qc.setQueryData<Project[]>(keys.projects, (l) => l?.map((x) => (x.slug === p.slug ? { ...x, status: 'ARCHIVED' } : x)));
    toast({ text: `${archived ? 'Archived' : 'Restored'} ${p.name}`, kind: 'undo', onAct: () => { void archive(!archived); } });
    return true;
  };
  return {
    archive,
    open: () => router.push(homeHref(p)),
    ask: () => askAbout(p, qc),
  };
}

export function TileMenu({ p, actions, trigger }: { p: Project; actions: ReturnType<typeof useProjectActions>; trigger: RefObject<HTMLButtonElement | null> }) {
  const archived = p.status === 'ARCHIVED';
  return (
    <Menu
      label={`${p.name}: actions`}
      end
      className="s-tile__menu"
      trigger={(t) => (
        <button type="button" className="k-iconbtn k-iconbtn--xs s-tile__menubtn" aria-label={`Actions for ${p.name}`} {...tip('Actions')} {...t} ref={(el) => { t.ref.current = el; trigger.current = el; }}>
          <Icon name="dots-three" />
        </button>
      )}
    >
      <MenuItem icon="arrow-right" label="Open" onSelect={actions.open} />
      <MenuItem icon="chat-circle" label="Ask about it" onSelect={actions.ask} />
      <MenuItem icon={archived ? 'arrow-counter-clockwise' : 'archive'} label={archived ? 'Restore' : 'Archive'} onSelect={() => { void actions.archive(!archived); }} />
    </Menu>
  );
}

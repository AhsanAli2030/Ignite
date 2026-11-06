'use client';

/**
 * Home (home.html, home-first.html; spec §11.5): the page head, then the composer that starts something new above the
 * projects (ProjectList). With no projects at all it is the first visit: Studio's first question and three ideas. The list
 * polls, so a project whose status changes moves to its group while the page is open.
 */
import { PageHead } from '@/components/studio/frame/page-head';
import { HomeStart } from '@/components/studio/home/home-start';
import { ProjectList } from '@/components/studio/home/project-list';
import { tileState } from '@/components/studio/home/project-tile';
import { useProjects } from '@/lib/studio/api';
import '@/components/studio/home/home.css';

export default function Home() {
  const { data, error } = useProjects();
  // the piece in the kiln: the lead tile, where Cinder works
  const hot = (data ?? []).filter((p) => tileState(p) === 'building').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return (
    <>
      <PageHead />
      {data && !data.length ? (
        <div className="s-home-first"><HomeStart first /></div>
      ) : (data || error) && (
        <div className="s-home">
          <h1 className="k-sr">Home</h1>
          <div className="s-home-new"><HomeStart hot={hot?.slug ?? null} /></div>
          {data ? <ProjectList projects={data} /> : <p className="k-plist__empty">Your projects couldn’t be loaded; Studio will keep trying.</p>}
        </div>
      )}
    </>
  );
}

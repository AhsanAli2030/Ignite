'use client';

/**
 * Home (home.html, home-first.html; spec §11.5): the page head, then the composer that starts something new above the
 * projects (ProjectList), with beside it (HomeAside) what changed since the person was here, or the piece that forms from their words. With no projects at all it
 * is the first visit: Studio's first question, three ideas and the piece. The list
 * polls, so a project whose status changes moves to its group while the page is open. While the list is first read the page waits
 * (the composer is not drawn in a place it would then leave for the first-visit layout); if it cannot be read, the composer is
 * there and one sentence takes the list's place; if a read fails after it was read, the list stays, with a sentence over it.
 */
import { Notice } from '@/components/kiln/notice';
import { PageHead } from '@/components/studio/frame/page-head';
import { HomeAside } from '@/components/studio/home/home-aside';
import { HomeStart } from '@/components/studio/home/home-start';
import { ProjectList } from '@/components/studio/home/project-list';
import { ConnectionNote, useOnline } from '@/components/studio/states/connection';
import { Waiting } from '@/components/studio/states/states';
import { useProjects } from '@/lib/studio/api';
import { loadFailed, staleFailed, whyFailed } from '@/lib/studio/failure';
import '@/components/studio/home/home.css';

export default function Home() {
  const read = useProjects();
  const { data, error } = read;
  const online = useOnline();
  const again = whyFailed(error) === 'forbidden' ? undefined : { label: 'Try again', onClick: () => void read.refetch(), busy: read.isFetching };
  return (
    <>
      <PageHead />
      <ConnectionNote />
      {data && !data.length ? (
        <div className="s-home-first" data-k-fade><HomeStart first className="s-home-first__start" /></div>
      ) : !data && !error ? (
        <Waiting label="Loading your projects" className="s-wait--page" />
      ) : (
        <div className="s-home" data-k-fade>
          <h1 className="k-sr">Home</h1>
          <div className="s-home-new">
            <HomeStart className="s-home-new__start" />
            {data && <HomeAside projects={data} />}
          </div>
          {data ? (
            <>
              {error && online && <Notice kind="warning" action={again}>{staleFailed(error, 'Your projects')}</Notice>}   {/* offline says it already */}
              <ProjectList projects={data} />
            </>
          ) : <Notice kind="danger" action={again}>{loadFailed(error, 'Your projects')}</Notice>}
        </div>
      )}
    </>
  );
}

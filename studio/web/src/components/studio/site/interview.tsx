'use client';

/**
 * What a website's interview adds to the app's form interview (app/(app)/p/[slug]/page.tsx): the kit Studio chose
 * (film, depth, live 3D) and why, once it has, and the person's own material: their footage and 3D models (an upload
 * asks for that part) and their logo and photos. All optional; none of it blocks the form.
 */
import { useQueryClient } from '@tanstack/react-query';
import type { SiteBrief } from 'studio-shared';
import { siteKeys, useSite } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import { AssetChips, AttachButton } from './assets';
import { KitSummary } from './kit';
import { OwnModels } from './own-models';
import { OwnVideos } from './own-videos';

export function SiteInterviewExtras({ slug, brief, disabled, className }: { slug: string; brief: SiteBrief; disabled?: boolean; className?: string }) {
  const qc = useQueryClient();
  const { data: site } = useSite(slug);
  const assets = site?.assets ?? [];
  return (
    <div className={cn('space-y-4', className)} aria-disabled={disabled || undefined}>
      {brief.kit.decided && (
        <div className="rounded-lg border border-border bg-card px-4 py-3">
          <div className="studio-eyebrow mb-1.5">From the kit</div>
          <KitSummary brief={brief} />
          <p className="mt-2 text-meta text-faint">Want more or less of it? Say so in your answers (“a short film of the kitchen”, “no 3D”), and Studio follows your words.</p>
        </div>
      )}
      <div className="space-y-3 rounded-lg border border-border bg-card px-4 py-3">
        <p className="text-meta text-muted-foreground">Have material of your own? Studio uses it first.</p>
        <OwnVideos slug={slug} />
        <OwnModels slug={slug} />
        <div className="flex flex-wrap items-center gap-2">
          {assets.length > 0 && <AssetChips slug={slug} assets={assets} />}
          <AttachButton slug={slug} hasLogo={assets.some((a) => a.kind === 'logo')} onDone={() => void qc.invalidateQueries({ queryKey: siteKeys.site(slug) })} />
        </div>
      </div>
    </div>
  );
}

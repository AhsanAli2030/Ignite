import { IdeaMark } from '@/components/idea-mark';

const TONES = {
  canvas: 'bg-canvas text-ink',
  surface: 'bg-surface text-ink',
  accent: 'bg-accent text-accent-ink',
} as const;

export function SoftTile({
  name,
  line,
  pill,
  doodle = 'speck',
  tone = 'surface',
  wide = false,
}: {
  name: string;
  line?: string;
  pill?: string;
  doodle?: 'leaf' | 'star' | 'cloud' | 'speck' | 'bowl';
  tone?: keyof typeof TONES;
  wide?: boolean;
}) {
  return (
    <div className={`flex min-h-40 flex-col justify-between gap-3 rounded-site p-5 ${TONES[tone]} ${wide ? 'col-span-2' : ''}`}>
      <IdeaMark kind={doodle} className="h-10 w-10" />
      <div>
        <p className="font-heading text-xl">{name}</p>
        {line ? <p className="mt-1 text-sm">{line}</p> : null}
        {pill ? <span className="mt-3 inline-flex rounded-full bg-canvas px-3 py-1 text-sm text-ink">{pill}</span> : null}
      </div>
    </div>
  );
}

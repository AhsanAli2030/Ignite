import type { ReactNode } from 'react';
import { Container, Photo, Section, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

const KINDS = {
  opening: { height: 'min-h-[85svh]', block: 'md:w-7/12' },
  left: { height: 'min-h-[80svh]', block: 'md:w-7/12' },
  right: { height: 'min-h-[80svh]', block: 'md:ml-auto md:w-7/12' },
  ending: { height: 'min-h-[80svh]', block: 'md:ml-auto md:w-6/12' },
} as const;

/**
 * A big window: a full-width dimmed photograph with its words at the foot,
 * under the horizon mark. Children hold at most one heading, one
 * `text-lede` sentence and one action.
 */
export function IdeaWindow({
  src,
  alt,
  kind = 'left',
  position,
  id,
  children,
}: {
  src: string;
  alt: string;
  kind?: keyof typeof KINDS;
  position?: string;
  id?: string;
  children: ReactNode;
}) {
  const { height, block } = KINDS[kind];
  return (
    <Section
      id={id}
      tone="ink"
      pad="none"
      className={cn('relative flex items-end overflow-hidden', height)}
    >
      <Photo
        fill
        src={src}
        alt={alt}
        position={position}
        priority={kind === 'opening'}
        sizes="100vw"
        className="absolute inset-0"
        imgClassName="opacity-55"
      />
      <Container width="wide" className="relative w-full py-12 md:py-20">
        <div className={block}>
          <IdeaMark size={56} className="mb-6" />
          {children}
        </div>
      </Container>
    </Section>
  );
}

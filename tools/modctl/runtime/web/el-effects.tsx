'use client';

/**
 * Kit elements that draw a ground, for public and customer areas, from Studio's kit (./site): `pattern`, `grain` and `gradientField`
 * lie behind what is in their band, `imageCompare` is a before and after, `shaderField` a drawn field for a technical business.
 */
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { imageUrl } from './image';
import { Pattern } from './site/effects/Pattern';
import { ShaderField, type ShaderFieldProps } from './site/effects/ShaderField';
import { GradientField } from './site/GradientField';
import { Grain } from './site/Grain';
import { ImageCompare } from './site/ImageCompare';

export function ElPattern({ kind, gap, fade, parts, className }: ElBase & { kind?: 'dots' | 'grid' | 'lines'; gap?: number; fade?: 'none' | 'edges' | 'bottom' | 'top' }) {
  return <Pattern kind={kind} gap={gap} fade={fade as never} {...part('pattern', 'root', parts, className)} />;
}

export function ElGrain({ opacity, parts, className }: ElBase & { opacity?: number }) {
  return <Grain opacity={opacity} {...part('grain', 'root', parts, className)} />;
}

export function ElGradientField({ intensity, parts, className }: ElBase & { intensity?: number }) {
  return <GradientField intensity={intensity} {...part('gradientField', 'root', parts, className)} />;
}

export function ElImageCompare({ before, beforeAlt, after, afterAlt, beforeLabel, afterLabel, aspect, start, studio, parts, className }: ElBase & { before: unknown; beforeAlt?: string; after: unknown; afterAlt?: string; beforeLabel?: string; afterLabel?: string; aspect?: string; start?: number }) {
  return (
    <div {...part('imageCompare', 'root', parts, cn('min-w-0', className))} data-studio={studio}>
      <ImageCompare before={{ src: imageUrl(before, 1600), alt: beforeAlt ?? '' }} after={{ src: imageUrl(after, 1600), alt: afterAlt ?? '' }} beforeLabel={beforeLabel} afterLabel={afterLabel} aspect={aspect} start={start} />
    </div>
  );
}

export function ElShaderField({ kind, textAt, seed, parts, className }: ElBase & { kind: ShaderFieldProps['kind']; textAt?: ShaderFieldProps['textAt']; seed?: number }) {
  return <ShaderField kind={kind} textAt={textAt} seed={seed} {...part('shaderField', 'root', parts, className)} />;
}

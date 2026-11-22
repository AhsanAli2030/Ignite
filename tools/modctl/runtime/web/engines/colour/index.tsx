'use client';

/**
 * The colour engine (react-colorful, MIT): the saturation area and the hue strip behind the `colorPicker` element and
 * a colour field's control. Both are sliders the library makes keyboard-operable (arrow keys move the pointer). Its
 * own look is replaced here with the app's tokens: the frame follows `--radius`, the pointer is ringed in the page's
 * background and border, focus shows the ring colour.
 */
import * as React from 'react';
import { HexColorPicker } from 'react-colorful';
import { cn } from '@/lib/utils';

export interface ColourEngineProps {
  value: string;
  onChange: (hex: string) => void;
  /** the end of a drag or a key press: when a value is worth keeping */
  onChangeEnd?: (hex: string) => void;
  /** the area's height (CSS), default 11rem */
  height?: string;
  className?: string;
  /** the element's part classes: `area`, `hue`, `pointer` */
  parts?: Record<string, string>;
}

// the library injects its own styles; these (more specific, scoped to .cc-colour) put the app's tokens on them
const CSS = `
.cc-colour .react-colorful{width:100%;height:var(--cc-h,11rem);gap:.75rem;}
.cc-colour .react-colorful__saturation{border-radius:calc(var(--radius,.5rem) - 2px);border-bottom:0;box-shadow:inset 0 0 0 1px var(--color-border);}
.cc-colour .react-colorful__hue{flex:0 0 .875rem;height:.875rem;border-radius:999px;box-shadow:inset 0 0 0 1px var(--color-border);}
.cc-colour .react-colorful__last-control{border-radius:999px;}
.cc-colour .react-colorful__pointer{width:1.25rem;height:1.25rem;border:2px solid var(--color-background);box-shadow:0 0 0 1px var(--color-border),0 1px 4px color-mix(in oklab,var(--color-foreground) 35%,transparent);}
.cc-colour .react-colorful__hue-pointer{width:1.125rem;height:1.125rem;}
.cc-colour .react-colorful__interactive:focus-visible .react-colorful__pointer{outline:2px solid var(--color-ring);outline-offset:2px;}
.cc-colour .react-colorful__interactive:focus{outline:none;}
.cc-colour .react-colorful__interactive:focus-visible{outline:2px solid var(--color-ring);outline-offset:2px;}
@media (prefers-reduced-motion: reduce){.cc-colour .react-colorful__pointer{transition:none;}}
`;

export default function ColourEngine({ value, onChange, onChangeEnd, height, className, parts }: ColourEngineProps) {
  return (
    <div data-el="colorPicker" data-part="area" className={cn('cc-colour w-full', parts?.area, className)} style={height ? ({ '--cc-h': height } as React.CSSProperties) : undefined}>
      <style>{CSS}</style>
      <HexColorPicker data-colour="content" color={value} onChange={onChange} onChangeEnd={onChangeEnd} />
    </div>
  );
}

'use client';

/**
 * The barcode engine (JsBarcode, MIT): a one-dimensional barcode (CODE128, EAN-13, UPC-A, CODE39 …) drawn into an SVG in
 * `currentColor`, so the app's colours paint it and theme changes need no redraw. It scales to its box. A value the format
 * can't hold (letters in an EAN-13, a wrong check digit) draws nothing and reports itself through `onInvalid`.
 */
import * as React from 'react';
import JsBarcode from 'jsbarcode';

export interface BarcodeEngineProps {
  value: string;
  format?: string;
  /** the digits under the bars (default on) */
  displayValue?: boolean;
  /** bar height and the narrowest bar's width, in drawing units */
  height?: number;
  barWidth?: number;
  fontSize?: number;
  label?: string;
  className?: string;
  onInvalid?: (invalid: boolean) => void;
}

export default function BarcodeEngine({ value, format = 'CODE128', displayValue = true, height = 60, barWidth = 2, fontSize = 15, label, className, onInvalid }: BarcodeEngineProps) {
  const ref = React.useRef<SVGSVGElement>(null);
  const [bad, setBad] = React.useState(false);
  React.useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    let ok = !!value;
    if (ok) {
      try {
        JsBarcode(svg, value, { format, displayValue, lineColor: 'currentColor', background: 'transparent', height, width: barWidth, margin: 0, fontSize, textMargin: 3, font: 'ui-monospace, SFMono-Regular, Menlo, monospace', valid: (v: boolean) => void (ok = ok && v) });
      } catch {
        ok = false;
      }
    }
    if (ok) {
      // it sizes to its box, keeping its shape
      svg.removeAttribute('width');
      svg.removeAttribute('height');
    } else svg.replaceChildren();
    setBad(!ok);
    onInvalid?.(!ok);
  }, [value, format, displayValue, height, barWidth, fontSize, onInvalid]);
  return <svg ref={ref} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={label} aria-hidden={bad || undefined} preserveAspectRatio="xMidYMid meet" className={className} style={bad ? { display: 'none' } : undefined} />;
}

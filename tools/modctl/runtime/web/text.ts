/**
 * The kit's words: the manifest's `frontend.text` over the defaults in ./text-defaults.ts.
 * `{brand}` is always filled; tn() also fills `{n}` and picks the plural form for the app's locale.
 */
import * as React from 'react';
import { SPEC } from './spec';
import { fillText, pickForm, PLACEHOLDER, TEXT_DEFAULTS, type PlainKey, type PluralKey, type TextKey, type TextValue } from './text-defaults';

type Params = Record<string, string | number | undefined>;

const TABLE: Record<string, TextValue> = { ...TEXT_DEFAULTS, ...(SPEC.text ?? {}) };
const locale = () => SPEC.app.locale || 'en-US';

/** A text by key, its `{placeholders}` filled from `params`. */
export function t(key: PlainKey, params: Params = {}): string {
  return fillText(pickForm(TABLE[key], undefined, locale()), { brand: SPEC.brand.name, ...params }, locale());
}

/** A count-dependent text: the form for `n`, with `{n}` filled. */
export function tn(key: PluralKey, n: number, params: Params = {}): string {
  return fillText(pickForm(TABLE[key], n, locale()), { brand: SPEC.brand.name, n, ...params }, locale());
}

/** A text whose placeholders are elements (a bold amount, a link); plain values work too. */
export function tr(key: TextKey, params: Record<string, React.ReactNode>, n?: number): React.ReactNode {
  const tpl = pickForm(TABLE[key], n, locale());
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of tpl.matchAll(PLACEHOLDER)) {
    if (m.index! > last) parts.push(tpl.slice(last, m.index));
    const name = m[1];
    const value = name === 'brand' ? SPEC.brand.name : name === 'n' && n !== undefined ? n : params[name];
    parts.push(
      value === undefined || value === null
        ? m[0]
        : typeof value === 'string' || typeof value === 'number'
          ? fillText(m[0], { [name]: value }, locale())
          : React.createElement(React.Fragment, { key: parts.length }, value),
    );
    last = m.index! + m[0].length;
  }
  if (last < tpl.length) parts.push(tpl.slice(last));
  return React.createElement(React.Fragment, null, ...parts);
}

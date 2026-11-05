/**
 * Kiln's tooltip is runtime-driven (bundle.js reads `data-tip` and `data-tip-kbd` on hover and keyboard focus), so a tooltip
 * in React is two attributes. `tip(null)` adds nothing. For text cut by an ellipsis put `data-trunc` on it instead.
 */
export const tip = (label: string | null | undefined, kbd?: string): { 'data-tip'?: string; 'data-tip-kbd'?: string } =>
  label ? (kbd ? { 'data-tip': label, 'data-tip-kbd': kbd } : { 'data-tip': label }) : {};

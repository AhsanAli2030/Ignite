import type { ReactNode } from 'react';
import { Icon } from './icon';

/**
 * Kiln TextField's error state (components/TextField): the warning glyph and one sentence under the field. `role="alert"`, so
 * it is announced when it appears; link it to its field with `aria-describedby={id}` and `aria-invalid`.
 */
export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <span className="k-field__error" id={id} role="alert">
      <Icon name="warning-circle" size="sm" />
      {children}
    </span>
  );
}

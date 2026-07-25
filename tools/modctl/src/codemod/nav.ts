/**
 * nav pin: append / remove a module's export in a `modules.registry.ts` array
 * (`moduleNav` or `headerActions`) plus its import line. Idempotent both ways.
 */
import type { SourceFile } from 'ts-morph';
import type { NavPin } from '../types';
import { ensureImport, removeImport, getExportedArray } from './ts';

export function applyNav(sf: SourceFile, pin: NavPin): void {
  const arr = getExportedArray(sf, pin.into);
  if (arr.getElements().some((e) => e.getText() === pin.export)) return;
  ensureImport(sf, { name: pin.export, from: pin.from });
  arr.addElement(pin.export);
}

export function revertNav(sf: SourceFile, pin: NavPin): void {
  const arr = getExportedArray(sf, pin.into);
  const el = arr.getElements().find((e) => e.getText() === pin.export);
  if (el) arr.removeElement(el);
  removeImport(sf, pin.export, pin.from);
}

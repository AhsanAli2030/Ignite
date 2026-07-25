/**
 * apiModules pin: add / remove a NestJS module in `app.module.ts` `imports[]`
 * plus its import line. Idempotent both ways.
 */
import type { SourceFile } from 'ts-morph';
import type { ApiModulePin } from '../types';
import { ensureImport, removeImport, getModuleDecoratorArray } from './ts';

export function applyApiModule(sf: SourceFile, pin: ApiModulePin): void {
  const arr = getModuleDecoratorArray(sf, 'imports');
  if (arr.getElements().some((e) => e.getText() === pin.name)) return;
  ensureImport(sf, { name: pin.name, from: pin.from });
  arr.addElement(pin.name);
}

export function revertApiModule(sf: SourceFile, pin: ApiModulePin): void {
  const arr = getModuleDecoratorArray(sf, 'imports');
  const el = arr.getElements().find((e) => e.getText() === pin.name);
  if (el) arr.removeElement(el);
  removeImport(sf, pin.name, pin.from);
}

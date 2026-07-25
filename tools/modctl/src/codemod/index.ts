/**
 * Pin dispatch. `applyPins` / `revertPins` route every pin in a module's
 * manifest to the right target file under `apps/` and call the matching applier.
 * Both share one `dispatch` (mode = apply | revert) so they stay exact inverses.
 *
 * File map (all relative to the apps root):
 *   apiModules -> api/src/app.module.ts        (ts-morph)
 *   nav        -> web/src/config/modules.registry.ts (ts-morph)
 *   seed       -> api/prisma/seed.ts           (ts-morph)
 *   identity   -> <pin.schema>                 (text) — grouped, written once
 *   roles      -> api/prisma/schema/auth.prisma (text)
 *   env        -> <scope>/.env.example         (text; created if missing)
 *   prune      -> not a file edit (remove-time SQL; handled by the remove command)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { openFile } from './ts';
import { applyApiModule, revertApiModule } from './apiModule';
import { applyNav, revertNav } from './nav';
import { applySeed, revertSeed } from './seed';
import { applyIdentity, revertIdentity, applyRole, revertRole } from './prisma';
import { applyEnv, revertEnv } from './env';
import type { ModulePins } from '../types';

export interface Roots {
  apps: string;
}

export interface PinSummary {
  changes: string[];
  warnings: string[];
}

type Mode = 'apply' | 'revert';

const APP_MODULE = 'api/src/app.module.ts';
const REGISTRY = 'web/src/config/modules.registry.ts';
const SEED = 'api/prisma/seed.ts';
const AUTH_SCHEMA = 'api/prisma/schema/auth.prisma';

/** Open a TS file in its own project, run mutations, save. */
function editTsFile(path: string, run: (sf: import('ts-morph').SourceFile) => void): void {
  const { project, sf } = openFile(path);
  run(sf);
  project.saveSync();
}

/** Read → transform → write a text file (only when the text actually changes). */
function editTextFile(path: string, run: (text: string) => string, createIfMissing = false): void {
  const before = existsSync(path) ? readFileSync(path, 'utf8') : createIfMissing ? '' : null;
  if (before === null) throw new Error(`pin target not found: ${path}`);
  const after = run(before);
  if (after !== before) writeFileSync(path, after);
}

function dispatch(pins: ModulePins, roots: Roots, mode: Mode): PinSummary {
  const changes: string[] = [];
  const warnings: string[] = [];
  const p = (rel: string): string => join(roots.apps, rel);
  const sign = mode === 'apply' ? '+' : '-';

  if (pins.apiModules?.length) {
    editTsFile(p(APP_MODULE), (sf) => {
      for (const pin of pins.apiModules!) {
        (mode === 'apply' ? applyApiModule : revertApiModule)(sf, pin);
        changes.push(`apiModule ${sign} ${pin.name}`);
      }
    });
  }

  if (pins.nav?.length) {
    editTsFile(p(REGISTRY), (sf) => {
      for (const pin of pins.nav!) {
        (mode === 'apply' ? applyNav : revertNav)(sf, pin);
        changes.push(`nav ${sign} ${pin.export} → ${pin.into}`);
      }
    });
  }

  if (pins.seed?.length) {
    editTsFile(p(SEED), (sf) => {
      for (const pin of pins.seed!) {
        (mode === 'apply' ? applySeed : revertSeed)(sf, pin);
        changes.push(`seed ${sign} ${pin.name}`);
      }
    });
  }

  // identity + roles are text edits on .prisma files. Group by file so each is
  // read/written once even when a module adds several fields to the same schema.
  const schemaEdits = new Map<string, Array<(t: string) => string>>();
  const enqueue = (rel: string, fn: (t: string) => string, label: string): void => {
    const list = schemaEdits.get(rel) ?? [];
    list.push(fn);
    schemaEdits.set(rel, list);
    changes.push(label);
  };
  for (const pin of pins.identity ?? []) {
    enqueue(
      pin.schema,
      (t) => (mode === 'apply' ? applyIdentity : revertIdentity)(t, pin),
      `identity ${sign} ${pin.model}.${pin.field}`,
    );
  }
  for (const member of pins.roles ?? []) {
    enqueue(
      AUTH_SCHEMA,
      (t) => (mode === 'apply' ? applyRole : revertRole)(t, member),
      `role ${sign} ${member}`,
    );
  }
  for (const [rel, fns] of schemaEdits) {
    editTextFile(p(rel), (text) => fns.reduce((acc, fn) => fn(acc), text));
  }

  for (const pin of pins.env ?? []) {
    editTextFile(
      p(`${pin.scope}/.env.example`),
      (text) => (mode === 'apply' ? applyEnv : revertEnv)(text, pin.key),
      true,
    );
    changes.push(`env ${sign} ${pin.key} (${pin.scope})`);
    if (mode === 'apply') warnings.push(`Set a real value for ${pin.key} in apps/${pin.scope}/.env`);
  }

  return { changes, warnings };
}

export function applyPins(pins: ModulePins, roots: Roots): PinSummary {
  return dispatch(pins, roots, 'apply');
}

export function revertPins(pins: ModulePins, roots: Roots): PinSummary {
  return dispatch(pins, roots, 'revert');
}

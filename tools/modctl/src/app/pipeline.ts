/**
 * planApp — everything an app generates, in memory: files (platform kit,
 * API module, seed, web app) and the pins that wire them into the chassis.
 * `app:check` runs it to collect diagnostics; `app:create` / `app:gen` write it.
 */
import { checkAcceptance } from './acceptance';
import type { EmitFile } from '../gen/def';
import type { ModulePins } from '../types';
import { Diagnostics } from './diagnostics';
import { emitAppApi } from './emit/api';
import { emitPlatform } from './emit/platform';
import { userInversePins } from './emit/prisma';
import { APP_PIN_MARK } from '../codemod/prisma';
import { emitSeed } from './emit/seed';
import { emitAppWeb } from './emit/web';
import { loadApp, upperFirst, type AppModel, type LoadScope } from './model';
import { validateApp } from './validate';

export interface AppPlan {
  model: AppModel;
  files: EmitFile[];
  pins: ModulePins;
  diagnostics: Diagnostics;
}

export function planApp(app: string, opts: { specDir?: string; designFrom?: string; scope?: LoadScope; strictBehaviour?: boolean } = {}): AppPlan | { diagnostics: Diagnostics } {
  const { model, diagnostics: d } = loadApp(app, opts);
  if (!model) return { diagnostics: d };
  validateApp(model, d);
  // The data scope stops before the web app: there is no frontend to emit yet.
  const web = opts.scope === 'data' ? [] : emitAppWeb(model, d);
  const files: EmitFile[] = [...emitPlatform(model), ...emitAppApi(model, d), emitSeed(model, d), ...web];
  parseViews(web, model.manifestFile, d);
  if (opts.strictBehaviour) d.promoteBehaviour();
  // a mistake in the tests is reported with the rest, but only now: it says nothing about the app, so it must not change what is emitted
  checkAcceptance(model, d);
  // the tests' own behaviour rules (a case moving a demo row every case shares) are held to the same strictness
  if (opts.strictBehaviour) d.promoteBehaviour();
  const byPath = new Map<string, EmitFile>();
  for (const f of files) {
    if (byPath.has(f.path)) d.error(f.path, 'emitted twice');
    byPath.set(f.path, f);
  }
  const A = upperFirst(model.name);
  const pins: ModulePins = {
    apiModules: [
      { name: 'PlatformModule', from: './platform/platform.module' },
      { name: `${A}Module`, from: `./${model.name}/${model.name}.module` },
    ],
    roles: model.roles.filter((r) => !r.chassis).map((r) => r.name),
    identity: userInversePins(model).map((p) => ({ schema: 'api/prisma/schema/auth.prisma', model: 'User', field: p.field, type: p.type, comment: APP_PIN_MARK })),
    seed: [{ name: `seed${A}`, from: `./seed-${model.name}`, call: `await seed${A}(prisma);` }],
  };
  return { model, files: [...byPath.values()], pins, diagnostics: d };
}

/**
 * What the view compiler wrote has to be code: one page that doesn't parse takes the whole app down in the browser, so it is
 * reported on that page, where it can still be repaired, instead of being found by the first person to open the app.
 */
function parseViews(web: EmitFile[], manifest: string, d: Diagnostics): void {
  if (typeof Bun === 'undefined') return;
  const tsx = new Bun.Transpiler({ loader: 'tsx' });
  for (const f of web) {
    const at = /web\/src\/app-gen\/views\/(pages|chrome)\/([^/]+)\.tsx$/.exec(f.path);
    if (!at) continue;
    try {
      tsx.transformSync(f.contents);
    } catch (e) {
      const where = at[1] === 'pages' ? `pages/${at[2]}` : `surfaces/${at[2]}/chrome`;
      d.error(`${manifest}#/frontend/${where}`, `the code generated for this doesn't parse (a generator bug: simplify what you wrote here and tell the person): ${(e as Error).message.split('\n')[0]}`);
    }
  }
}

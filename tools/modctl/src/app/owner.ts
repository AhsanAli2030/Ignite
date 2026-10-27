/**
 * Who owns what in a generated app project — the writer's banners and removal scan for app mode.
 *
 * An app file's banner names its source of truth (`specs/<app>`); a kit file's names the reused
 * template it is copied from (`tools/modctl/runtime/…`). The removal scan deletes a file the current
 * plan no longer produces only when its first line is one of those banners — current or legacy (the
 * module-style banners earlier app-mode runs wrote) — so base-project files, which carry no banner,
 * and hand-made files are never touched.
 */
import { banner } from '../gen/banner';
import type { Owner } from '../gen/writer';
import { kitSourceFor } from './emit/platform';

export function appOwner(app: string): Owner {
  const appLines = (rel: string) => [banner({ kind: 'app', app }, rel), banner(app, rel)];
  const kitLines = (rel: string) => [banner({ kind: 'kit', source: kitSourceFor(rel) }, rel), banner(undefined, rel)];
  return {
    stampFor: (f) => (f.shared ? { kind: 'kit', source: f.source ?? kitSourceFor(f.path) } : { kind: 'app', app }),
    roots: [
      { dir: `api/src/${app}`, accepts: appLines, reportForeign: true, skipCustom: true },
      // routes, layouts, the 404 page and the /login alias; base-project files live here too, so stay quiet about them
      { dir: 'web/src/app', accepts: appLines, reportForeign: false },
      { dir: 'web/src/app-gen', accepts: appLines, reportForeign: true },
      { dir: 'web/src/appkit', accepts: kitLines, reportForeign: true },
      { dir: 'api/src/platform', accepts: kitLines, reportForeign: true },
      // <app>.prisma is the app's, platform.prisma the kit's; auth.prisma and schema.prisma are the base project's
      { dir: 'api/prisma/schema', accepts: (rel) => [...appLines(rel), ...kitLines(rel)], reportForeign: false },
    ],
  };
}

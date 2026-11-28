/**
 * Fixes to base files a generated project copied from `apps/` when it was created (`app:create`): a later `app:gen`
 * brings an older project up to date. Each fix is a text replacement that is a no-op once applied.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FIXES: { file: string; from: string; to: string; what: string }[] = [
  {
    // a wrong password is a 401 too: without these flags it was taken for an expired session and the page reloaded silently
    file: 'web/src/lib/services/auth.service.ts',
    from: "apiClient.post<BackendLoginResponse>('/auth/login', payload);",
    to: "apiClient.post<BackendLoginResponse>('/auth/login', payload, { skipAuth: true, noRedirect: true });",
    what: 'sign-in shows a wrong password',
  },
  {
    // one browser keeps one session per app: a tab follows a sign-in made in another tab instead of acting as someone else
    file: 'web/src/components/auth/AuthProvider.tsx',
    from: "import { useAuthStore } from '@/lib/stores';\n\nexport function AuthProvider",
    to: "import { useAuthStore } from '@/lib/stores';\nimport { toast } from 'sonner';\n\nexport function AuthProvider",
    what: 'a tab follows a sign-in in another tab (import)',
  },
  {
    file: 'web/src/components/auth/AuthProvider.tsx',
    from: "    }, [setUser, setLoading]);\n\n    return <>{children}</>;",
    to: "    }, [setUser, setLoading]);\n\n    // One browser keeps one session per app: signing in as someone else in another tab replaces this tab's session too.\n    // Follow it, on focus and as soon as another tab signs in, so a page is never shown to one person while its requests\n    // go out as another (an admin's edit page answered \"Not permitted\" because the session had become a student's).\n    useEffect(() => {\n        const recheck = () => {\n            authService\n                .getProfile()\n                .then((user) => {\n                    const was = useAuthStore.getState().user;\n                    if (was?.id === user?.id && was?.roles?.join() === user?.roles?.join()) return;\n                    setUser(user);\n                    if (was && user) toast.info(`You're now signed in as ${user.fullName || user.email}`);\n                })\n                .catch(() => {});\n        };\n        const onVisible = () => {\n            if (document.visibilityState === 'visible') recheck();\n        };\n        const onStorage = (e: StorageEvent) => {\n            if (e.key === 'auth-storage') recheck();\n        };\n        window.addEventListener('focus', recheck);\n        document.addEventListener('visibilitychange', onVisible);\n        window.addEventListener('storage', onStorage);\n        return () => {\n            window.removeEventListener('focus', recheck);\n            document.removeEventListener('visibilitychange', onVisible);\n            window.removeEventListener('storage', onStorage);\n        };\n    }, [setUser]);\n\n    return <>{children}</>;",
    what: 'a tab follows a sign-in in another tab',
  },
  {
    // an earlier version of the fix above added its import on every app:gen
    file: 'web/src/components/auth/AuthProvider.tsx',
    from: "import { toast } from 'sonner';\nimport { toast } from 'sonner';\n",
    to: "import { toast } from 'sonner';\n",
    what: 'a repeated import removed',
  },
];

/** Apply the fixes; returns what changed (or would, with `check`). */
export function applyBaseFixes(root: string, opts: { check?: boolean } = {}): string[] {
  const done: string[] = [];
  for (const f of FIXES) {
    const file = join(root, f.file);
    if (!existsSync(file)) continue;
    const s = readFileSync(file, 'utf8');
    // a fix already applied is left alone, even when its `to` still contains its `from`
    if (!s.includes(f.from) || (f.to.includes(f.from) && s.includes(f.to))) continue;
    if (!opts.check) writeFileSync(file, s.replace(f.from, f.to));
    done.push(f.what);
  }
  return done;
}

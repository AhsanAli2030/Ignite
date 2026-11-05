'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Menu, MenuItem, MenuSection, MenuSep } from '@/components/kiln/menu';
import { authService } from '@/lib/services/auth.service';
import { useAuthStore } from '@/lib/stores';

/**
 * The avatar's menu. In a workspace (shell.js `accountMenu`): the tools that leave the bar on phones, the theme, sign out.
 * On a page (home-page.js): Settings for admins, the theme as a choice, sign out.
 */
export function AccountMenu({ workspace }: { workspace?: { onSearch: () => void; onSwap: () => void } }) {
  const { user, logout, hasRole } = useAuthStore();
  const router = useRouter();
  const path = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const initials = user ? `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase() : '';
  const signOut = async () => {
    await authService.logout();
    logout();
    router.replace('/login');
  };
  return (
    <Menu
      label="Account"
      end
      className="s-account"
      trigger={(t) => <button type="button" className="k-topbar__avatar" aria-label="Account" {...t}>{initials}</button>}
    >
      {workspace ? (
        <>
          <MenuItem icon="magnifying-glass" label="Search" keys={['⌘', 'K']} onSelect={workspace.onSearch} />
          <MenuItem icon="arrows-left-right" label="Swap sides" onSelect={workspace.onSwap} />
          <MenuSep />
          <MenuItem icon="moon" label="Dark theme" onSelect={() => setTheme('dark')} />
          <MenuItem icon="sun" label="Light theme" onSelect={() => setTheme('light')} />
        </>
      ) : (
        <>
          {hasRole('ADMIN') && path !== '/settings' && (
            <>
              <MenuItem icon="gear-six" label="Settings" onSelect={() => router.push('/settings')} />
              <MenuSep />
            </>
          )}
          <MenuSection>Theme</MenuSection>
          <MenuItem label="Dark" radio checked={resolvedTheme === 'dark'} onSelect={() => setTheme('dark')} />
          <MenuItem label="Light" radio checked={resolvedTheme === 'light'} onSelect={() => setTheme('light')} />
        </>
      )}
      <MenuSep />
      <MenuItem icon="sign-out" label="Sign out" onSelect={signOut} />
    </Menu>
  );
}

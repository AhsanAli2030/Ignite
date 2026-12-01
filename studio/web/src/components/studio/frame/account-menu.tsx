'use client';

import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Menu, MenuItem, MenuSection, MenuSep } from '@/components/kiln/menu';
import { authService } from '@/lib/services/auth.service';
import { forgetPerson } from '@/lib/studio/person';
import { useAuthStore } from '@/lib/stores';

/**
 * The avatar's menu. In a workspace (shell.js `accountMenu`): the tools that leave the bar on phones, the theme, sign out.
 * On a page (home-page.js): Search, Characters, Settings for admins, the theme as a choice, sign out.
 */
export function AccountMenu({ workspace, onSearch }: { workspace?: { onSearch: () => void; onSwap: () => void }; onSearch?: () => void }) {
  const { user, logout, hasRole } = useAuthStore();
  const router = useRouter();
  const qc = useQueryClient();
  const path = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const initials = user ? `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase() : '';
  const signOut = async () => {
    await authService.logout();
    forgetPerson(qc);   // before Sign in is shown: the next person never sees this one's projects or words
    logout();
    router.replace('/login');
  };
  return (
    <Menu
      label="Account"
      end
      trigger={(t) => (
        <button type="button" className="k-topbar__avatar s-avatar-btn" aria-label="Account" {...t}>
          {user?.avatar ? <img className="s-avatar-img" src={user.avatar} alt="" referrerPolicy="no-referrer" /> : initials}
        </button>
      )}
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
          {onSearch && <MenuItem icon="magnifying-glass" label="Search" keys={['⌘', 'K']} onSelect={onSearch} />}
          {path !== '/account' && <MenuItem icon="identification-card" label="Your account" onSelect={() => router.push('/account')} />}
          {hasRole('ADMIN') && path !== '/users' && <MenuItem icon="users-three" label="Users" onSelect={() => router.push('/users')} />}
          {path !== '/characters' && <MenuItem icon="user-circle" label="Characters" onSelect={() => router.push('/characters')} />}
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

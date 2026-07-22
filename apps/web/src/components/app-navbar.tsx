/**
 * App Navbar
 * Horizontal navigation bar with responsive mobile menu.
 * Reads configuration from navbar.config.ts for layout, branding, and features.
 */

'use client';

import * as React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import * as LucideIcons from 'lucide-react';
import { ChevronDown, LogOut, Menu, Search, Settings, type LucideIcon } from 'lucide-react';
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from '@/components/ui/navigation-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme';
import { useAuthStore } from '@/lib/stores';
import {
  navbarConfig,
  sizeClasses,
  positionClasses,
  navItemSpacingClasses,
  navItemFontSizeClasses,
  navbarBrandClasses,
  navbarLinkRecipeClasses,
  navbarPatternNavClasses,
  navbarPatternShellClasses,
  navbarSurfaceClasses,
} from '@/config/navbar.config';
import { getMenuItemsForRoles, MenuItem } from '@/config';
import { cn } from '@/lib/utils';

function normalizeHref(href: string): string {
  const withoutRouteGroups = href.replace(/\/\([^/]+\)/g, '');
  const withLeadingSlash = withoutRouteGroups.startsWith('/') ? withoutRouteGroups : `/${withoutRouteGroups}`;
  const normalized = withLeadingSlash.replace(/\/{2,}/g, '/').replace(/\/$/, '');
  return normalized || '/';
}

export function AppNavbar() {
  const pathname = usePathname();
  const { user, logout } = useAuthStore();
  const menuItems = getMenuItemsForRoles(user?.roles ?? []);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const isActive = (path: string) => pathname === path;
  const isParentActive = (item: MenuItem) => {
    if (isActive(item.path)) return true;
    return item.submenu?.some((sub) => isActive(sub.path)) ?? false;
  };

  const userInitials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`;
  const { navItems } = navbarConfig;
  const navbarStyle = navbarConfig.style;
  const navbarSpec = navbarConfig.spec;
  const navbarPresentation = navbarConfig.presentation;

  // Layout-specific classes
  const layoutClasses: Record<typeof navbarConfig.layout, string> = {
    spread: '',
    centered: 'justify-center',
    minimal: '',
  };

  // Get nav item classes based on config
  const getNavItemClasses = (active: boolean) => {
    const variantStyles = navbarLinkRecipeClasses[navbarSpec.designBinding.linkTreatment];
    const darkSurface = navbarSpec.designBinding.surfaceIntent === 'dark';
    return cn(
      variantStyles.base,
      navItemFontSizeClasses[navItems.fontSize],
      navbarPresentation.navFont === 'body' && '[font-family:var(--font-primary)]',
      navItems.uppercase && 'uppercase tracking-wide',
      active && variantStyles.active,
      darkSurface && 'text-white/75 hover:bg-white/10 hover:text-white',
      darkSurface && active && 'border-white text-white'
    );
  };

  const renderLogo = () => {
    const { logo, brand } = navbarConfig;
    const brandClasses = navbarBrandClasses[navbarStyle.brand];
    const ResolvedIcon =
      logo.type === 'icon'
        ? ((LucideIcons as Record<string, unknown>)[logo.value] as LucideIcon | undefined)
        : undefined;
    const href = normalizeHref(logo.href);
    const wordmarkText = brand.visible ? brand.name : logo.value;
    const brandFontClass = navbarPresentation.brandFont === 'headline' ? '[font-family:var(--font-serif)]' : '[font-family:var(--font-primary)]';

    if (logo.type === 'text' && navbarSpec.designBinding.brandEmphasis === 'wordmark') {
      return (
        <Link href={href} className={cn('mr-6', brandClasses.link)}>
          <span className={cn('hidden sm:inline-block', brandClasses.text, brandFontClass)}>{wordmarkText}</span>
          <span className={cn('sm:hidden', brandClasses.text, brandFontClass)}>{logo.value}</span>
        </Link>
      );
    }

    if (logo.type === 'image') {
      return (
        <Link href={href} className={brandClasses.link}>
          <Image src={logo.value} alt={brand.name} width={32} height={32} className={brandClasses.mark} />
          {brand.visible && <span className={cn('hidden sm:inline-block', brandClasses.text, brandFontClass)}>{brand.name}</span>}
        </Link>
      );
    }

    // Default: text logo
    return (
      <Link href={href} className={cn('mr-6', brandClasses.link)}>
        <div className={cn('h-8 w-8', brandClasses.mark)}>
          {ResolvedIcon ? <ResolvedIcon className="h-4 w-4" /> : <span className="text-sm font-bold">{logo.value}</span>}
        </div>
        {brand.visible && <span className={cn('hidden sm:inline-block', brandClasses.text, brandFontClass)}>{brand.name}</span>}
      </Link>
    );
  };

  return (
    <header
      className={cn(
        'z-50 w-full',
        navbarSurfaceClasses[navbarSpec.designBinding.surfaceIntent],
        positionClasses[navbarSpec.behavior.position],
        sizeClasses[navbarConfig.size].replace('h-', 'min-h-')
      )}
    >
      <div
        className={cn(navbarPatternShellClasses[navbarSpec.pattern], sizeClasses[navbarConfig.size])}
        style={navbarPresentation.radius ? { borderRadius: navbarPresentation.radius } : undefined}
      >
        {/* Mobile Menu Button */}
        <Button
          variant="ghost"
          size={navbarSpec.behavior.mobile === 'menu-label' ? 'sm' : 'icon'}
          className="mr-2 md:hidden"
          onClick={() => setMobileMenuOpen(true)}
        >
          <Menu className="h-5 w-5" />
          <span className={navbarSpec.behavior.mobile === 'menu-label' ? 'ml-2 text-xs font-semibold uppercase tracking-wide' : 'sr-only'}>
            Open menu
          </span>
        </Button>

        {/* Logo */}
        {renderLogo()}

        {/* Desktop Navigation Menu */}
        <NavigationMenu viewport={false} className={cn('hidden md:flex flex-1', navbarPatternNavClasses[navbarSpec.pattern], layoutClasses[navbarConfig.layout])}>
          <NavigationMenuList className={navItemSpacingClasses[navItems.spacing]}>
            {menuItems.map((item) =>
              item.submenu ? (
                <NavigationMenuItem key={item.id}>
                  <NavigationMenuTrigger
                    className={cn(getNavItemClasses(isParentActive(item)), 'data-[state=open]:bg-accent')}
                  >
                    {navItems.showIcons && <item.icon className="h-4 w-4" />}
                    {item.label}
                  </NavigationMenuTrigger>
                  <NavigationMenuContent>
                    <ul className="grid w-[220px] gap-1 p-2">
                      {item.submenu.map((subItem) => (
                        <li key={subItem.id}>
                          <NavigationMenuLink asChild>
                            <Link
                              href={subItem.path}
                              className={cn(
                                'flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                                isActive(subItem.path) && 'bg-accent text-accent-foreground'
                              )}
                            >
                              {navItems.showIcons && <subItem.icon className="h-4 w-4" />}
                              {subItem.label}
                            </Link>
                          </NavigationMenuLink>
                        </li>
                      ))}
                    </ul>
                  </NavigationMenuContent>
                </NavigationMenuItem>
              ) : (
                <NavigationMenuItem key={item.id}>
                  <NavigationMenuLink asChild>
                    <Link href={item.path} className={getNavItemClasses(isActive(item.path))}>
                      {navItems.showIcons && <item.icon className="h-4 w-4" />}
                      {item.label}
                    </Link>
                  </NavigationMenuLink>
                </NavigationMenuItem>
              )
            )}
          </NavigationMenuList>
        </NavigationMenu>

        {/* Spacer (only for spread layout) */}
        {navbarConfig.layout === 'spread' && <div className="flex-1" />}

        {/* Right Side Actions */}
        <div className="flex items-center gap-2">
          {/* Search Button */}
          {navbarConfig.features.search?.enabled && (
            <Button variant="ghost" size="icon" asChild>
              <Link href={navbarConfig.features.search.path}>
                <Search className="h-5 w-5" />
                <span className="sr-only">Search</span>
              </Link>
            </Button>
          )}

          {navbarConfig.features.themeToggle && <ThemeToggle />}

          {/* User Menu */}
          {navbarConfig.features.userMenu && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="relative h-8 w-8 rounded-full">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={user?.avatar} alt={`${user?.firstName} ${user?.lastName}`} />
                    <AvatarFallback>{userInitials}</AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="flex items-center gap-2 p-2">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={user?.avatar} alt={`${user?.firstName} ${user?.lastName}`} />
                    <AvatarFallback>{userInitials}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 text-sm">
                    <p className="font-medium">
                      {user?.firstName} {user?.lastName}
                    </p>
                    <p className="text-xs text-muted-foreground">{user?.email}</p>
                  </div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings">
                    <Settings className="mr-2 h-4 w-4" />
                    Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* Mobile Menu Sheet */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="w-80 p-0">
          <SheetHeader className="border-b px-6 py-4">
            <SheetTitle className={navbarBrandClasses[navbarStyle.brand].link}>
              <div className={cn('h-8 w-8', navbarBrandClasses[navbarStyle.brand].mark)}>
                <span className="text-sm font-bold">{navbarConfig.logo.value}</span>
              </div>
              <span className={navbarBrandClasses[navbarStyle.brand].text}>{navbarConfig.brand.name}</span>
            </SheetTitle>
            <SheetDescription className="sr-only">Mobile navigation menu</SheetDescription>
          </SheetHeader>
          <nav className="flex flex-col gap-1 p-4">
            {menuItems.map((item) =>
              item.submenu ? (
                <Collapsible key={item.id} defaultOpen={isParentActive(item)}>
                  <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground">
                    {navItems.showIcons && <item.icon className="h-4 w-4" />}
                    <span className="flex-1 text-left">{item.label}</span>
                    <ChevronDown className="h-4 w-4 rotate-chevron" />
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="ml-4 flex flex-col gap-1 border-l pl-4 pt-1">
                      {item.submenu.map((subItem) => (
                        <Link
                          key={subItem.id}
                          href={subItem.path}
                          onClick={() => setMobileMenuOpen(false)}
                          className={cn(
                            'flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                            isActive(subItem.path) && 'bg-accent text-accent-foreground font-medium'
                          )}
                        >
                          {navItems.showIcons && <subItem.icon className="h-4 w-4" />}
                          {subItem.label}
                        </Link>
                      ))}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              ) : (
                <Link
                  key={item.id}
                  href={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground',
                    isActive(item.path) && 'bg-accent text-accent-foreground'
                  )}
                >
                  {navItems.showIcons && <item.icon className="h-4 w-4" />}
                  {item.label}
                </Link>
              )
            )}
          </nav>
        </SheetContent>
      </Sheet>

    </header>
  );
}

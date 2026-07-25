/**
 * Public Navbar
 * Config-driven navigation for public pages and single-page landing sites.
 */

'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as LucideIcons from 'lucide-react';
import { ChevronDown, Menu, Search, User, X, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from '@/components/ui/navigation-menu';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { menuConfig, publicChromeConfig, type MenuItem, type PublicNavItem } from '@/config';
import {
  navbarConfig,
  navItemFontSizeClasses,
  navItemSpacingClasses,
  navbarBrandClasses,
  navbarLinkRecipeClasses,
  navbarPatternNavClasses,
  navbarPatternShellClasses,
  navbarSurfaceClasses,
  positionClasses,
  sizeClasses,
} from '@/config/navbar.config';
import { cn } from '@/lib/utils';

const LANDING_ROOT_PATH = '/';

function normalizeHref(href: string): string {
  const withoutRouteGroups = href.replace(/\/\([^/]+\)/g, '');
  const withLeadingSlash = withoutRouteGroups.startsWith('/') ? withoutRouteGroups : `/${withoutRouteGroups}`;
  const normalized = withLeadingSlash.replace(/\/{2,}/g, '/').replace(/\/$/, '');
  return normalized || LANDING_ROOT_PATH;
}

function getPublicNavPath(item: PublicNavItem): string {
  return item.target.type === 'route' ? normalizeHref(item.target.path) : `${LANDING_ROOT_PATH}#${item.target.sectionId}`;
}

function isRenderablePublicNavItem(item: PublicNavItem): boolean {
  if (item.target.type !== 'route') return true;

  const path = normalizeHref(item.target.path);
  const label = `${item.label} ${path}`.toLowerCase();
  const blockedTokens = ['success', 'thank', 'submitted', 'confirmation', 'status', 'placeholder'];

  if (path.includes('[') || path === '/item') return false;
  if (blockedTokens.some((token) => label.includes(token))) return false;

  return true;
}

function isContactPublicNavItem(item: PublicNavItem): boolean {
  if (item.target.type !== 'route') return false;
  const path = normalizeHref(item.target.path);
  const label = `${item.label} ${path}`.toLowerCase();
  return label.includes('contact') || label.includes('inquiry') || label.includes('consult');
}

function resolveLucideIcon(iconName?: string): LucideIcon | null {
  if (!iconName) return null;

  const pascalName = iconName
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

  return ((LucideIcons as Record<string, unknown>)[pascalName] as LucideIcon | undefined) ?? null;
}

export function PublicNavbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [activeSectionId, setActiveSectionId] = React.useState<string | null>(null);
  const [isScrolled, setIsScrolled] = React.useState(false);

  const publicMenuItems = React.useMemo<MenuItem[]>(
    () => menuConfig.items.filter((item) => item.roles.length === 0),
    []
  );
  const explicitNavItems = React.useMemo(() => (publicChromeConfig.header.navItems ?? []).filter(isRenderablePublicNavItem), []);
  const ctaNavItem = React.useMemo(
    () => (navbarConfig.spec.designBinding.utilityTreatment === 'cta-right' ? explicitNavItems.find(isContactPublicNavItem) ?? null : null),
    [explicitNavItems]
  );
  const desktopExplicitNavItems = React.useMemo(
    () => (ctaNavItem ? explicitNavItems.filter((item) => item.id !== ctaNavItem.id) : explicitNavItems),
    [ctaNavItem, explicitNavItems]
  );
  const visibleExplicitNavItems = React.useMemo(
    () => desktopExplicitNavItems.slice(0, navbarConfig.spec.navigation.maxVisibleItems),
    [desktopExplicitNavItems]
  );
  const overflowExplicitNavItems = React.useMemo(
    () => desktopExplicitNavItems.slice(navbarConfig.spec.navigation.maxVisibleItems),
    [desktopExplicitNavItems]
  );
  const useExplicitNavItems = explicitNavItems.length > 0;
  const sectionNavIds = React.useMemo(
    () =>
      explicitNavItems
        .filter((item): item is PublicNavItem & { target: { type: 'section'; sectionId: string } } => item.target.type === 'section')
        .map((item) => item.target.sectionId),
    [explicitNavItems]
  );
  const firstSectionId = sectionNavIds[0] ?? null;
  const showUserMenu = navbarConfig.features.userMenu;
  const searchPath = navbarConfig.features.search?.enabled === true ? navbarConfig.features.search.path : null;
  const { navItems: navItemConfig } = navbarConfig;
  const navbarStyle = navbarConfig.style;
  const navbarSpec = navbarConfig.spec;
  const navbarPresentation = navbarConfig.presentation;

  React.useEffect(() => {
    const updateScrolled = () => {
      setIsScrolled(window.scrollY > 12);
    };

    updateScrolled();
    window.addEventListener('scroll', updateScrolled, { passive: true });
    return () => window.removeEventListener('scroll', updateScrolled);
  }, []);

  React.useEffect(() => {
    if (publicChromeConfig.header.mobileMenu.variant !== 'fullscreen-overlay') return undefined;

    const previousOverflow = document.body.style.overflow;
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  React.useEffect(() => {
    if (pathname !== LANDING_ROOT_PATH || sectionNavIds.length === 0) {
      setActiveSectionId(null);
      return undefined;
    }

    const syncHash = () => {
      const nextHash = window.location.hash.replace(/^#/, '');
      if (nextHash) {
        setActiveSectionId(nextHash);
      } else if (window.scrollY < 24 && firstSectionId) {
        setActiveSectionId(firstSectionId);
      }
    };

    syncHash();

    const sections = sectionNavIds
      .map((sectionId) => document.getElementById(sectionId))
      .filter((element): element is HTMLElement => Boolean(element));

    if (sections.length === 0) {
      window.addEventListener('hashchange', syncHash);
      return () => window.removeEventListener('hashchange', syncHash);
    }

    const visibleSections = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const sectionId = (entry.target as HTMLElement).id;
          if (entry.isIntersecting) {
            visibleSections.set(sectionId, entry.intersectionRatio);
          } else {
            visibleSections.delete(sectionId);
          }
        }

        if (window.scrollY < 24 && firstSectionId) {
          setActiveSectionId(firstSectionId);
          return;
        }

        const mostVisible = Array.from(visibleSections.entries()).sort((left, right) => right[1] - left[1])[0];
        if (mostVisible) {
          setActiveSectionId(mostVisible[0]);
        }
      },
      {
        rootMargin: '-32% 0px -48% 0px',
        threshold: [0.15, 0.35, 0.6],
      }
    );

    for (const section of sections) {
      observer.observe(section);
    }

    window.addEventListener('hashchange', syncHash);

    return () => {
      observer.disconnect();
      window.removeEventListener('hashchange', syncHash);
    };
  }, [firstSectionId, pathname, sectionNavIds]);

  const layoutClasses: Record<typeof navbarConfig.layout, string> = {
    spread: 'justify-center',
    centered: 'justify-center',
    minimal: 'justify-end',
  };

  const getHrefForTarget = React.useCallback((item: PublicNavItem) => {
    return getPublicNavPath(item);
  }, []);

  const isRouteActive = React.useCallback(
    (path: string) => {
      if (path === '#') return false;
      return pathname === path || (path !== '/' && pathname.startsWith(path + '/'));
    },
    [pathname]
  );

  const isMenuItemActive = React.useCallback(
    (path: string) => {
      return isRouteActive(path);
    },
    [isRouteActive]
  );

  const isParentActive = React.useCallback(
    (item: MenuItem) => item.submenu?.some((subItem) => isMenuItemActive(subItem.path)) ?? false,
    [isMenuItemActive]
  );

  const isExplicitItemActive = React.useCallback(
    (item: PublicNavItem) => {
      if (item.target.type === 'route') {
        return isRouteActive(getPublicNavPath(item));
      }

      if (pathname !== LANDING_ROOT_PATH) return false;
      if (!activeSectionId) return firstSectionId === item.target.sectionId;
      return activeSectionId === item.target.sectionId;
    },
    [activeSectionId, firstSectionId, isRouteActive, pathname]
  );

  const handleExplicitNavClick = React.useCallback(
    (item: PublicNavItem) => (event: React.MouseEvent<HTMLAnchorElement>) => {
      setMobileMenuOpen(false);

      if (item.target.type !== 'section' || pathname !== LANDING_ROOT_PATH) return;

      const section = document.getElementById(item.target.sectionId);
      if (!section) return;

      event.preventDefault();
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      section.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
      window.history.replaceState(null, '', `${LANDING_ROOT_PATH}#${item.target.sectionId}`);
      setActiveSectionId(item.target.sectionId);
    },
    [pathname]
  );

  const getNavItemClasses = (active: boolean, mode: 'default' | 'overlay' = 'default') => {
    const variantStyles = navbarLinkRecipeClasses[navbarSpec.designBinding.linkTreatment];
    const darkSurface = navbarSpec.designBinding.surfaceIntent === 'dark';
    return cn(
      variantStyles.base,
      navItemFontSizeClasses[navItemConfig.fontSize],
      navbarPresentation.navFont === 'body' && '[font-family:var(--font-primary)]',
      navItemConfig.uppercase && 'uppercase tracking-wide',
      active && variantStyles.active,
      darkSurface && 'text-white/75 hover:bg-white/10 hover:text-white',
      darkSurface && active && 'border-white text-white',
      publicChromeConfig.header.variant === 'landing-glass' &&
        'text-foreground/80 hover:text-foreground hover:bg-background/70',
      publicChromeConfig.header.variant === 'landing-glass' && active && 'bg-background/80 text-foreground shadow-sm',
      mode === 'overlay' && 'justify-start rounded-none px-0 py-2 text-3xl font-semibold tracking-tight sm:text-4xl'
    );
  };

  const renderLogo = (compact = false) => {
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
        <Link href={href} className={brandClasses.link}>
          <span className={cn(brandClasses.text, brandFontClass, compact ? 'text-base' : 'text-lg')}>{wordmarkText}</span>
        </Link>
      );
    }

    if (logo.type === 'image') {
      return (
        <Link href={href} className={brandClasses.link}>
          <Image
            src={logo.value}
            alt={brand.name}
            width={compact ? 32 : 40}
            height={compact ? 32 : 40}
            className={brandClasses.mark}
          />
          {brand.visible && <span className={cn(brandClasses.text, brandFontClass, compact ? 'text-base' : 'text-lg')}>{brand.name}</span>}
        </Link>
      );
    }

    return (
      <Link href={href} className={brandClasses.link}>
        <div className={cn(compact ? 'h-8 w-8' : 'h-10 w-10 shadow-sm', brandClasses.mark)}>
          {ResolvedIcon ? <ResolvedIcon className="h-4 w-4" /> : <span className="text-sm font-bold">{logo.value}</span>}
        </div>
        {brand.visible && <span className={cn(brandClasses.text, brandFontClass, compact ? 'text-base' : 'text-lg')}>{brand.name}</span>}
      </Link>
    );
  };

  const renderExplicitIcon = (item: PublicNavItem) => {
    if (!navItemConfig.showIcons) return null;
    const Icon = resolveLucideIcon(item.icon);
    return Icon ? <Icon className="h-4 w-4" /> : null;
  };

  const headerClasses = cn(
    'z-50 w-full',
    positionClasses[navbarSpec.behavior.position],
    publicChromeConfig.header.variant === 'default' &&
      cn(navbarSurfaceClasses[navbarSpec.designBinding.surfaceIntent], sizeClasses[navbarConfig.size].replace('h-', 'min-h-')),
    publicChromeConfig.header.variant === 'landing-glass' && 'px-2 pt-3 sm:px-4'
  );

  const shellClasses = cn(
    publicChromeConfig.header.variant === 'default'
      ? cn(navbarPatternShellClasses[navbarSpec.pattern], sizeClasses[navbarConfig.size])
      : cn(
          navbarPatternShellClasses[navbarSpec.pattern],
          'transition-all duration-300',
          sizeClasses[navbarConfig.size],
          navbarPresentation.motion === 'expressive' && 'duration-500',
          navbarPresentation.motion === 'calm' && 'duration-200',
          navbarSpec.behavior.scroll === 'shrink' && isScrolled && 'max-w-6xl px-3 shadow-xl',
          navbarSpec.behavior.scroll === 'solidify' && isScrolled && 'bg-background/90 shadow-xl'
        )
  );

  const renderExplicitDesktopNav = () => (
    <nav className={cn('hidden flex-1 items-center md:flex', navbarPatternNavClasses[navbarSpec.pattern], layoutClasses[navbarConfig.layout])}>
      <div className={cn('flex items-center', navItemSpacingClasses[navItemConfig.spacing])}>
        {visibleExplicitNavItems.map((item) => (
          <Link
            key={item.id}
            href={getHrefForTarget(item)}
            onClick={handleExplicitNavClick(item)}
            className={getNavItemClasses(isExplicitItemActive(item))}
          >
            {renderExplicitIcon(item)}
            {item.label}
          </Link>
        ))}
        {overflowExplicitNavItems.length > 0 ? (
          <NavigationMenu viewport={false}>
            <NavigationMenuList>
              <NavigationMenuItem>
                <NavigationMenuTrigger
                  className={cn(getNavItemClasses(overflowExplicitNavItems.some(isExplicitItemActive)), 'data-[state=open]:bg-accent')}
                >
                  More
                </NavigationMenuTrigger>
                <NavigationMenuContent>
                  <ul className="grid w-[220px] gap-1 p-2">
                    {overflowExplicitNavItems.map((item) => (
                      <li key={item.id}>
                        <NavigationMenuLink asChild>
                          <Link
                            href={getHrefForTarget(item)}
                            onClick={handleExplicitNavClick(item)}
                            className={cn(
                              'flex items-center gap-2 rounded-md p-3 text-sm leading-none no-underline outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground',
                              isExplicitItemActive(item) && 'bg-accent text-accent-foreground'
                            )}
                          >
                            {renderExplicitIcon(item)}
                            <span className="font-medium leading-none">{item.label}</span>
                          </Link>
                        </NavigationMenuLink>
                      </li>
                    ))}
                  </ul>
                </NavigationMenuContent>
              </NavigationMenuItem>
            </NavigationMenuList>
          </NavigationMenu>
        ) : null}
      </div>
    </nav>
  );

  const renderDesktopCta = () => {
    if (!ctaNavItem) return null;

    return (
      <Button variant="default" size="sm" asChild className="hidden sm:inline-flex">
        <Link href={getHrefForTarget(ctaNavItem)} onClick={handleExplicitNavClick(ctaNavItem)}>
          {ctaNavItem.label}
        </Link>
      </Button>
    );
  };

  const renderFallbackDesktopNav = () => (
    <NavigationMenu viewport={false} className={cn('hidden md:flex flex-1', navbarPatternNavClasses[navbarSpec.pattern], layoutClasses[navbarConfig.layout])}>
      <NavigationMenuList className={navItemSpacingClasses[navItemConfig.spacing]}>
        {publicMenuItems.map((item) => (
          <NavigationMenuItem key={item.id}>
            {item.submenu && item.submenu.length > 0 ? (
              <>
                <NavigationMenuTrigger className={cn(getNavItemClasses(isParentActive(item)), 'data-[state=open]:bg-accent')}>
                  {navItemConfig.showIcons && item.icon && <item.icon className="h-4 w-4" />}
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
                              'flex items-center gap-2 rounded-md p-3 text-sm leading-none no-underline outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground',
                              isMenuItemActive(subItem.path) && 'bg-accent text-accent-foreground'
                            )}
                          >
                            {navItemConfig.showIcons && subItem.icon && <subItem.icon className="h-4 w-4" />}
                            <div className="font-medium leading-none">{subItem.label}</div>
                          </Link>
                        </NavigationMenuLink>
                      </li>
                    ))}
                  </ul>
                </NavigationMenuContent>
              </>
            ) : (
              <NavigationMenuLink asChild>
                <Link href={item.path} className={getNavItemClasses(isMenuItemActive(item.path))}>
                  {navItemConfig.showIcons && item.icon && <item.icon className="h-4 w-4" />}
                  {item.label}
                </Link>
              </NavigationMenuLink>
            )}
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );

  const renderExplicitMobileNav = (mode: 'sheet' | 'overlay') => (
    <nav className={cn('flex flex-col', mode === 'overlay' ? 'gap-5' : 'gap-1 p-4')}>
      {explicitNavItems.map((item) => (
        <Link
          key={item.id}
          href={getHrefForTarget(item)}
          onClick={handleExplicitNavClick(item)}
          className={getNavItemClasses(isExplicitItemActive(item), mode === 'overlay' ? 'overlay' : 'default')}
        >
          {renderExplicitIcon(item)}
          {item.label}
        </Link>
      ))}
      {mode !== 'overlay' && (
        <>
          <div className="my-4 border-t" />
          {showUserMenu ? (
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <User className="h-4 w-4" />
              Sign In
            </Link>
          ) : null}
        </>
      )}
    </nav>
  );

  const renderFallbackMobileNav = () => (
    <nav className="flex flex-col gap-1 p-4">
      {publicMenuItems.map((item) =>
        item.submenu && item.submenu.length > 0 ? (
          <Collapsible key={item.id}>
            <CollapsibleTrigger className={cn('flex w-full items-center justify-between', getNavItemClasses(isParentActive(item)))}>
              <span className="flex items-center gap-2">
                {navItemConfig.showIcons && item.icon && <item.icon className="h-4 w-4" />}
                {item.label}
              </span>
              <ChevronDown className="rotate-chevron h-4 w-4" />
            </CollapsibleTrigger>
            <CollapsibleContent className="pl-4 pt-1">
              {item.submenu.map((subItem) => (
                <Link
                  key={subItem.id}
                  href={subItem.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    getNavItemClasses(isMenuItemActive(subItem.path)),
                    isMenuItemActive(subItem.path) && 'bg-accent text-accent-foreground'
                  )}
                >
                  {navItemConfig.showIcons && subItem.icon && <subItem.icon className="h-4 w-4" />}
                  {subItem.label}
                </Link>
              ))}
            </CollapsibleContent>
          </Collapsible>
        ) : (
          <Link
            key={item.id}
            href={item.path}
            onClick={() => setMobileMenuOpen(false)}
            className={cn(
              getNavItemClasses(isMenuItemActive(item.path)),
              isMenuItemActive(item.path) && 'bg-accent text-accent-foreground'
            )}
          >
            {navItemConfig.showIcons && item.icon && <item.icon className="h-4 w-4" />}
            {item.label}
          </Link>
        )
      )}
      <div className="my-4 border-t" />
      {showUserMenu ? (
        <Link
          href="/login"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <User className="h-4 w-4" />
          Sign In
        </Link>
      ) : null}
    </nav>
  );

  return (
    <>
      <header className={headerClasses}>
        <div className={shellClasses} style={navbarPresentation.radius ? { borderRadius: navbarPresentation.radius } : undefined}>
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

          <div className="mr-6">{renderLogo()}</div>

          {useExplicitNavItems ? renderExplicitDesktopNav() : renderFallbackDesktopNav()}

          {navbarConfig.layout === 'spread' && <div className="hidden flex-1 md:block" />}

          <div className="flex items-center gap-2">
            {searchPath ? (
              <Button variant="ghost" size="icon" asChild>
                <Link href={searchPath}>
                  <Search className="h-5 w-5" />
                  <span className="sr-only">Search</span>
                </Link>
              </Button>
            ) : null}
            {renderDesktopCta()}
            {showUserMenu ? (
              <Button variant="outline" size="sm" asChild className="hidden sm:flex">
                <Link href="/login">
                  <User className="mr-2 h-4 w-4" />
                  Sign In
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {navbarSpec.behavior.mobile === 'fullscreen-overlay' || publicChromeConfig.header.mobileMenu.variant === 'fullscreen-overlay' ? (
        mobileMenuOpen ? (
          <div className="fixed inset-0 z-[60] bg-background/90 backdrop-blur-2xl">
            <div className="flex h-full flex-col px-6 py-6 sm:px-8">
              <div className="flex items-center justify-between">
                {renderLogo(true)}
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="icon" onClick={() => setMobileMenuOpen(false)}>
                    <X className="h-5 w-5" />
                    <span className="sr-only">Close menu</span>
                  </Button>
                </div>
              </div>

              <div className="flex flex-1 items-center">
                <div className="w-full">
                  {useExplicitNavItems ? renderExplicitMobileNav('overlay') : (
                    <div className="space-y-8">
                      {publicMenuItems.map((item) => (
                        <div key={item.id} className="space-y-3">
                          {item.submenu && item.submenu.length > 0 ? (
                            <>
                              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">{item.label}</p>
                              <div className="flex flex-col gap-3">
                                {item.submenu.map((subItem) => (
                                  <Link
                                    key={subItem.id}
                                    href={subItem.path}
                                    onClick={() => setMobileMenuOpen(false)}
                                    className={getNavItemClasses(isMenuItemActive(subItem.path), 'overlay')}
                                  >
                                    {subItem.label}
                                  </Link>
                                ))}
                              </div>
                            </>
                          ) : (
                            <Link
                              href={item.path}
                              onClick={() => setMobileMenuOpen(false)}
                              className={getNavItemClasses(isMenuItemActive(item.path), 'overlay')}
                            >
                              {item.label}
                            </Link>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null
      ) : (
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetContent side="left" className="w-80 p-0">
            <SheetHeader className="border-b px-6 py-4">
              <SheetTitle>{renderLogo(true)}</SheetTitle>
              <SheetDescription className="sr-only">Mobile navigation menu</SheetDescription>
            </SheetHeader>
            {useExplicitNavItems ? renderExplicitMobileNav('sheet') : renderFallbackMobileNav()}
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}

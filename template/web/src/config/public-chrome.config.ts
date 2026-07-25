/**
 * Public Chrome Configuration
 * Default configuration - will be overwritten by generator
 */

export interface PublicNavRouteTarget {
  type: 'route';
  path: string;
}

export interface PublicNavSectionTarget {
  type: 'section';
  sectionId: string;
}

export type PublicNavTarget = PublicNavRouteTarget | PublicNavSectionTarget;

export interface PublicNavItem {
  id: string;
  label: string;
  icon?: string;
  target: PublicNavTarget;
}

export interface PublicHeaderMobileMenu {
  variant: 'sheet' | 'fullscreen-overlay';
}

export interface PublicChromeHeader {
  variant: 'default' | 'landing-glass';
  position: 'sticky' | 'fixed' | 'static';
  scrollBehavior: 'none' | 'shrink' | 'solidify';
  themeToggle: boolean;
  navItems: PublicNavItem[];
  mobileMenu: PublicHeaderMobileMenu;
}

export interface PublicFooterLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface PublicFooterColumn {
  title: string;
  links: PublicFooterLink[];
}

export interface PublicFooterSocial {
  platform: string;
  label?: string;
  href: string;
}

export interface PublicChromeFooter {
  variant: 'minimal' | 'marketing-columns';
  description?: string;
  columns: PublicFooterColumn[];
  socials: PublicFooterSocial[];
  showBackToTop: boolean;
}

export interface PublicChromeConfig {
  appName: string;
  header: PublicChromeHeader;
  footer: PublicChromeFooter;
}

export const publicChromeConfig: PublicChromeConfig = {
  appName: 'Application',
  header: {
    variant: 'default',
    position: 'sticky',
    scrollBehavior: 'none',
    themeToggle: true,
    navItems: [],
    mobileMenu: {
      variant: 'sheet',
    },
  },
  footer: {
    variant: 'minimal',
    columns: [],
    socials: [],
    showBackToTop: false,
  },
};

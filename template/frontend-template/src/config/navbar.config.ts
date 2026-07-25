/**
 * Navbar Configuration
 * Default configuration - will be overwritten by generator
 */

export interface NavbarLogo {
  type: 'text' | 'image' | 'icon';
  value: string;
  href: string;
}

export interface NavbarBrand {
  name: string;
  visible: boolean;
}

export interface CartFooterButton {
  label: string;
  path: string;
  variant?: 'default' | 'outline' | 'ghost' | 'secondary' | 'destructive' | 'link';
}

export interface NavbarCart {
  enabled: boolean;
  basketId: string;
  persistence?: 'local' | 'server';
  footerButton?: CartFooterButton;
}

export interface NavbarSearch {
  enabled: boolean;
  path: string;
}

export interface NavbarFeatures {
  themeToggle: boolean;
  userMenu: boolean;
  cart?: NavbarCart;
  search?: NavbarSearch;
}

export interface NavbarNavItems {
  variant: 'button' | 'text' | 'pill' | 'underline';
  spacing: 'compact' | 'default' | 'relaxed';
  fontSize: 'sm' | 'default' | 'lg';
  showIcons: boolean;
  uppercase: boolean;
}

export interface NavbarStyle {
  structure: 'standard' | 'centered-logo' | 'menu-first' | 'masthead' | 'floating-pill';
  surface: 'solid' | 'transparent' | 'glass' | 'dark' | 'borderless';
  brand: 'wordmark' | 'mark-box' | 'image' | 'centered-mark' | 'large-masthead';
  links: 'plain' | 'underline' | 'pill' | 'button' | 'mono-uppercase';
  actions: 'minimal-icons' | 'cta-right' | 'auth-right' | 'search-cart-auth';
  mobile: 'sheet' | 'fullscreen-overlay' | 'menu-label';
  density: 'compact' | 'default' | 'spacious';
}

export interface NavbarPresentation {
  /** CSS border-radius applied to the navbar's inner shell, e.g. '9999px' for a floating pill */
  radius?: string;
  /** Font used for nav links: 'body' (primary sans) or 'headline' (serif display face) */
  navFont: 'body' | 'headline';
  /** Font used for the brand/logo text */
  brandFont: 'body' | 'headline';
}

export type NavbarZone =
  | 'menu-toggle'
  | 'brand'
  | 'primary-nav'
  | 'secondary-nav'
  | 'search'
  | 'cart'
  | 'cta'
  | 'auth'
  | 'account'
  | 'theme';

export type NavbarPattern =
  | 'marketing-simple'
  | 'marketing-centered'
  | 'marketing-mega'
  | 'editorial-masthead'
  | 'commerce-category'
  | 'product-topbar'
  | 'product-shell'
  | 'dashboard-topbar'
  | 'minimal-auth';

export interface NavbarSpec {
  surface: 'public' | 'app' | 'shared';
  pattern: NavbarPattern;
  anatomy: NavbarZone[];
  navigation: {
    maxVisibleItems: number;
    overflow: 'none' | 'collapse' | 'grouped';
    activeStrategy: 'page' | 'section' | 'hybrid';
    dropdownStrategy: 'none' | 'disclosure' | 'mega';
  };
  behavior: {
    position: 'sticky' | 'fixed' | 'static';
    scroll: 'none' | 'solidify' | 'shrink';
    mobile: 'sheet' | 'fullscreen-overlay' | 'menu-label';
  };
  designBinding: {
    density: 'compact' | 'default' | 'spacious';
    surfaceIntent: 'solid' | 'transparent' | 'glass' | 'dark' | 'borderless';
    brandEmphasis: 'wordmark' | 'mark-box' | 'image' | 'centered-mark' | 'large-masthead';
    linkTreatment: 'plain' | 'underline' | 'pill' | 'button' | 'mono-uppercase';
    utilityTreatment: 'minimal-icons' | 'cta-right' | 'auth-right' | 'search-cart-auth';
  };
}

export interface NavbarConfig {
  layout: 'spread' | 'centered' | 'minimal';
  size: 'sm' | 'default' | 'lg';
  position: 'sticky' | 'fixed' | 'static';
  logo: NavbarLogo;
  brand: NavbarBrand;
  features: NavbarFeatures;
  navItems: NavbarNavItems;
  style: NavbarStyle;
  spec: NavbarSpec;
  presentation: NavbarPresentation;
}

export const navbarConfig: NavbarConfig = {
  layout: 'spread',
  size: 'default',
  position: 'sticky',
  logo: {
    type: 'text',
    value: 'App',
    href: '/',
  },
  brand: {
    name: 'Application',
    visible: true,
  },
  features: {
    themeToggle: true,
    userMenu: true,
  },
  navItems: {
    variant: 'button',
    spacing: 'default',
    fontSize: 'default',
    showIcons: true,
    uppercase: false,
  },
  style: {
    structure: 'standard',
    surface: 'solid',
    brand: 'mark-box',
    links: 'plain',
    actions: 'auth-right',
    mobile: 'sheet',
    density: 'default',
  },
  spec: {
    surface: 'shared',
    pattern: 'marketing-simple',
    anatomy: ['brand', 'primary-nav', 'theme', 'auth'],
    navigation: {
      maxVisibleItems: 6,
      overflow: 'collapse',
      activeStrategy: 'page',
      dropdownStrategy: 'disclosure',
    },
    behavior: {
      position: 'sticky',
      scroll: 'none',
      mobile: 'sheet',
    },
    designBinding: {
      density: 'default',
      surfaceIntent: 'solid',
      brandEmphasis: 'mark-box',
      linkTreatment: 'plain',
      utilityTreatment: 'auth-right',
    },
  },
  presentation: {
    navFont: 'body',
    brandFont: 'body',
  },
};

/**
 * Size class mappings for navbar height
 */
export const sizeClasses: Record<NavbarConfig['size'], string> = {
  sm: 'h-12',
  default: 'h-14',
  lg: 'h-16',
};

/**
 * Position class mappings for scroll behavior
 */
export const positionClasses: Record<NavbarConfig['position'], string> = {
  sticky: 'sticky top-0',
  fixed: 'fixed top-0 left-0 right-0',
  static: '',
};

/**
 * Nav item spacing class mappings
 */
export const navItemSpacingClasses: Record<NavbarNavItems['spacing'], string> = {
  compact: 'gap-0',
  default: 'gap-1',
  relaxed: 'gap-2',
};

/**
 * Nav item font size class mappings
 */
export const navItemFontSizeClasses: Record<NavbarNavItems['fontSize'], string> = {
  sm: 'text-xs',
  default: 'text-sm',
  lg: 'text-base',
};

/**
 * Nav item variant base classes
 */
export const navItemVariantClasses: Record<NavbarNavItems['variant'], { base: string; active: string }> = {
  button: {
    base: 'inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none',
    active: 'bg-accent text-accent-foreground',
  },
  text: {
    base: 'inline-flex items-center gap-2 px-3 py-2 font-medium transition-colors hover:text-foreground text-muted-foreground',
    active: 'text-foreground',
  },
  pill: {
    base: 'inline-flex items-center gap-2 px-4 py-1.5 font-medium rounded-full transition-colors hover:bg-accent hover:text-accent-foreground',
    active: 'bg-primary text-primary-foreground',
  },
  underline: {
    base: 'inline-flex items-center gap-2 px-3 py-2 font-medium transition-colors border-b-2 border-transparent hover:border-foreground/30',
    active: 'border-primary text-primary',
  },
};

export const navbarSurfaceClasses: Record<NavbarStyle['surface'], string> = {
  solid: 'border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60',
  transparent: 'bg-transparent',
  glass: 'border-b border-border/40 bg-background/60 backdrop-blur-xl supports-backdrop-filter:bg-background/50',
  dark: 'border-b border-white/10 bg-neutral-950 text-white dark:bg-neutral-950 dark:text-white',
  borderless: 'bg-background',
};

export const navbarShellClasses: Record<NavbarStyle['structure'], string> = {
  standard: 'mx-auto flex w-full max-w-7xl items-center px-4',
  'centered-logo': 'mx-auto grid w-full max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-4',
  'menu-first': 'mx-auto flex w-full max-w-7xl items-center px-4',
  masthead: 'mx-auto flex w-full max-w-7xl flex-col items-center justify-center gap-3 px-4 py-4',
  'floating-pill': 'mx-auto flex w-[calc(100%-2rem)] max-w-7xl items-center rounded-full border border-border/60 bg-background/80 px-4 shadow-lg backdrop-blur-xl',
};

export const navbarPatternShellClasses: Record<NavbarPattern, string> = {
  'marketing-simple': 'mx-auto flex w-full max-w-7xl items-center gap-4 px-4',
  'marketing-centered': 'mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4',
  'marketing-mega': 'mx-auto flex w-full max-w-7xl items-center gap-5 px-4',
  'editorial-masthead': 'mx-auto flex w-full max-w-7xl flex-col items-center justify-center gap-3 px-4 py-4',
  'commerce-category': 'mx-auto flex w-full max-w-7xl items-center gap-4 px-4',
  'product-topbar': 'mx-auto flex w-full max-w-7xl items-center gap-3 px-4',
  'product-shell': 'mx-auto flex w-full max-w-7xl items-center gap-3 px-4',
  'dashboard-topbar': 'mx-auto flex w-full max-w-7xl items-center gap-3 px-4',
  'minimal-auth': 'mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4',
};

export const navbarPatternNavClasses: Record<NavbarPattern, string> = {
  'marketing-simple': 'justify-center',
  'marketing-centered': 'justify-center',
  'marketing-mega': 'justify-start',
  'editorial-masthead': 'justify-center',
  'commerce-category': 'justify-start',
  'product-topbar': 'justify-start',
  'product-shell': 'justify-start',
  'dashboard-topbar': 'justify-start',
  'minimal-auth': 'justify-end',
};

export const navbarBrandClasses: Record<NavbarStyle['brand'], { link: string; mark: string; text: string }> = {
  wordmark: {
    link: 'flex items-center gap-3',
    mark: 'hidden',
    text: 'font-semibold tracking-tight',
  },
  'mark-box': {
    link: 'flex items-center gap-3',
    mark: 'flex items-center justify-center rounded-lg bg-primary text-primary-foreground',
    text: 'font-semibold tracking-tight',
  },
  image: {
    link: 'flex items-center gap-3',
    mark: 'overflow-hidden rounded-lg',
    text: 'font-semibold tracking-tight',
  },
  'centered-mark': {
    link: 'flex items-center justify-center gap-3',
    mark: 'flex items-center justify-center rounded-full bg-primary text-primary-foreground',
    text: 'font-semibold tracking-tight',
  },
  'large-masthead': {
    link: 'flex flex-col items-center gap-2',
    mark: 'hidden',
    text: 'text-2xl font-bold tracking-tight md:text-4xl',
  },
};

export const navbarLinkRecipeClasses: Record<NavbarStyle['links'], { base: string; active: string }> = {
  plain: {
    base: 'inline-flex items-center gap-2 px-3 py-2 font-medium text-muted-foreground transition-colors hover:text-foreground',
    active: 'text-foreground',
  },
  underline: {
    base: 'inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2 font-medium transition-colors hover:border-foreground/30',
    active: 'border-primary text-primary',
  },
  pill: {
    base: 'inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-medium transition-colors hover:bg-accent hover:text-accent-foreground',
    active: 'bg-primary text-primary-foreground',
  },
  button: {
    base: 'inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none',
    active: 'bg-accent text-accent-foreground',
  },
  'mono-uppercase': {
    base: 'inline-flex items-center gap-2 border-b border-transparent px-3 py-2 font-mono text-xs font-semibold uppercase tracking-[0.18em] transition-colors hover:border-current',
    active: 'border-current text-primary',
  },
};

/** The shapes of the files Studio writes for each site (src/site/*). */

export interface SiteLink {
  label: string;
  href: string;
}

export interface SiteConfig {
  name: string;
  description: string;
  /** The public address, or '' when it isn't known yet. */
  url: string;
  /** A BCP 47 tag: "en-GB". */
  locale: string;
  nav: {
    links: SiteLink[];
    cta: SiteLink | null;
  };
  footer: {
    columns: { title: string; links: SiteLink[] }[];
    note: string;
  };
  contact: {
    email: string;
    phone: string;
    address: string;
    socials: { network: string; url: string }[];
  };
  logo: {
    mode: 'image' | 'wordmark';
    /** A key of src/site/assets.ts. */
    asset?: string;
  };
  pages: { path: string; title: string }[];
  motion: {
    smoothScroll: boolean;
    personality: 'calm' | 'editorial' | 'kinetic';
  };
  darkMode: boolean;
  /** The site's corner in px: charts draw their shapes with it. */
  shape?: { radius: number };
}

export interface SiteAsset {
  src: string;
  alt: string;
  width: number;
  height: number;
  kind: 'logo' | 'photo';
}

/** Uploaded pictures by key, used as `asset:<key>`. */
export type SiteAssets = Record<string, SiteAsset>;

export interface SiteFormField {
  key: string;
  label: string;
  type: 'text' | 'email' | 'phone' | 'longText' | 'select' | 'date' | 'number' | 'checkbox';
  required: boolean;
  options?: string[];
}

export interface SiteFormDef {
  key: string;
  title: string;
  fields: SiteFormField[];
  /** What the visitor reads after sending. */
  success: string;
}

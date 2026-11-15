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

/** A clip on a cinematic site, prepared by Studio: paths under public/. */
export interface SiteVideo {
  /** H.264, muted, starts fast. */
  mp4: string;
  webm?: string;
  /** A smaller one for phones. */
  mobile?: string;
  /** Every frame a keyframe, for a video the scroll plays (ScrollVideo). */
  scrub?: string;
  /** A still of its first moment: what shows before it plays, without JavaScript, and under reduced motion. */
  poster: string;
  width: number;
  height: number;
  duration: number;
  alt: string;
}

/** Clips by key, used as `video:<key>`. */
export type SiteVideos = Record<string, SiteVideo>;

/** A colourway of a model: one of its own variants, or its parts painted (by material name). */
export interface SiteModelLook {
  name: string;
  swatch: string;
  variant?: string;
  paint?: Record<string, { color?: string; finish?: string }>;
}

/** A feature pinned on a model's surface (normalised space: centred, longest side 2). */
export interface SiteModelHotspot {
  id: string;
  title: string;
  text: string;
  point: [number, number, number];
  normal: [number, number, number];
}

/** A 3D model on a WebGL site, prepared by Studio: one optimised GLB and a still of it, paths under public/. */
export interface SiteModel {
  glb: string;
  poster: string;
  alt: string;
  name: string;
  /** Its parts, by material name, with what each is ("upper", "sole"); only named ones can be painted. */
  parts?: { material: string; area: string }[];
  /** Its own colourways, by name. */
  variants?: string[];
  looks?: SiteModelLook[];
  hotspots?: SiteModelHotspot[];
  /** Separate meshes in it: an exploded view needs three or more. */
  meshes?: number;
}

/** 3D models by key, used as `model:<key>`. */
export type SiteModels = Record<string, SiteModel>;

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

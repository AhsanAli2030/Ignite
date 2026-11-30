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
    /** Opening hours, a line each ("Mon to Fri 8am to 5pm", or "Leeds: daily 9 to 6" with more than one place). Absent when the site gave none. */
    hours?: string[];
    /** The site's main action, for a footer that ends on it. Absent on older sites: `nav.cta` is the same thing. */
    action?: SiteLink;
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
  /** The same in AV1, played first where the browser can: smaller for the same picture. */
  av1?: string;
  mobileAv1?: string;
  /** The poster as the phone file is framed (upright, around the subject). */
  posterMobile?: string;
  /** Stills a phone draws instead of scrubbing: `<base><n>.webp`, `count` of them. */
  frames?: { base: string; count: number };
  /** A strip of 12 small frames side by side, for a pointer to scrub a card. */
  sprite?: string;
  /** Where its subject is, 0 to 1: what a crop keeps. */
  focal?: [number, number];
  /** A tiny blurred still (a data URL), shown before the poster arrives. */
  lqip?: string;
  /** Made to loop with no seam. */
  loop?: boolean;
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
  /**
   * The model taken apart into pictures, for a 3D parallax page (no WebGL): `whole` is all of it, `parts` each part alone
   * from the same camera, farthest first, so laid over each other they are the whole again.
   */
  cut?: { whole: string; parts: SiteModelPart[] };
  /** A full turn of it as stills, for a turn the scroll plays: `frames` of them, `<base><n>.webp` (`m<n>` for phones). */
  turn?: { base: string; frames: number; size: number };
}

/** One part of a model taken apart: its picture, its box on the frame, where it goes and where a leader line starts. */
export interface SiteModelPart {
  src: string;
  /** Its box on the frame, 0 to 1: [x, y, w, h]. */
  box: [number, number, number, number];
  /** Where a leader line starts on it, 0 to 1 of the frame. */
  anchor: [number, number];
  /** Where it goes when the model comes apart: across and down (fractions of the frame), and towards the camera. */
  out: [number, number, number];
}

/**
 * A photo prepared by Studio for a 3D parallax page, used as `scene:<key>`: the photo, its subject cut out, the
 * background without the subject, and planes by depth (farthest first). Paths under public/.
 */
export interface SitePicture {
  photo: string;
  /** The subject alone, on nothing: only when `cutout` (Studio checked it reads as a clean cut-out). */
  subject: string;
  /** The photo with the subject taken out and the place filled. */
  back: string;
  bands: { src: string; near: number }[];
  width: number;
  height: number;
  alt: string;
  cutout: boolean;
  /** The subject's box, 0 to 1: [x, y, w, h], and its middle. */
  box: [number, number, number, number];
  focal: [number, number];
}

/** Prepared photos by key, used as `scene:<key>`. */
export type SitePictures = Record<string, SitePicture>;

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

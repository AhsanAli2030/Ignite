/**
 * The one contract between Studio's creature and whatever it is drawn as.
 *
 * Everything the creature decides (where it goes, what it looks at, what it says, being carried, dozing) is computed
 * without knowing what the body is. Each frame the behaviour hands the body one `BodyFrame` of driving values, and the
 * body draws itself from it. Nothing outside this file's types ever reaches into a body.
 *
 * Bodies that float two hands beside a drawn face (Bisque, Clinker, Gather) share `floating.ts` to implement this. A body
 * that is not that (a loaded model with a jaw morph and a head bone, say) implements `CreatureBody` directly.
 */
import type { Object3D } from 'three';

/** x to the viewer's right, y up, z toward the viewer: world units from the body's middle. */
export type Vec3 = [number, number, number];

/** What the hands are doing, by name: for a body that plays a clip rather than moving two hands to `BodyFrame.hands`. */
export type HandPose = 'rest' | 'listen' | 'work' | 'talk' | 'point' | 'cheer' | 'help' | 'tuck' | 'dangle' | 'juggle';

/** One frame of what the behaviour wants from the body. The same object is reused: read it in `draw`, do not keep it. */
export interface BodyFrame {
  /** Seconds since the last frame, at most 0.05. */
  dt: number;
  /** Seconds, for ambient motion (flicker, sway). Held at 0 when the person asked for reduced motion: a body that only uses `time` for motion holds still. */
  time: number;

  /** Eyes: 0 shut, 1 open, up to 1.25 wide. A blink is already in it. */
  open: number;
  /** Where the eyes point: x to the viewer's right, y up, each -1 to 1. */
  look: [number, number];
  /** -1 to 1: sad to glad. */
  smile: number;
  /** 0 to 1: the worried droop of the eyes. */
  droop: number;
  /** -1 eyes shut as arcs for sleep, 0 plain eyes, 1 happy arcs. */
  arc: number;
  /** 0 to 1: how far the mouth is open. */
  mouth: number;
  /** 0 to 1: how wide the mouth is, for the shape of a syllable. */
  mouthWide: number;
  /** 0 cold to 1 white-hot: how worked up it is. */
  heat: number;
  /** 0 to 1: sleeping breath. */
  breathe: number;

  /** Radians: turned to the viewer's right when positive. */
  turn: number;
  /** Radians: face tipped down when positive. */
  pitch: number;
  /** Radians: leaning to the viewer's left when positive. */
  roll: number;
  /** World units up from where it hovers, a hop included. Never includes the idle bob: that is the body's own. */
  lift: number;
  /** The part of `lift` that is a jump. */
  hop: number;
  /** Signed fraction, about -0.5 to 0.8: negative squashed (landing, braced), positive stretched (moving fast, hanging from a hand). The body decides how much shows. */
  squash: number;

  /** Where the left and the right hand want to be, in world units from the middle of the body. */
  hands: [Vec3, Vec3];
  /** The same, by name. */
  pose: HandPose;
  /** In a hand, held off the ground. */
  carried: boolean;
}

/** The body's box in world units, middle at the origin. The camera is fitted to its height and the hit box and the clear-spot check come from it. */
export interface BodySize {
  width: number;
  height: number;
  /** How much of the body must show for its eyes to be seen: world units from the top of the box down through the bottom of the eyes (default: all of it). A creature with less room than that still shows only what fits. */
  peek?: number;
}

/**
 * The colours a body glows in, by role. `KILN_HEAT` is Kiln's orange: a body made without a `Heat` wears it. It lives here, not in `floating.ts`,
 * because this file imports three.js only as types: Home's glass reads it without pulling three.js in.
 */
export interface Heat {
  /** 6 stops, cold to white-hot. */
  ramp: readonly string[];
  /** The glow disc's centre and middle (its alphas are in code). */
  glow: readonly [string, string];
  /** The sparks. */
  spark: string;
  /** The warm panel under the body that the glaze and the glass reflect. */
  bounce: string;
  /** Gather's glass (and Home's): the four stops of its ramp, `uC0..uC3`. */
  glass: readonly [string, string, string, string];
}
export const KILN_HEAT: Heat = {
  ramp: ['#5c2810', '#a8431a', '#e0631a', '#ff8a1f', '#ffb020', '#fff3d1'],
  glow: ['#ff8a1f', '#ff5a00'],
  spark: '#ffa040',
  bounce: '#ff8a4c',
  glass: ['#5a1606', '#ff5a00', '#ffb020', '#fff3d1'],
};

export interface CreatureBody {
  /** What goes in the scene: the middle of the body at its origin, +y up, +z toward the viewer. */
  readonly object: Object3D;
  readonly size: BodySize;
  /** The colours it glows in; the stage draws the glow, the sparks and the reflections in them (default: `KILN_HEAT`). */
  readonly heat?: Heat;
  /** Draw one frame (move the object, repaint the face, set the heat). Called each frame it is on screen. */
  draw(frame: BodyFrame): void;
  /** The page is on the light theme (true) or the dark one. Optional: a body that reads on both ignores it. */
  setLight?(light: boolean): void;
  /** Free everything it made (geometry, materials, textures). */
  dispose(): void;
}

/** A registered body, or a function that makes one (it may load a model first). */
export type BodyFactory = () => CreatureBody | Promise<CreatureBody>;
export type CreatureName = 'bisque' | 'clinker' | 'gather';

/**
 * The one contract between Studio's creature and whatever it is drawn as.
 *
 * Everything the creature decides (where it goes, what it looks at, what it says, being carried, dozing) is computed
 * without knowing what the body is. Each frame the behaviour hands the body one `BodyFrame` of driving values, and the
 * body draws itself from it. Nothing outside this file's types ever reaches into a body.
 *
 * Bodies that float two hands beside a drawn face (Bisque, Gather) share `floating.ts` to implement this. A body
 * that is not that (a loaded model with a jaw morph and a head bone, say) implements `CreatureBody` directly.
 */
import type { Object3D } from 'three';

/** x to the viewer's right, y up, z toward the viewer: world units from the body's middle. */
export type Vec3 = [number, number, number];

/** What the hands are doing, by name: for a body that plays a clip rather than moving two hands to `BodyFrame.hands`. */
export type HandPose = 'rest' | 'listen' | 'work' | 'talk' | 'point' | 'cheer' | 'help' | 'tuck' | 'dangle' | 'juggle';

/** Where it is on the ladder of being left alone: awake (calm, then emotes), drowsy, asleep, and waking up from either. */
export type Rest = 'awake' | 'drowsy' | 'asleep' | 'waking';

/** One emote a character has, for the picker: how often it is picked (by weight) and the longest it takes. */
export interface EmoteDef {
  id: string;
  weight: number;
  /** Seconds: the longest it takes. The behaviour ends it then, whatever the body still shows (its ways ease it out). */
  dur: number;
  /** It wins while the pointer is near and moving (Gather's peek, Bisque's wave). */
  pointer?: boolean;
  /**
   * What it needs on the page, so the picker leaves it out where there is none: 'perch', an edge it stands on to press (Bisque's tidy, contract-bisque
   * §9: its `knock` hits its perch; the line of characters has none). None: it plays anywhere.
   */
  needs?: 'perch';
}
/** The emote playing now, and the variant picked for this run of it. */
export interface EmoteNow {
  id: string;
  /** Seconds on its own clock: real time times `speed`. */
  t: number;
  /** Its side or direction this run. */
  dir: 1 | -1;
  /** About .82 to 1.18: how big it is this run. */
  size: number;
  /** About .86 to 1.14: how fast its clock runs this run. */
  speed: number;
  /** Which of its variants: 0, 1 or 2. */
  kind: number;
}

/**
 * What the page tells the body as it plays (`CreatureLive.cue`), counted since the body was made (a body put on in another's place starts from 0): a
 * body sees a new cue as a count that went up.
 * blink: Bisque's antenna blinks. open, shut: its hatch. recoil: a throw leaves the hand (Bisque's shot, Gather's snap). wind: the wind-up just
 * before it (Gather's squat, Bisque's draw back). joy: eyes happy for a moment. wide: eyes wide for a moment. dip: the antenna knob is pushed down.
 * twitch: Bisque's servo twitch when its still stack tips (contract-bisque §3.4: the head and the body snap back against the tip, `v` its side).
 */
export interface Cues { blink: number; open: number; shut: number; recoil: number; wind: number; joy: number; wide: number; dip: number; twitch: number }
/** Every cue kind: what `CreatureLive.cue` takes. */
export type CueKind = keyof Cues;

/**
 * A character's own channels, from its manner's ways (components/studio/characters/<name>-ways.ts) to its body (<name>.ts), for what no other
 * code reads (Gather's sleep level and stretch, Bisque's knob and wrists). Empty here on purpose: each character adds its own fields in its own
 * files, under its own name, by declaration merging:
 *   declare module '@/creature/body' { interface OwnFrame { gather?: { sl: number; xsy: number } } }
 * so no shared file changes when a character needs one more. A body reads what is not there as nothing asked.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by each character's files (declaration merging)
export interface OwnFrame {}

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

  /** Where the pose puts the hands before the driver eases them there ([left, right], world units, as `hands`): motor hands follow these. */
  aim: [Vec3, Vec3];
  /**
   * The driver's aimed look before easing (as `look`), null while it only glances: what it looks at on purpose, without the saccades and the glances that
   * `look` also carries. Bisque's lid turns to this. Read only: it may be the mood table's own array.
   */
  gaze: readonly [number, number] | null;
  /** Where it is on the ladder of being left alone, and seconds since it got there. */
  rest: Rest;
  restT: number;
  /**
   * On the frame on which `rest` becomes 'waking' only, what woke it: 'pointer', a pointer move (presence); 'studio', explicit activity (every Studio call,
   * and a press, a key, scroll or typing). Null on every other frame: the ways keep it for the wake (contract-gather §8.3: a Studio wake is the shorter one,
   * and only a pointer wake ends on a look at the pointer).
   */
  woke: 'pointer' | 'studio' | null;
  /** The emote playing, or none. */
  emote: EmoteNow | null;
  /** A trip: the head goes first ('look'), then the move ('go'); null when it is not on one. */
  trip: 'look' | 'go' | null;
  /** The page's cues, counted (`Cues`); `v`: the number each kind's last cue came with (0 when none); `dir`: the last recoil's side. */
  cue: Cues & { v: Cues; dir: number };
  /** Written by a manner's ways and read by bodies; 0 when nothing asks. `lid`: eyelids, 0 open to 1 shut. `dim`: dull, 0 to 1. `glow`: extra glow, 0 to 1. `shiver`: a ripple's strength, 0 to 1. */
  lid: number;
  dim: number;
  glow: number;
  shiver: number;
  /** Bisque's lid over its body (radians), its hatch (0 shut to 1 open) and its antenna (0 to 1). Other bodies ignore it. */
  head: { turn: number; lean: number; hatch: number; light: number };
  /** Where the page asks each hand to be ([left, right], world units from the middle of the body, as `hands`; not scaled by a manner's reach), or null: where its pose puts it. The driver already eases `hands` and `aim` toward it. */
  reach: [Vec3 | null, Vec3 | null];
  /** The character's own channels (`OwnFrame`). */
  own: OwnFrame;
}

/** A frame with every field at rest and nothing asked: the driver and the manners each make theirs with this, then write it every frame. */
export const newFrame = (): BodyFrame => ({
  dt: 0, time: 0, open: .9, look: [0, 0], smile: 0, droop: 0, arc: 0, mouth: 0, mouthWide: .5, heat: 0, breathe: 0, turn: 0, pitch: 0, roll: 0, lift: 0, hop: 0, squash: 0,
  hands: [[0, 0, 0], [0, 0, 0]], pose: 'rest', carried: false,
  aim: [[0, 0, 0], [0, 0, 0]], gaze: null, rest: 'awake', restT: 0, woke: null, emote: null, trip: null,
  cue: { blink: 0, open: 0, shut: 0, recoil: 0, wind: 0, joy: 0, wide: 0, dip: 0, twitch: 0, dir: 0, v: { blink: 0, open: 0, shut: 0, recoil: 0, wind: 0, joy: 0, wide: 0, dip: 0, twitch: 0 } },
  lid: 0, dim: 0, glow: 0, shiver: 0, head: { turn: 0, lean: 0, hatch: 0, light: 0 }, reach: [null, null], own: {},
});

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

/**
 * The optional members below give points in world units from the middle of the body at rest, in one of two ways. As placed: as `BodyFrame.hands`
 * are given (the stage's owner adds the frame's lift; `top`, `mouth`). As drawn: where the thing really is in the body's object after a draw, the
 * lift, the bob, the turn and the side step already in (`palms`, `frost`, `knock`, `bits`; `lights`, all but the bob).
 */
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

  /** The emotes it has, for the picker (none: it has no emotes). */
  readonly emotes?: readonly EmoteDef[];
  /**
   * Its trip: seconds its head goes first, the glide's damping, and the damping when it is thrown (none: today's glide, damping .86 and .78). `press`: how
   * its arrival presses the perch (contract-gather §5.3, contract-bisque §7): a hit of `mass` at `dy` px under the perch's top edge, at the body's x, with
   * velocity (`vx` × the glide's x speed as it lands, min(`max`, `base` + `vy` × the glide's top speed)) px/s, y down; no `max`: no cap. None: Gather's,
   * `{ mass: 2.5, vx: .25, vy: .175, base: 0, dy: 4 }`.
   */
  readonly trip?: { lead: number; damping: number; thrown: number; press?: { mass: number; vx: number; vy: number; base: number; max?: number; dy: number } };
  /** As placed: the top of its head, where a thought the page gives it comes to it (Bisque: its antenna's tip). */
  readonly top?: Vec3;
  /** As placed: its mouth, where what it keeps goes in and what it fires from inside comes out (Bisque: the hatch's opening). */
  readonly mouth?: Vec3;
  /**
   * Its driver's own numbers (the driver's defaults when none), read every step (a ways' getter may change them): the rate its eyes follow what they look
   * at (per second; 9), its squash spring's damping and whether it stops dead once still (9, no), and whether the driver blinks its eyes (true; false:
   * its ways draw every blink: Gather's are `{ blink: false }` always, as they draw its awake blinks too).
   */
  readonly drive?: { look?: number; wob?: { damp: number; snap: boolean }; blink?: boolean };
  /** As drawn, after a draw: where its two hands are ([left, right]), whatever moved them (a servo, a manner's reach, an emote). */
  readonly palms?: readonly [Vec3, Vec3];
  /** As drawn, after a draw: the frosted backdrop's ellipse (its middle and radii), the squash and the roll drawn, and its opacity; null when it draws none. */
  readonly frost?: { x: number; y: number; rx: number; ry: number; sx: number; sy: number; roll: number; a: number } | null;
  /**
   * As drawn, after a draw, less the idle bob: its own lights, which light its perch. A pool cannot show a bob at its size, and one that bobbed would paint
   * its perch again all the time (final review, Important 1): each is where it would be with the bob at 0 (the perch-steady point). `at[2]` is the light's
   * height in front of the page (world units: the stage's owner multiplies by px per unit).
   */
  readonly lights?: readonly { at: Vec3; power: number; color: string }[];
  /** The frame it was last given to draw (a body in a manner, `withManner`: what its heat and its lift really were, after its ways), or none: the frame handed to `draw` is what it drew. */
  readonly drawn?: BodyFrame;
  /** As drawn, after the draw in which it happens, and only then: an emote that touches what it stands on (`v` in px/s, y down); the stage's owner hits the perch. */
  readonly knock?: { at: Vec3; v: [number, number]; mass: number } | null;
  /** As drawn, after a draw: small glowing things an emote has in the air outside the body (Gather's spark to itself), drawn on the page by `frost.ts` `placeBits`, not in the body's small canvas. `d`: diameter in px; `a`: opacity. */
  readonly bits?: readonly { at: Vec3; d: number; a: number }[];
}

/** A registered body, or a function that makes one (it may load a model first). */
export type BodyFactory = () => CreatureBody | Promise<CreatureBody>;
export type CreatureName = 'bisque' | 'gather' | 'flare';

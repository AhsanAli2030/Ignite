'use client';

/**
 * Studio's agent, drawn: a small figure in a cap who acts out what the agents are doing. One hand-built SVG, every
 * pose made of the same few parts, moved by CSS (`studio-av-*` in globals.css). Each pose is a good drawing when still,
 * so reduced motion simply holds it. Ink is `currentColor`, the cap and the tools are the primary colour, so it sits in
 * light and dark and takes on a project's accent. The written exception to Studio's motion rules is in the design doc.
 */
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const AVATAR_STATES = ['thinking', 'exploring', 'collecting', 'reading', 'designing', 'writing', 'building', 'checking', 'fixing', 'done', 'stuck'] as const;
export type AvatarState = (typeof AVATAR_STATES)[number];

/** A moving part, turning or sliding around a point in the drawing's own 120×120 box. */
function Part({ m, at, delay, children }: { m: string; at?: [number, number]; delay?: number; children: ReactNode }) {
  const style: CSSProperties = {};
  if (at) style.transformOrigin = `${at[0]}px ${at[1]}px`;
  if (delay) style.animationDelay = `${delay}s`;
  return <g className={`studio-av-${m}`} style={style}>{children}</g>;
}

const Ink = ({ d }: { d: string }) => <path className="av-ink" d={d} />;
const Accent = ({ d }: { d: string }) => <path className="av-accent" d={d} />;

/** The head: paper-filled so lines behind it stop at its edge, with eyes that blink, a cap and a brim. */
function Head({ x = 58, y = 30, look = 0, eyes = 'blink', tilt = 0 }: { x?: number; y?: number; look?: number; eyes?: string; tilt?: number }) {
  return (
    <g transform={tilt ? `rotate(${tilt} ${x} ${y})` : undefined}>
      <circle className="av-paper" cx={x} cy={y} r={12} />
      <circle className="av-ink" cx={x} cy={y} r={12} />
      <g className={`studio-av-${eyes}`} style={{ transformOrigin: `${x}px ${y + 2}px` }}>
        <circle className="av-eye" cx={x - 3.2 + look} cy={y + 2} r={1.7} />
        <circle className="av-eye" cx={x + 4.2 + look} cy={y + 2} r={1.7} />
      </g>
      <path className="av-cap" d={`M${x - 12} ${y - 2.5}a12 12 0 0 1 24 0z`} />
      <path className="av-accent" d={`M${x + 8} ${y - 2.5}h8.5`} />
    </g>
  );
}

const Trunk = ({ x = 58, top = 42, hip = 72 }: { x?: number; top?: number; hip?: number }) => <Ink d={`M${x} ${top}L${x} ${hip}`} />;
const Legs = () => <Ink d="M58 72L49 92L47 106h-4M58 72L66 92L68 106h4" />;
/** The scarf: one short accent tail, the only thing that moves in every pose but the still ones. */
const Scarf = ({ x = 58, y = 44 }: { x?: number; y?: number }) => (
  <g className="av-detail"><Part m="flap" at={[x, y]}><Accent d={`M${x} ${y}q-7 .5 -13 5`} /></Part></g>
);

const POSES: Record<AvatarState, () => ReactNode> = {
  /** Hand on chin, three dots taking turns above. */
  thinking: () => (
    <>
      <Part m="sway" at={[58, 104]}>
        <Scarf />
        <Trunk />
        <Legs />
        <Ink d="M58 52q-11 5 -14 15q6 3 14 1" />
        <Ink d="M58 52q10 2 11 10q-2 6 -8 4" />
        <Head look={1} tilt={-5} />
      </Part>
      <g className="studio-dots av-detail">
        <circle className="av-fill-accent" cx={76} cy={16} r={2.4} />
        <circle className="av-fill-accent" cx={85} cy={11} r={2.4} />
        <circle className="av-fill-accent" cx={94} cy={6} r={2.4} />
      </g>
    </>
  ),

  /** Walking right, magnifier sweeping ahead, the ground sliding by. */
  exploring: () => (
    <>
      <path className="av-ink av-thin studio-av-road av-detail" d="M6 106.5H114" />
      <Part m="stride-b" at={[58, 72]}><Ink d="M58 72L47 105h5" /></Part>
      <Part m="stride-a" at={[58, 72]}><Ink d="M58 72L69 105h5" /></Part>
      <Part m="bob">
        <Part m="swing-back" at={[58, 52]}><Ink d="M58 52L55 76" /></Part>
        <Scarf />
        <Trunk />
        <Part m="sweep" at={[58, 52]}>
          <Ink d="M58 52Q70 58 80 50" />
          <Ink d="M80 50L85 44.5" />
          <circle className="av-lens" cx={92} cy={37} r={10} />
          <Accent d="M87 33a7 7 0 0 1 5-3" />
        </Part>
        <Head look={1.6} />
      </Part>
    </>
  ),

  /** Pictures falling from one hand into a tote held in the other. */
  collecting: () => (
    <>
      <Part m="lean" at={[58, 104]}>
        <Legs />
        <Scarf />
        <Trunk />
        <Ink d="M58 52Q68 42 82 48" />
        <Ink d="M58 52Q68 66 80 72" />
        <Head look={2} tilt={5} />
      </Part>
      <Part m="drop"><rect className="av-frame" x={83} y={52} width={9} height={7} rx={1} /></Part>
      <Part m="drop" delay={0.55}><rect className="av-frame-accent" x={84} y={52} width={7} height={7} rx={1} /></Part>
      <Ink d="M80 72q4 -7 8 0q4 -7 8 0" />
      <path className="av-paper" d="M74 74H102L99 104H77Z" />
      <Ink d="M74 74H102L99 104H77Z" />
    </>
  ),

  /** An open page held up, eyes running along its lines, one line lit at a time. */
  reading: () => (
    <>
      <Legs />
      <Scarf />
      <Trunk />
      <Part m="breathe">
        <path className="av-paper" d="M70 44L85 49L100 44V70L85 75L70 70Z" />
        <Ink d="M70 44L85 49L100 44V70L85 75L70 70ZM85 49V75" />
        <g className="av-detail">
          <path className="av-ink av-faint" d="M74 52L81 54.5M74 58L81 60.5M89 54.5L96 52M89 60.5L96 58M89 66.5L96 64" />
          <Part m="scan-line"><Accent d="M74 52L81 54.5" /></Part>
        </g>
        <Ink d="M58 52Q63 64 70 66" />
        <Ink d="M58 52Q70 76 85 75" />
      </Part>
      <Head look={2.2} eyes="scan" tilt={6} />
    </>
  ),

  /** A brush dabbing a board as its swatches fill in. */
  designing: () => (
    <>
      <Legs />
      <Scarf />
      <Trunk />
      <Ink d="M58 52Q46 60 41 68" />
      <path className="av-paper" d="M28 66q7 -7 17 -2q5 3 2 8q-4 6 -13 3q-9 -3 -6 -9z" />
      <Ink d="M28 66q7 -7 17 -2q5 3 2 8q-4 6 -13 3q-9 -3 -6 -9z" />
      <circle className="av-fill-accent av-detail" cx={35} cy={68} r={2} />
      <circle className="av-fill-ink av-detail" cx={41} cy={67} r={1.6} />
      <path className="av-paper" d="M84 30H112V70H84Z" />
      <Ink d="M84 30H112V70H84ZM90 70L87 106M106 70L109 106" />
      <Part m="swatch"><rect className="av-fill-accent" x={89} y={35} width={18} height={8} rx={1} /></Part>
      <Part m="swatch" delay={0.8}><rect className="av-fill-accent-soft" x={89} y={46} width={18} height={8} rx={1} /></Part>
      <Part m="swatch" delay={1.6}><rect className="av-fill-ink" x={89} y={57} width={18} height={8} rx={1} /></Part>
      <Part m="dab" at={[58, 52]}>
        <Ink d="M58 52Q68 54 76 48" />
        <Accent d="M76 48L88 40" />
      </Part>
      <Head look={2} tilt={3} />
    </>
  ),

  /** A sheet on a stand, its lines drawing themselves as the pencil moves. */
  writing: () => (
    <>
      <Legs />
      <Scarf />
      <Trunk />
      <path className="av-paper" d="M78 28H110V78H78Z" />
      <Ink d="M78 28H110V78H78ZM84 78L82 106M104 78L106 106" />
      <g className="av-detail">
        <path className="av-ink av-thin studio-av-line" d="M84 38H104" pathLength={1} />
        <path className="av-ink av-thin studio-av-line av-line-2" d="M84 47H104" pathLength={1} />
        <path className="av-ink av-thin studio-av-line av-line-3" d="M84 56H98" pathLength={1} />
      </g>
      <Ink d="M58 52Q66 62 80 60" />
      <Part m="pencil">
        <Accent d="M80 60L91 49" />
      </Part>
      <Head look={2.2} tilt={4} />
    </>
  ),

  /** Lowering a block onto the stack, then coming back for the next. */
  building: () => (
    <>
      <Part m="squat" at={[58, 106]}>
        <Legs />
        <Scarf />
        <Trunk />
        <Head look={2} tilt={4} />
      </Part>
      <rect className="av-block" x={80} y={92} width={28} height={14} rx={1.5} />
      <rect className="av-block" x={84} y={78} width={20} height={14} rx={1.5} />
      <Part m="place">
        <Ink d="M58 52Q72 50 84 58" />
        <Ink d="M58 54Q72 60 84 66" />
        <rect className="av-block-accent" x={84} y={56} width={20} height={14} rx={1.5} />
      </Part>
      <rect className="av-block av-detail" x={22} y={94} width={16} height={12} rx={1.5} />
    </>
  ),

  /** A clipboard, ticks landing one after another. */
  checking: () => (
    <>
      <Legs />
      <Scarf />
      <Trunk />
      <path className="av-paper" d="M76 34H106V82H76Z" />
      <Ink d="M76 34H106V82H76Z" />
      <Ink d="M85 34V29H97V34" />
      <g className="av-detail">
        <path className="av-ink av-faint" d="M94 45H101M94 57H101M94 69H101" />
        <path className="av-accent av-bold studio-av-tick" d="M81 45l3 3l5 -6" pathLength={1} />
        <path className="av-accent av-bold studio-av-tick av-line-2" d="M81 57l3 3l5 -6" pathLength={1} />
        <path className="av-accent av-bold studio-av-tick av-line-3" d="M81 69l3 3l5 -6" pathLength={1} />
      </g>
      <Ink d="M58 52Q64 68 76 70" />
      <Ink d="M58 52Q68 52 76 54" />
      <Part m="nod" at={[58, 40]}><Head look={2.2} tilt={4} /></Part>
    </>
  ),

  /** A wrench turning on a bolt. */
  fixing: () => (
    <>
      <Part m="lean" at={[58, 104]}>
        <Legs />
        <Scarf />
        <Trunk />
        <Head look={2.2} tilt={6} />
      </Part>
      <rect className="av-block" x={76} y={74} width={36} height={32} rx={2} />
      <circle className="av-fill-ink" cx={94} cy={82} r={3.4} />
      <Part m="wrench" at={[94, 82]}>
        <Accent d="M72 66L87.5 77.3" />
        <g transform="rotate(36 94 82)"><Accent d="M100.5 76.5a8.5 8.5 0 1 0 0 11" /></g>
      </Part>
      <Ink d="M58 52Q64 62 72 66" />
      <g className="av-detail">
        <path className="av-accent studio-av-spark" d="M104 66l5 -7" />
        <path className="av-accent studio-av-spark av-line-2" d="M110 72l7 -3" />
      </g>
    </>
  ),

  /** A small jump, arms up, and a tick that stays. */
  done: () => (
    <>
      <Part m="jump">
        <Legs />
        <Scarf />
        <Trunk />
        <Ink d="M58 52L38 46L33 30M58 52L78 46L83 30" />
        <Head look={0.6} />
      </Part>
      <Part m="pop" at={[102, 22]}>
        <circle className="av-fill-accent" cx={102} cy={22} r={11} />
        <path className="av-tick-on-accent" d="M96.5 22.5l4 4l7 -8" />
      </Part>
    </>
  ),

  /** Sitting on the ground, hand on the head, a question hanging over it. */
  stuck: () => (
    <>
      <Ink d="M44 104L44 72" />
      <Ink d="M44 104Q64 96 84 104l3 -7" />
      <Ink d="M44 80L28 104" />
      <Ink d="M44 80Q60 80 62 62" />
      <g className="av-detail"><Accent d="M44 72q-7 .5 -13 5" /></g>
      <Head x={44} y={60} look={1.4} eyes="blink" tilt={-8} />
      <Part m="float">
        <Accent d="M78 30a7 7 0 1 1 10 6q-3 2 -3 6" />
        <circle className="av-fill-accent" cx={85} cy={49} r={2.2} />
      </Part>
    </>
  ),
};

const OF = (px: number) => (px <= 32 ? 'sm' : px <= 56 ? 'md' : 'lg');

/**
 * `label`: says what it is doing, for a screen reader. Leave it out when the words beside it say so already: the
 * drawing is then decoration.
 */
export function AgentAvatar({ state, size = 110, label, className }: { state: AvatarState; size?: number; label?: string; className?: string }) {
  const Pose = POSES[state];
  return (
    <svg
      viewBox={OF(size) === 'sm' ? '18 12 100 100' : '0 0 120 120'}
      width={size}
      height={size}
      data-size={OF(size)}
      data-state={state}
      className={cn('studio-av shrink-0', className)}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {/* every state has its own moving parts: a new pose starts its motion cleanly */}
      <g key={state} className="studio-av-enter"><Pose /></g>
    </svg>
  );
}

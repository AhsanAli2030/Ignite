import type { Metadata } from 'next';
import { Container, LinkButton, Model3D, Scene3D, SceneSection, Section } from '@/kit';

export const metadata: Metadata = { title: 'Kit WebGL', robots: { index: false } };

const PRESETS = ['blob', 'glass', 'particles', 'waves', 'terrain', 'orbit', 'ribbons'] as const;

/** The three.js pieces, for WebGL sites only: what kit-fit measures (`--pages /kit/webgl`). The model is Poly Haven's (CC0). */
export default async function KitWebgl({ searchParams }: { searchParams: Promise<{ only?: string }> }) {
  // ?only=blob,model: a few pieces at a time, for a look in a browser without a GPU
  const only = (await searchParams).only?.split(',');
  const show = (name: string) => !only || only.includes(name);
  return (
    <div data-gallery-tone="cinema">
      {PRESETS.filter(show).map((preset, i) => (
        <Section key={preset} tone="cinema" pad="lg" className="min-h-[80svh]" data-gallery-piece={`Scene3D.${preset}`}>
          <Scene3D preset={preset} seed={i + 3} textAt="left" />
          <Container className="relative">
            <h2 className="max-w-2xl font-heading text-display">{preset === 'blob' ? 'Design that moves with you' : `A ${preset} scene, drawn live`}</h2>
            <p className="mt-6 max-w-xl text-lede">In the site&apos;s own colours, lit like a studio shot, and gone to a glow without WebGL.</p>
            {i === 0 && <div className="mt-8"><LinkButton href="/contact" size="lg">Start a project</LinkButton></div>}
          </Container>
        </Section>
      ))}
      {show('model') && <Section tone="canvas" data-gallery-piece="Model3D">
        <Container className="grid items-center gap-10 md:grid-cols-2">
          <div><h2 className="font-heading text-title">The Victorian armchair</h2><p className="mt-4 text-lede text-muted">Turn it with the page: oak frame, horsehair seat, re-upholstered by hand.</p></div>
          <Model3D src="model:sample" />
        </Container>
      </Section>}
      {show('section') && <div data-gallery-piece="SceneSection">
        <SceneSection model="model:sample" textAt="left" align="center">
          <h2 className="max-w-xl font-heading text-title">Made to be looked at from every side</h2>
          <p className="mt-4 max-w-md text-lede">Scroll, and it turns.</p>
        </SceneSection>
      </div>}
    </div>
  );
}

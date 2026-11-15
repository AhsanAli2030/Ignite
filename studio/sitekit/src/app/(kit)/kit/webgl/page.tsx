import type { Metadata } from 'next';
import { Compare3D, Configurator3D, Container, ExplodedView, LinkButton, MaterialStudy, Model3D, ModelTour, ProductHero, ProductLineup, ProductViewer, Scene3D, SceneSection, Section } from '@/kit';

export const metadata: Metadata = { title: 'Kit WebGL', robots: { index: false } };

const PRESETS = ['blob', 'glass', 'particles', 'waves', 'terrain', 'orbit', 'ribbons', 'pedestal', 'liquid', 'crystal'] as const;

/**
 * The three.js pieces, for WebGL sites only: what kit-fit measures (`--pages /kit/webgl`). The models are the kit's
 * samples (src/site/models.ts): Poly Haven's chair and camera (CC0), Khronos's shoe and sofa (CC BY 4.0).
 */
export default async function KitWebgl({ searchParams }: { searchParams: Promise<{ only?: string }> }) {
  // ?only=blob,viewer: a few pieces at a time, for a look in a browser without a GPU
  const only = (await searchParams).only?.split(',');
  const show = (name: string) => !only || only.includes(name);
  return (
    <div data-gallery-tone="cinema">
      {show('hero') && <Section tone="canvas" data-gallery-piece="ProductHero">
        <Container>
          <ProductHero model="model:shoe" look="Street">
            <p className="text-sm uppercase tracking-[0.2em] text-muted">New · Stride One</p>
            <h1 className="mt-4 font-heading text-display">Light on its feet</h1>
            <p className="mt-5 max-w-md text-lede text-muted">A knit runner that weighs less than a phone. Pick it up and turn it round.</p>
            <div className="mt-8 flex flex-wrap gap-3"><LinkButton href="/contact" size="lg" arrow>Find your size</LinkButton></div>
          </ProductHero>
        </Container>
      </Section>}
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
      {show('viewer') && <Section tone="canvas" data-gallery-piece="ProductViewer">
        <Container>
          <h2 className="font-heading text-title">Pick it up</h2>
          <p className="mt-3 max-w-xl text-lede text-muted">Turn it, zoom in, and see each colourway.</p>
          <ProductViewer model="model:shoe" className="mt-10" />
        </Container>
      </Section>}
      {show('grid') && <Section tone="surface" data-gallery-piece="ProductLineup.grid">
        <Container>
          <h2 className="font-heading text-title">The collection</h2>
          <ProductLineup className="mt-10" items={[
            { model: 'model:shoe', look: 'Street', title: 'Stride One', price: '£120', text: 'Knit, light, everyday.', href: '/contact', cta: 'Choose a size' },
            { model: 'model:sofa', look: 'Champagne', title: 'Arc sofa', price: '£2,400', text: 'Velvet on a curve.' },
            { model: 'model:camera', title: 'Rangefinder', price: '£890', text: 'Restored, with a 50 mm lens.' },
          ]} />
        </Container>
      </Section>}
      {show('carousel') && <Section tone="canvas" data-gallery-piece="ProductLineup.carousel">
        <Container>
          <h2 className="font-heading text-title">Five velvets</h2>
          <ProductLineup layout="carousel" className="mt-10" items={['Navy', 'Champagne', 'Gray', 'Black', 'Pale Pink'].map((look) => ({ model: 'model:sofa', look, title: `Arc sofa, ${look.toLowerCase()}`, price: '£2,400' }))} />
        </Container>
      </Section>}
      {show('shelf') && <Section tone="canvas" pad="none" data-gallery-piece="ProductLineup.shelf">
        <Container>
          <ProductLineup layout="shelf" items={['Ocean', 'Midnight', 'Beach', 'Street'].map((look) => ({ model: 'model:shoe', look, title: `Stride One, ${look.toLowerCase()}`, price: '£120' }))} />
        </Container>
      </Section>}
      {show('configure') && <Section tone="canvas" data-gallery-piece="Configurator3D">
        <Container>
          <h2 className="font-heading text-title">Make it yours</h2>
          <Configurator3D className="mt-10" model="model:camera" price="From £890" cta={{ label: 'Order this one', href: '/contact' }} parts={[
            { material: 'Camera_01_body', label: 'Body', finishes: ['leather', 'suede', 'brushed-metal'] },
            { material: 'Camera_01_strap', label: 'Strap', finishes: ['leather', 'canvas', 'knit'] },
          ]} />
        </Container>
      </Section>}
      {show('tour') && <div data-gallery-piece="ModelTour">
        <ModelTour model="model:camera">
          <h2 className="font-heading text-title">A look round</h2>
          <p className="mt-4 max-w-md text-lede text-muted">Scroll, and it turns to each part in turn.</p>
        </ModelTour>
      </div>}
      {show('explode') && <div data-gallery-piece="ExplodedView">
        <ExplodedView model="model:camera">
          <h2 className="font-heading text-title">Five parts, made to be mended</h2>
          <p className="mt-4 max-w-md text-lede text-muted">Every piece comes apart with one screwdriver.</p>
        </ExplodedView>
      </div>}
      {show('compare') && <Section tone="canvas" data-gallery-piece="Compare3D">
        <Container>
          <h2 className="font-heading text-title">Road or beach?</h2>
          <Compare3D className="mt-10" items={[
            { model: 'model:shoe', look: 'Street', title: 'Stride Road', price: '£120', specs: [{ label: 'Weight', value: '210 g' }, { label: 'Drop', value: '8 mm' }, { label: 'Upper', value: 'Engineered knit' }] },
            { model: 'model:shoe', look: 'Beach', title: 'Stride Sand', price: '£125', specs: [{ label: 'Weight', value: '225 g' }, { label: 'Drop', value: '6 mm' }, { label: 'Upper', value: 'Open mesh' }] },
          ]} />
        </Container>
      </Section>}
      {show('materials') && <Section tone="surface" data-gallery-piece="MaterialStudy">
        <Container>
          <h2 className="font-heading text-title">Feel the materials</h2>
          <MaterialStudy className="mt-10" items={[
            { finish: 'leather', color: '#8a5a35', title: 'Full-grain leather', text: 'Darkens as you wear it.' },
            { finish: 'suede', color: '#b8946a', title: 'Suede' },
            { finish: 'knit', color: '#3c5a7a', title: 'Engineered knit' },
            { finish: 'brushed-metal', color: '#c9ccd1', title: 'Brushed steel' },
          ]} />
        </Container>
      </Section>}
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

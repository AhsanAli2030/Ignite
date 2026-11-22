import type { Metadata } from 'next';
import { Chart, Container, Section, type ChartType } from '@/kit';

export const metadata: Metadata = { title: 'Kit charts', robots: { index: false } };

const TYPES: ChartType[] = ['area', 'line', 'bars', 'stackedBars', 'donut', 'progressRing', 'gauge', 'radar', 'funnel', 'treemap', 'sankey', 'calendarHeatmap', 'waterfall', 'slope', 'milestoneTrack', 'starRatings'];
const TONES = ['canvas', 'surface', 'ink', 'accent'] as const;

/** Every chart on every tone, with its sample data: what kit-fit measures. */
export default function KitCharts() {
  return TONES.map((tone) => (
    <Section key={tone} tone={tone} pad="sm" data-gallery-tone={tone}>
      <Container width="wide">
        <h2 className="text-title font-semibold" data-fit-skip="">{tone}</h2>
        <div className="mt-8 grid gap-10 md:grid-cols-2">
          {/* a sankey's labels lie on its ribbons, and on the accent tone no colour reads on both: the catalog refuses that pairing */}
          {TYPES.filter((type) => !(type === 'sankey' && tone === 'accent')).map((type) => (
            <div key={type} data-gallery-piece={type}>
              <p className="mb-3 text-sm text-muted" data-fit-skip="">{type}</p>
              <Chart type={type} id={tone} />
            </div>
          ))}
        </div>
      </Container>
    </Section>
  ));
}

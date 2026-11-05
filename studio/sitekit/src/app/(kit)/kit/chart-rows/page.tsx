import type { Metadata } from 'next';
import { Chart, Container, Section, type ChartType } from '@/kit';

export const metadata: Metadata = { title: 'Kit charts from tables', robots: { index: false } };

const TONES = ['canvas', 'surface', 'ink', 'accent'] as const;

const days = Array.from({ length: 91 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 3, 6 + i));
  return { label: d.toISOString().slice(0, 10), value: String((i * 7) % 11) };
});

/** Every chart from the table of words a Plan holds, with the lengths and figures real sites have. What kit-fit measures. */
const TABLES: [ChartType, Record<string, string>[], string][] = [
  ['bars', [{ label: 'Jan', value: '£1,200' }, { label: 'Feb', value: '£1,850' }, { label: 'Mar', value: '£2,430' }, { label: 'Apr', value: '£3,120' }, { label: 'May', value: '£2,960' }, { label: 'Jun', value: '£4,080' }], 'Takings by month'],
  ['stackedBars', [{ label: '2022', Members: '320', Visitors: '180', Schools: '40' }, { label: '2023', Members: '410', Visitors: '220', Schools: '65' }, { label: '2024', Members: '520', Visitors: '305', Schools: '90' }, { label: '2025', Members: '640', Visitors: '380', Schools: '120' }], 'Who came'],
  ['line', [{ label: 'Monday', value: '62' }, { label: 'Tuesday', value: '88' }, { label: 'Wednesday', value: '142' }, { label: 'Thursday', value: '196' }, { label: 'Friday', value: '241' }, { label: 'Saturday', value: '258' }, { label: 'Sunday', value: '246' }], 'Visitors by day'],
  ['area', [{ label: 'Jan', value: '62 MWh' }, { label: 'Feb', value: '88 MWh' }, { label: 'Mar', value: '142 MWh' }, { label: 'Apr', value: '196 MWh' }, { label: 'May', value: '241 MWh' }, { label: 'Jun', value: '258 MWh' }, { label: 'Jul', value: '246 MWh' }, { label: 'Aug', value: '212 MWh' }, { label: 'Sep', value: '164 MWh' }, { label: 'Oct', value: '112 MWh' }, { label: 'Nov', value: '70 MWh' }, { label: 'Dec', value: '49 MWh' }], 'Power generated'],
  ['donut', [{ label: 'Running costs and maintenance', value: '£186,000' }, { label: 'Loan repayment', value: '£94,000' }, { label: 'Interest to members', value: '£58,000' }, { label: 'Community fund', value: '£48,000' }, { label: 'Reserves', value: '£26,000' }], 'Where the income went'],
  ['progressRing', [{ label: 'Raised', value: '72%' }, { label: 'Target', value: '£50,000' }, { label: 'So far', value: '£36,000' }, { label: 'Days left', value: '19' }], 'The appeal'],
  ['gauge', [{ label: 'Rooms booked', value: '64', of: '80' }], 'This weekend'],
  ['radar', [{ label: 'Flavour', 'House blend': '82', 'Single origin': '91' }, { label: 'Body', 'House blend': '76', 'Single origin': '64' }, { label: 'Sweetness', 'House blend': '70', 'Single origin': '85' }, { label: 'Acidity', 'House blend': '48', 'Single origin': '78' }, { label: 'Aftertaste', 'House blend': '66', 'Single origin': '72' }], 'How they taste'],
  ['calendarHeatmap', days, 'Days we were open'],
  ['treemap', [{ label: 'Cut flowers', value: '84', group: 'Flowers' }, { label: 'Bouquets', value: '62', group: 'Flowers' }, { label: 'Dried stems', value: '28', group: 'Flowers' }, { label: 'Foliage', value: '41', group: 'Greens' }, { label: 'Herbs', value: '22', group: 'Greens' }, { label: 'Vases and wraps', value: '36', group: 'Sundries' }, { label: 'Cards', value: '12', group: 'Sundries' }], 'What sells'],
  ['sankey', [{ from: 'Word of mouth', to: 'Booked a table', value: '420' }, { from: 'Word of mouth', to: 'Came for a drink', value: '180' }, { from: 'Search', to: 'Booked a table', value: '260' }, { from: 'Search', to: 'Looked and left', value: '310' }, { from: 'Walked past', to: 'Came for a drink', value: '340' }, { from: 'Walked past', to: 'Looked and left', value: '120' }], 'How people found us'],
  ['funnel', [{ label: 'Enquiries', value: '1,240' }, { label: 'Visited the farm', value: '620' }, { label: 'Booked a place', value: '310' }, { label: 'Came back', value: '140' }], 'From first enquiry'],
  ['waterfall', [{ label: 'Opening', value: '£42K' }, { label: 'Tickets', value: '+£18K' }, { label: 'Cafe', value: '+£7K' }, { label: 'Wages', value: '-£21K' }, { label: 'Repairs', value: '-£5K' }, { label: 'Closing', value: '£41K' }], 'The year’s money'],
  ['slope', [{ label: 'Word of mouth', '2024': '41%', '2025': '52%' }, { label: 'Search', '2024': '32%', '2025': '26%' }, { label: 'Newsletter', '2024': '17%', '2025': '14%' }, { label: 'Walking past', '2024': '10%', '2025': '8%' }], 'How people hear of us'],
  ['milestoneTrack', [{ label: 'Enquired', value: '100%', when: 'Day 0' }, { label: 'Visited', value: '62%', when: 'Day 7' }, { label: 'Enrolled', value: '41%', when: 'Day 14' }, { label: 'Finished the course', value: '33%', when: 'Week 12' }], 'From enquiry to finishing'],
  ['starRatings', [{ label: '5', value: '412' }, { label: '4', value: '96' }, { label: '3', value: '24' }, { label: '2', value: '8' }, { label: '1', value: '3' }], 'What guests gave us'],
];

export default function KitChartRows() {
  return TONES.map((tone) => (
    <Section key={tone} tone={tone} pad="sm" data-gallery-tone={tone}>
      <Container width="wide">
        <h2 className="text-title font-semibold" data-fit-skip="">{tone}</h2>
        <div className="mt-8 grid gap-10 md:grid-cols-2">
          {TABLES.filter(([type]) => !(type === 'sankey' && tone === 'accent')).map(([type, rows, title]) => (
            <div key={type} data-gallery-piece={`rows.${type}`}>
              <p className="mb-3 text-sm text-muted" data-fit-skip="">{type}</p>
              <Chart type={type} rows={rows} id={`rows${tone}`} title={title} />
            </div>
          ))}
        </div>
      </Container>
    </Section>
  ));
}

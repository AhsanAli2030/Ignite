/**
 * Mock data for the /new-dashboard design preview.
 * Realistic SaaS analytics figures — no lorem, no "test1".
 */

export const revenueByMonth = [
  { month: 'Aug', revenue: 28400 },
  { month: 'Sep', revenue: 30100 },
  { month: 'Oct', revenue: 29350 },
  { month: 'Nov', revenue: 33800 },
  { month: 'Dec', revenue: 36200 },
  { month: 'Jan', revenue: 35400 },
  { month: 'Feb', revenue: 38900 },
  { month: 'Mar', revenue: 41200 },
  { month: 'Apr', revenue: 40100 },
  { month: 'May', revenue: 43650 },
  { month: 'Jun', revenue: 46020 },
  { month: 'Jul', revenue: 48210 },
];

export interface Kpi {
  label: string;
  value: string;
  delta: string;
  deltaNote: string;
  direction: 'up' | 'down';
  /** whether "up" is good for this metric */
  positive: boolean;
}

export const kpis: Kpi[] = [
  { label: 'MRR', value: '$48,210', delta: '+4.2%', deltaNote: 'vs June', direction: 'up', positive: true },
  { label: 'Active users', value: '12,847', delta: '+8.1%', deltaNote: 'vs June', direction: 'up', positive: true },
  { label: 'Conversion', value: '3.24%', delta: '-0.4%', deltaNote: 'vs June', direction: 'down', positive: false },
  { label: 'API p95', value: '182ms', delta: '-12ms', deltaNote: 'faster', direction: 'down', positive: true },
];

export const sessionsByDay = [
  { day: 'Mon', sessions: 2140 },
  { day: 'Tue', sessions: 2480 },
  { day: 'Wed', sessions: 2310 },
  { day: 'Thu', sessions: 2890 },
  { day: 'Fri', sessions: 2620 },
  { day: 'Sat', sessions: 1480 },
  { day: 'Sun', sessions: 1290 },
];

export interface ActivityItem {
  id: string;
  actor: string;
  action: string;
  detail: string;
  time: string;
  kind: 'deploy' | 'billing' | 'signup' | 'merge' | 'alert';
}

export const activity: ActivityItem[] = [
  { id: 'a1', actor: 'Priya Nair', action: 'merged', detail: '#482 design-system tokens', time: '12m', kind: 'merge' },
  { id: 'a2', actor: 'Deploy bot', action: 'shipped', detail: 'v2.4.1 to production', time: '38m', kind: 'deploy' },
  { id: 'a3', actor: 'Meridian Labs', action: 'upgraded to', detail: 'Enterprise · 40 seats', time: '1h', kind: 'signup' },
  { id: 'a4', actor: 'Stripe', action: 'paid invoice', detail: 'INV-2041 · $2,400.00', time: '3h', kind: 'billing' },
  { id: 'a5', actor: 'Monitoring', action: 'resolved', detail: 'p95 latency back under 200ms', time: '5h', kind: 'alert' },
];

export interface PlanRow {
  plan: string;
  price: string;
  customers: number;
  share: number; // % of MRR
  trend: string;
  up: boolean;
}

export const plans: PlanRow[] = [
  { plan: 'Team', price: '$49/mo', customers: 412, share: 42, trend: '+3.1%', up: true },
  { plan: 'Pro', price: '$19/mo', customers: 1180, share: 31, trend: '+1.8%', up: true },
  { plan: 'Enterprise', price: 'custom', customers: 26, share: 21, trend: '+6.4%', up: true },
  { plan: 'Starter', price: 'free', customers: 8420, share: 6, trend: '-0.9%', up: false },
];

export const statusBar = {
  systems: 'All systems normal',
  branch: 'main',
  build: '#482',
  version: 'v2.4.1',
  apiLatency: '38ms',
  region: 'fra1',
};

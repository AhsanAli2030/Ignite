const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function slotOk(startsAt: string | Date, workingDays: string): boolean {
  const d = new Date(startsAt);
  if (isNaN(d.getTime())) return false;
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (d.getUTCSeconds() !== 0 || mins % 20 !== 0) return false;
  const m = /([a-z]{3})[a-z]*\s*(?:-\s*([a-z]{3})[a-z]*)?\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/i.exec(workingDays || '');
  if (!m) return false;
  const first = DAYS.indexOf(m[1].toLowerCase());
  const last = m[2] ? DAYS.indexOf(m[2].toLowerCase()) : first;
  if (first < 0 || last < 0) return false;
  const day = d.getUTCDay();
  const inDays = first <= last ? day >= first && day <= last : day >= first || day <= last;
  if (!inDays) return false;
  const open = Number(m[3]) * 60 + Number(m[4]);
  const close = Number(m[5]) * 60 + Number(m[6]);
  return mins >= open && mins + 20 <= close;
}

export function addMonths(date: string | Date, months: number): Date {
  const d = new Date(date);
  const y = d.getUTCFullYear();
  const mo = d.getUTCMonth() + Number(months);
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, mo, Math.min(d.getUTCDate(), last)));
}

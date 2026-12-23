// A time in UTC, which Argo uses, and in Indian time, which is 5:30 ahead:
// "2026-12-13 03:22 UTC (08:52 IST)". If it's already the next day in India,
// that day is named: "(01:52 IST, 14 Dec)".
const INDIA = 19_800_000;

export function bothTimes(iso) {
  const at = new Date(iso);
  const there = new Date(at.getTime() + INDIA);
  const next = there.getUTCDate() !== at.getUTCDate();
  return `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC (${there.toISOString().slice(11, 16)} IST${next ? `, ${dayText(there.toISOString(), false)}` : ''})`;
}

// The date, in UTC, the way the whole site writes it: "7 Dec 2026", or
// "7 Dec" where the year is clear.
export const dayText = (iso, year = true) => new Date(`${String(iso).slice(0, 10)}T00:00:00Z`)
  .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' });

// For programs: "2026-12-13T08:52:00+05:30".
export const indianTime = (iso) => `${new Date(Date.parse(iso) + INDIA).toISOString().slice(0, 19)}+05:30`;

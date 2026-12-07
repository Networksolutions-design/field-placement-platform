const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

// Today's date in the user's local time zone as 'YYYY-MM-DD'. ISO dates
// compare correctly as plain strings, which is how expiry filtering works.
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Parsed as a LOCAL date. new Date('2026-12-07') would parse as UTC and can
// land on the previous day in some time zones.
function parseISODate(value: string): Date | null {
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

// Whole days from today until the date. 0 = today, negative = in the past.
export function daysUntil(isoDate: string): number | null {
  const target = parseISODate(isoDate);
  if (!target) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - todayStart.getTime()) / 86_400_000);
}

export function formatISODate(isoDate: string): string {
  const d = parseISODate(isoDate);
  if (!d) return isoDate;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
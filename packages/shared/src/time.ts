/** Dates people see belong to the business's time zone, not to the browser's or the server's. */
const formats = new Map<string, Intl.DateTimeFormat>();
function wallClock(at: number, timezone: string) {
  let format = formats.get(timezone);
  if (!format) formats.set(timezone, format = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const p = Object.fromEntries(format.formatToParts(at).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, seconds: p.second! };
}
/** SQLite writes "2026-12-31 14:00:00" for UTC; browsers would read that as local time. */
export const parseTime = (value: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(' ', 'T')}Z`).getTime();
export const localDate = (at: number, timezone: string) => wallClock(at, timezone).date;
export const localTime = (at: number, timezone: string) => wallClock(at, timezone).time;
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** Monday of the week a date is in. */
export const weekStart = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
/** The instant at which a clock in the time zone shows this date and time. A time skipped by daylight saving moves forward. */
export function toInstant(date: string, time: string, timezone: string) {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  const offset = (at: number) => { const w = wallClock(at, timezone); return Date.parse(`${w.date}T${w.time}:${w.seconds}Z`) - at; };
  const first = wanted - offset(wanted);
  const second = wanted - offset(first);
  // Both guesses miss only inside the skipped hour, where the later one is the moved-forward time.
  return new Date(offset(second) === wanted - second ? second : Math.max(first, second)).toISOString();
}

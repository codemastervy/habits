import { addDays, key, parse, type Goal, type Habit } from './habits';
import { usePersisted } from './persist';

export const isDay = (x: unknown): x is string => typeof x === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(x) && key(parse(x)) === x;
export const isTime = (x: unknown): x is string => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);

function goalOf(x: unknown): Goal | null {
  const g = x as Partial<{ kind: string; days: number[]; times: number }> | null;
  if (g?.kind === 'weekly') return { kind: 'weekly', times: Number.isInteger(g.times) && g.times! >= 1 && g.times! <= 7 ? g.times! : 3 };
  const days = g?.kind === 'days' && Array.isArray(g.days) ? [...new Set(g.days)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  return days.length ? { kind: 'days', days } : null;
}
const targetOf = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 1 ? Math.round(x) : 1);
const dayMap = <T,>(x: unknown, ok: (v: unknown) => v is T): Record<string, T> => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter((e): e is [string, T] => isDay(e[0]) && ok(e[1])));

/** Checks a backup (or what's stored) piece by piece. Throws a readable error if it can't be used. */
export function validate(x: unknown): Habit[] {
  if (!Array.isArray(x)) throw new Error("That file isn't a Habits backup.");
  return (x as Partial<Habit>[]).map((h) => {
    const goal = goalOf(h?.goal);
    if (typeof h?.id !== 'string' || typeof h.name !== 'string' || !goal) throw new Error('A habit in that file is damaged.');
    const log = dayMap(h.log, (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const past = (Array.isArray(h.past) ? h.past : []).flatMap((p) => {
      const g = goalOf(p?.goal);
      return g && isDay(p.until) ? [{ until: p.until, goal: g, target: targetOf(p.target) }] : [];
    });
    const skips = Array.isArray(h.skips) ? h.skips.filter(isDay) : [];
    return {
      id: h.id,
      name: h.name,
      goal,
      target: targetOf(h.target),
      unit: typeof h.unit === 'string' ? h.unit : '',
      log,
      notes: dayMap(h.notes, (v): v is string => typeof v === 'string'),
      created: isDay(h.created) ? h.created : (Object.keys(log).sort()[0] ?? key(new Date())),
      archived: h.archived === true,
      colour: Number.isInteger(h.colour) && h.colour! >= 0 ? h.colour! : 0,
      ...(past.length ? { past: past.sort((a, b) => a.until.localeCompare(b.until)) } : {}),
      ...(skips.length ? { skips } : {}),
      ...(isTime(h.remind) ? { remind: h.remind } : {}),
    };
  });
}

const empty = (): Habit[] => [];
export const useHabits = () => usePersisted('habits.v1', validate, empty);

/** A spreadsheet with a row per day and a column per habit. Names a spreadsheet would run as a formula are made plain. */
export function toCsv(habits: Habit[]): string {
  const cell = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  const days = [...new Set(habits.flatMap((h) => Object.keys(h.log)))].sort();
  return [['Date', ...habits.map((h) => cell(h.name))].join(','), ...days.map((d) => [d, ...habits.map((h) => h.log[d] ?? '')].join(','))].join('\r\n') + '\r\n';
}

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
/** Lines over 75 bytes are folded, as the spec asks, without cutting a character in half. */
function fold(line: string) {
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 75) {
      out.push(cur);
      cur = ' ';
    }
    cur += ch;
  }
  return [...out, cur].join('\r\n');
}
/** Repeating calendar alerts for habits with a reminder time: on their days, or every day for "times a week". */
export function toIcs(habits: Habit[], today: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Habits//EN', 'X-WR-CALNAME:Habits'];
  for (const h of habits) {
    if (!h.remind || h.archived) continue;
    const days = h.goal.kind === 'days' ? h.goal.days : [0, 1, 2, 3, 4, 5, 6];
    // the first event has to fall on one of the days
    let start = today;
    for (let i = 0; i < 7 && !days.includes(parse(start).getDay()); i++) start = addDays(start, 1);
    lines.push('BEGIN:VEVENT', `UID:${h.id}@habits`, `DTSTAMP:${stamp}`, `DTSTART:${start.replace(/-/g, '')}T${h.remind.replace(':', '')}00`, 'DURATION:PT15M', `SUMMARY:${esc(h.name)}`, `RRULE:FREQ=WEEKLY;BYDAY=${days.map((d) => BYDAY[d]).join(',')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(h.name)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

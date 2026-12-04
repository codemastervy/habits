/**
 * Habits with flexible goals. A habit is either "on these weekdays" or "N times a week"; a streak counts
 * the days (or weeks) in a row the goal was met, and the current day or week never breaks a streak
 * until it's over.
 */

export type Goal = { kind: 'days'; days: number[] } | { kind: 'weekly'; times: number };

export interface Habit {
  id: string;
  name: string;
  goal: Goal;
  /** Number to reach in a day to count as done (1 for yes/no habits, e.g. 8 for glasses of water). */
  target: number;
  unit: string;
  /** Date key -> amount done that day. */
  log: Record<string, number>;
  notes: Record<string, string>;
  created: string;
  archived: boolean;
  colour: number;
}

export const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parse = (k: string) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
export const addDays = (k: string, n: number) => {
  const d = parse(k);
  d.setDate(d.getDate() + n);
  return key(d);
};
/** Monday of the week containing k. */
export const weekStart = (k: string) => addDays(k, -((parse(k).getDay() + 6) % 7));

export const done = (h: Habit, k: string) => (h.log[k] ?? 0) >= h.target;
/** Whether the habit is meant to happen on that day (weekly habits: any day). */
export const scheduled = (h: Habit, k: string) => h.goal.kind === 'weekly' || h.goal.days.includes(parse(k).getDay());

export const doneInWeek = (h: Habit, k: string) => {
  const s = weekStart(k);
  let n = 0;
  for (let i = 0; i < 7; i++) if (done(h, addDays(s, i))) n++;
  return n;
};

/** Current streak: scheduled days in a row done (daily), or weeks in a row the target was met (weekly). */
export function streak(h: Habit, today: string): { n: number; unit: 'day' | 'week' } {
  if (h.goal.kind === 'weekly') {
    const times = h.goal.times;
    let w = weekStart(today);
    let n = doneInWeek(h, w) >= times ? 1 : 0; // this week only counts once met; it can't break the streak yet
    w = addDays(w, -7);
    while (w >= weekStart(h.created) && doneInWeek(h, w) >= times) {
      n++;
      w = addDays(w, -7);
    }
    return { n, unit: 'week' };
  }
  let n = 0;
  let d = today;
  if (!done(h, d)) d = addDays(d, -1); // today isn't over yet
  for (; d >= h.created; d = addDays(d, -1)) {
    if (!scheduled(h, d)) continue;
    if (!done(h, d)) break;
    n++;
  }
  return { n, unit: 'day' };
}

/** Longest streak ever, same rules. */
export function best(h: Habit, today: string): number {
  let bestN = 0;
  let run = 0;
  if (h.goal.kind === 'weekly') {
    for (let w = weekStart(h.created); w <= weekStart(today); w = addDays(w, 7)) {
      if (doneInWeek(h, w) >= h.goal.times) bestN = Math.max(bestN, ++run);
      else if (w < weekStart(today)) run = 0;
    }
    return bestN;
  }
  for (let d = h.created; d <= today; d = addDays(d, 1)) {
    if (!scheduled(h, d)) continue;
    if (done(h, d)) bestN = Math.max(bestN, ++run);
    else if (d < today) run = 0;
  }
  return bestN;
}

/** Share of chances taken in the last `days` days: scheduled days for daily habits, weeks for weekly ones. */
export function rate(h: Habit, today: string, days = 30): number {
  const from = [addDays(today, -(days - 1)), h.created].sort()[1]!;
  let hit = 0;
  let chances = 0;
  if (h.goal.kind === 'weekly') {
    // share of weeks that met the goal; the current week counts only once it has
    for (let w = weekStart(from); w <= weekStart(today); w = addDays(w, 7)) {
      const met = doneInWeek(h, w) >= h.goal.times;
      if (w === weekStart(today) && !met) continue;
      chances++;
      if (met) hit++;
    }
    return chances ? hit / chances : 0;
  }
  for (let d = from; d <= today; d = addDays(d, 1)) {
    if (!scheduled(h, d)) continue;
    if (d === today && !done(h, d)) continue; // still time today
    chances++;
    if (done(h, d)) hit++;
  }
  return chances ? hit / chances : 0;
}

/** Whether the habit still needs doing today (for the Today list). */
export function due(h: Habit, today: string): boolean {
  if (h.archived || done(h, today)) return false;
  if (h.goal.kind === 'weekly') return doneInWeek(h, today) < h.goal.times;
  return scheduled(h, today);
}

/** Add to (or set) today's amount. Yes/no habits toggle. */
export function bump(h: Habit, k: string, by = 1): Habit {
  const cur = h.log[k] ?? 0;
  const next = h.target === 1 ? (cur >= 1 ? 0 : 1) : Math.max(0, cur + by);
  const log = { ...h.log };
  if (next) log[k] = next;
  else delete log[k];
  return { ...h, log };
}

/** Weeks of days for a heatmap ending this week: columns are weeks, rows Mon..Sun. */
export function heatmap(today: string, weeks: number): string[][] {
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
}

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function goalText(h: Habit): string {
  const amount = h.target > 1 ? `${h.target} ${h.unit || 'times'} ` : '';
  if (h.goal.kind === 'weekly') return `${amount}${h.goal.times}× a week`.trim();
  const d = [...h.goal.days].sort();
  if (d.length === 7) return `${amount}every day`.trim();
  if (d.join() === '1,2,3,4,5') return `${amount}on weekdays`.trim();
  if (d.join() === '0,6') return `${amount}at weekends`.trim();
  return `${amount}on ${[1, 2, 3, 4, 5, 6, 0].filter((x) => d.includes(x)).map((x) => DAY_NAMES[x]).join(', ')}`.trim();
}

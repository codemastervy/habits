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
  /** Goals it had before, oldest first, so changing one doesn't rewrite the days already lived. */
  past?: { until: string; goal: Goal; target: number }[];
  /** Days that don't count: sick, travelling, a holiday. */
  skips?: string[];
  /** "HH:MM" for the calendar reminder. */
  remind?: string;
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

/** The goal that applied on a day. */
export const ruleOn = (h: Habit, k: string): { goal: Goal; target: number } => h.past?.find((p) => k <= p.until) ?? h;
export const done = (h: Habit, k: string) => (h.log[k] ?? 0) >= ruleOn(h, k).target;
export const skipped = (h: Habit, k: string) => !!h.skips?.includes(k);
/** Whether the habit is meant to happen on that day (weekly habits: any day). A skipped day only counts if it was done anyway. */
export const scheduled = (h: Habit, k: string) => {
  if (skipped(h, k) && !done(h, k)) return false;
  const { goal } = ruleOn(h, k);
  return goal.kind === 'weekly' || goal.days.includes(parse(k).getDay());
};
/** Where streaks can start from: when it was created, or last switched between "certain days" and "times a week". */
export const countFrom = (h: Habit) => {
  const other = h.past?.filter((p) => p.goal.kind !== h.goal.kind).at(-1);
  return other ? addDays(other.until, 1) : h.created;
};
/** Times needed in the week starting `w`. Skipped days bring it down, to nothing if the whole week was skipped. */
const needed = (h: Habit, w: string) => {
  const { goal } = ruleOn(h, addDays(w, 6));
  const free = Array.from({ length: 7 }, (_, i) => addDays(w, i)).filter((d) => !skipped(h, d)).length;
  return Math.min(goal.kind === 'weekly' ? goal.times : 7, free);
};
type Week = 'met' | 'missed' | 'off';
/** A week with every day skipped is neither met nor missed, nor is the part-week it was started in. */
const weekIs = (h: Habit, w: string): Week => {
  const need = needed(h, w);
  if (need > 0 && doneInWeek(h, w) >= need) return 'met';
  return need === 0 || w < countFrom(h) ? 'off' : 'missed';
};

/** Change a habit's goal from `today` on. Earlier days keep the goal they had. */
export function changeGoal(h: Habit, goal: Goal, target: number, today: string): Habit {
  if (target === h.target && JSON.stringify(goal) === JSON.stringify(h.goal)) return h;
  const until = addDays(today, -1);
  const last = h.past?.at(-1)?.until ?? '';
  // nothing to protect if it was made, or already changed, today
  const past = h.created > until || last >= until ? h.past : [...(h.past ?? []), { until, goal: h.goal, target: h.target }];
  return { ...h, goal, target, ...(past ? { past } : {}) };
}

export const doneInWeek = (h: Habit, k: string) => {
  const s = weekStart(k);
  let n = 0;
  for (let i = 0; i < 7; i++) if (done(h, addDays(s, i))) n++;
  return n;
};

/** Current streak: scheduled days in a row done (daily), or weeks in a row the target was met (weekly). */
export function streak(h: Habit, today: string): { n: number; unit: 'day' | 'week' } {
  const from = countFrom(h);
  let n = 0;
  if (h.goal.kind === 'weekly') {
    let w = weekStart(today);
    if (weekIs(h, w) === 'met') n++; // this week only counts once met; it can't break the streak yet
    for (w = addDays(w, -7); w >= weekStart(from); w = addDays(w, -7)) {
      const is = weekIs(h, w);
      if (is === 'missed') break;
      if (is === 'met') n++;
    }
    return { n, unit: 'week' };
  }
  // today isn't over yet
  for (let d = done(h, today) ? today : addDays(today, -1); d >= from; d = addDays(d, -1)) {
    if (!scheduled(h, d)) continue;
    if (!done(h, d)) break;
    n++;
  }
  return { n, unit: 'day' };
}

/** Longest streak ever, same rules. */
export function best(h: Habit, today: string): number {
  const from = countFrom(h);
  let bestN = 0;
  let run = 0;
  if (h.goal.kind === 'weekly') {
    for (let w = weekStart(from); w <= weekStart(today); w = addDays(w, 7)) {
      const is = weekIs(h, w);
      if (is === 'met') bestN = Math.max(bestN, ++run);
      else if (is === 'missed' && w < weekStart(today)) run = 0;
    }
    return bestN;
  }
  for (let d = from; d <= today; d = addDays(d, 1)) {
    if (!scheduled(h, d)) continue;
    if (done(h, d)) bestN = Math.max(bestN, ++run);
    else if (d < today) run = 0;
  }
  return bestN;
}

/** Share of chances taken in the last `days` days: scheduled days for daily habits, weeks for weekly ones. */
export function rate(h: Habit, today: string, days = 30): number {
  const from = [addDays(today, -(days - 1)), countFrom(h)].sort()[1]!;
  let hit = 0;
  let chances = 0;
  if (h.goal.kind === 'weekly') {
    // share of weeks that met the goal; the current week counts only once it has
    for (let w = weekStart(from); w <= weekStart(today); w = addDays(w, 7)) {
      const is = weekIs(h, w);
      if (is === 'off' || (is === 'missed' && w === weekStart(today))) continue;
      chances++;
      if (is === 'met') hit++;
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

/** How often it gets done on each weekday (0 = Sunday), or null for days it's never been due. Last 12 weeks. */
export function byWeekday(h: Habit, today: string): (number | null)[] {
  const hit = Array<number>(7).fill(0);
  const all = Array<number>(7).fill(0);
  for (let d = [addDays(today, -84), countFrom(h)].sort()[1]!; d < today; d = addDays(d, 1)) {
    if (!scheduled(h, d)) continue;
    const w = parse(d).getDay();
    all[w]!++;
    if (done(h, d)) hit[w]!++;
  }
  return all.map((n, i) => (n ? hit[i]! / n : null));
}

/** Mark a day as not counting, or take that back. */
export const toggleSkip = (h: Habit, k: string): Habit => ({ ...h, skips: skipped(h, k) ? h.skips!.filter((d) => d !== k) : [...(h.skips ?? []), k] });

/** Whether the habit still needs doing today (for the Today list). */
export function due(h: Habit, today: string): boolean {
  if (h.archived || done(h, today) || skipped(h, today)) return false;
  if (h.goal.kind === 'weekly') return doneInWeek(h, today) < h.goal.times;
  return scheduled(h, today);
}

/** Add to (or set) today's amount. Yes/no habits toggle. */
export function bump(h: Habit, k: string, by = 1): Habit {
  const cur = h.log[k] ?? 0;
  const next = ruleOn(h, k).target === 1 ? (cur >= 1 ? 0 : 1) : Math.max(0, cur + by);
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

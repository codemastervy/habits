import { describe, expect, it } from 'vitest';
import { addDays, best, bump, done, doneInWeek, due, goalText, heatmap, rate, streak, weekStart, type Habit } from '../src/lib/habits';

// 2026-12-04 is a Friday
const T = '2026-12-04';
const habit = (p: Partial<Habit> = {}): Habit => ({ id: 'h', name: 'Walk', goal: { kind: 'days', days: [0, 1, 2, 3, 4, 5, 6] }, target: 1, unit: '', log: {}, notes: {}, created: '2026-11-01', archived: false, colour: 0, ...p });
const logged = (...days: string[]) => Object.fromEntries(days.map((d) => [d, 1]));

describe('dates', () => {
  it('weeks start on Monday', () => {
    expect(weekStart(T)).toBe('2026-11-30');
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('daily streaks', () => {
  it("count days in a row, and today doesn't break it until it's over", () => {
    const h = habit({ log: logged('2026-12-01', '2026-12-02', '2026-12-03') });
    expect(streak(h, T)).toEqual({ n: 3, unit: 'day' });
    expect(streak(bump(h, T), T).n).toBe(4);
  });
  it('a missed day breaks it', () => {
    expect(streak(habit({ log: logged('2026-12-01', '2026-12-03') }), T).n).toBe(1);
  });
  it('days off the schedule are skipped, not missed', () => {
    // weekdays only: Fri 27 Nov, (weekend), Mon 30 .. Thu 3
    const h = habit({ goal: { kind: 'days', days: [1, 2, 3, 4, 5] }, log: logged('2026-11-27', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03') });
    expect(streak(h, T).n).toBe(5);
    expect(best(h, T)).toBe(5);
  });
  it('best streak and completion rate', () => {
    const h = habit({ log: logged('2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-12-03') });
    expect(best(h, T)).toBe(4);
    // last 30 days = Nov 5 .. Dec 4; today is not over, so 29 chances, and only Dec 3 is in range
    expect(rate(h, T, 30)).toBeCloseTo(1 / 29);
  });
});

describe('weekly goals', () => {
  const h = habit({ goal: { kind: 'weekly', times: 3 }, log: logged('2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23', '2026-11-24', '2026-11-27', '2026-12-01') });
  it('count weeks in a row that hit the target', () => {
    expect(doneInWeek(h, T)).toBe(1);
    expect(streak(h, T)).toEqual({ n: 2, unit: 'week' }); // this week not met yet, but not broken either
    expect(best(h, T)).toBe(2);
    // weeks of 2 and 9 Nov missed (none), 16 and 23 Nov met; this week not met yet so not counted
    expect(rate({ ...h, created: '2026-11-01' }, T, 30)).toBe(0.5);
  });
  it('stay on the Today list until the week is done', () => {
    expect(due(h, T)).toBe(true);
    const full = bump(bump(h, '2026-12-02'), T);
    expect(due(full, T)).toBe(false);
    expect(streak(full, T).n).toBe(3);
  });
});

describe('amounts', () => {
  it('count up to a target, yes/no toggles', () => {
    let w = habit({ target: 8, unit: 'glasses' });
    w = bump(bump(w, T), T, 6);
    expect(w.log[T]).toBe(7);
    expect(done(w, T)).toBe(false);
    expect(done(bump(w, T), T)).toBe(true);
    expect(bump(bump(habit(), T), T).log[T]).toBeUndefined();
  });
  it('describe the goal', () => {
    expect(goalText(habit())).toBe('every day');
    expect(goalText(habit({ goal: { kind: 'days', days: [1, 2, 3, 4, 5] } }))).toBe('on weekdays');
    expect(goalText(habit({ goal: { kind: 'days', days: [1, 3, 5] } }))).toBe('on Mon, Wed, Fri');
    expect(goalText(habit({ goal: { kind: 'weekly', times: 3 } }))).toBe('3× a week');
    expect(goalText(habit({ target: 8, unit: 'glasses' }))).toBe('8 glasses every day');
  });
  it('lays out a heatmap of whole weeks', () => {
    const m = heatmap(T, 4);
    expect(m).toHaveLength(4);
    expect(m[3]![0]).toBe('2026-11-30');
    expect(m[3]![6]).toBe('2026-12-06');
  });
});

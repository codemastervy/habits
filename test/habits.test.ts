import { describe, expect, it } from 'vitest';
import { addDays, best, bump, byWeekday, changeGoal, done, doneInWeek, due, goalText, heatmap, rate, streak, weekStart, type Habit } from '../src/lib/habits';
import { scheduled as isScheduled, toggleSkip } from '../src/lib/habits';
import { toCsv, toIcs, validate } from '../src/lib/store';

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

describe('changing a goal', () => {
  it("doesn't rewrite the days already done", () => {
    const h = habit({ created: '2026-12-01', log: logged('2026-12-01', '2026-12-02', '2026-12-03') });
    const more = changeGoal(h, h.goal, 8, T);
    expect(streak(more, T).n).toBe(3); // a target of 8 would have wiped these out
    expect(best(more, T)).toBe(3);
    expect(streak({ ...more, log: { ...more.log, [T]: 1 } }, T).n).toBe(3); // 1 of 8 today isn't done yet
    expect(streak({ ...more, log: { ...more.log, [T]: 8 } }, T).n).toBe(4);
  });
  it('keeps the old rest days too', () => {
    const h = habit({ created: '2026-11-28', goal: { kind: 'days', days: [1, 2, 3, 4, 5] }, log: logged('2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03') });
    const daily = changeGoal(h, { kind: 'days', days: [0, 1, 2, 3, 4, 5, 6] }, 1, T);
    expect(isScheduled(daily, '2026-11-29')).toBe(false); // a Sunday, before the change
    expect(isScheduled(daily, '2026-12-06')).toBe(true);
  });
  it('starts the streak afresh when switching between days and times a week', () => {
    const h = habit({ created: '2026-11-01', log: logged('2026-12-03') });
    const weekly = changeGoal(h, { kind: 'weekly', times: 3 }, 1, T);
    expect(streak(weekly, T)).toEqual({ n: 0, unit: 'week' });
    expect(rate(weekly, T)).toBe(0);
  });
  it('remembers one old goal per day, and nothing for one made today', () => {
    const fresh = habit({ created: T });
    expect(changeGoal(fresh, fresh.goal, 5, T).past).toBeUndefined();
    const h = habit({ created: '2026-11-01' });
    expect(changeGoal(changeGoal(h, h.goal, 5, T), h.goal, 6, T).past).toHaveLength(1);
    expect(changeGoal(h, h.goal, h.target, T)).toBe(h);
  });
});

describe('skipping', () => {
  it('protects a streak without adding to it', () => {
    const h = habit({ created: '2026-12-01', log: logged('2026-12-01', '2026-12-03') });
    expect(streak(h, T).n).toBe(1);
    const s = toggleSkip(h, '2026-12-02');
    expect(streak(s, T).n).toBe(2);
    expect(rate(s, T)).toBe(1);
    expect(due(toggleSkip(h, T), T)).toBe(false);
    expect(streak(toggleSkip(s, '2026-12-02'), T).n).toBe(1);
  });
  it('lowers a weekly goal, and a week away neither counts nor breaks it', () => {
    let h = habit({ created: '2026-11-09', goal: { kind: 'weekly', times: 3 }, log: logged('2026-11-09', '2026-11-10', '2026-11-11', '2026-11-23', '2026-11-24', '2026-11-25') });
    expect(streak(h, T).n).toBe(1);
    for (let i = 16; i <= 22; i++) h = toggleSkip(h, `2026-11-${i}`);
    expect(streak(h, T).n).toBe(2);
  });
  it("doesn't count a part-week at the start as missed", () => {
    const h = habit({ created: '2026-11-28', goal: { kind: 'weekly', times: 3 }, log: logged('2026-11-30', '2026-12-01', '2026-12-02') });
    expect(rate(h, T)).toBe(1);
  });
});

describe('patterns and exports', () => {
  it('shows how each weekday goes', () => {
    const h = habit({ created: '2026-11-30', log: logged('2026-11-30', '2026-12-02') }); // Mon and Wed
    expect(byWeekday(h, T)).toEqual([null, 1, 0, 1, 0, null, null]);
  });
  it('writes a safe spreadsheet', () => {
    expect(toCsv([habit({ name: '=1+1', log: logged('2026-12-01') })])).toBe(`Date,"'=1+1"\r\n2026-12-01,1\r\n`);
  });
  it('writes weekly calendar reminders that start on one of the days', () => {
    const text = toIcs([habit({ name: 'Gym; legs', remind: '18:30', goal: { kind: 'days', days: [1, 3] } }), habit({ name: 'No time set' })], T); // T is a Friday
    expect(text).toContain('DTSTART:20261207T183000');
    expect(text).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE');
    expect(text).toContain('SUMMARY:Gym\\; legs');
    expect(text).not.toContain('No time set');
  });
});

describe('backups', () => {
  it('refuses a goal with no days, which would have hung the page', () => {
    expect(() => validate([{ ...habit(), goal: { kind: 'days', days: [] } }])).toThrow('damaged');
    expect(() => validate({})).toThrow("isn't a Habits backup");
  });
  it('repairs what it can', () => {
    const [h] = validate([{ id: 'a', name: 'x', goal: { kind: 'weekly' }, log: { '2026-12-01': 1, nope: 1, '2026-12-02': 'x' }, created: '' }]);
    expect(h).toMatchObject({ goal: { kind: 'weekly', times: 3 }, target: 1, notes: {}, log: { '2026-12-01': 1 }, created: '2026-12-01' });
    expect(Object.keys(h!.log)).toHaveLength(1);
  });
});

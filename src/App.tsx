import { useEffect, useRef, useState } from 'react';
import { addDays, best, bump, byWeekday, changeGoal, DAY_NAMES, done, doneInWeek, due, goalText, heatmap, key, parse, rate, ruleOn, scheduled, skipped, streak, toggleSkip, weekStart, type Goal, type Habit } from './lib/habits';
import { isDay, isTime, toCsv, toIcs, useHabits, validate } from './lib/store';

// Muted, distinguishable dot colours (light, dark)
const COLOURS = ['#2e6b3f', '#2f5d8a', '#8a4b2f', '#6b3f8c', '#8a7a2f', '#2f7a7a'];
const btn = 'h-11 rounded-lg px-4 font-medium';
const primary = `${btn} bg-accent text-paper font-semibold`;
const ghost = `${btn} border border-line hover:border-accent`;
const field = 'mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3';

/** Today's date key, moving on at midnight while the page is open. */
function useToday() {
  const [t, setT] = useState(() => key(new Date()));
  useEffect(() => {
    const id = setInterval(() => setT(key(new Date())), 30_000);
    const vis = () => setT(key(new Date()));
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);
  return t;
}
function download(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Tab = 'today' | 'habits' | 'year';

export function App() {
  const [habits, setHabits] = useHabits();
  const today = useToday();
  const [tab, setTab] = useState<Tab>('today');
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState<Habit | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setDay(today), [today]);
  const active = habits.filter((h) => !h.archived);
  const update = (id: string, fn: (h: Habit) => Habit) => setHabits((hs) => hs.map((h) => (h.id === id ? fn(h) : h)));
  const save = (h: Habit) => {
    setHabits((hs) => (hs.some((x) => x.id === h.id) ? hs.map((x) => (x.id === h.id ? h : x)) : [...hs, h]));
    setEditing(null);
  };
  const detail = habits.find((h) => h.id === open);
  return (
    <div className="mx-auto max-w-4xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6 sm:pb-16">
      <header className="flex items-center justify-between gap-3 py-4">
        <h1 className="text-3xl font-bold tracking-tight">Habits</h1>
        <nav className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-line bg-card pb-[env(safe-area-inset-bottom)] sm:static sm:gap-1 sm:border-0 sm:bg-transparent sm:pb-0">
          {(['today', 'habits', 'year'] as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined} className={`h-14 flex-1 px-3 text-sm font-medium capitalize sm:h-10 sm:flex-none sm:rounded-lg ${tab === t ? 'text-accent sm:bg-accent-soft' : 'text-muted hover:text-ink'}`}>
              {t === 'year' ? 'Your year' : t}
            </button>
          ))}
        </nav>
      </header>

      {active.length === 0 && tab !== 'habits' ? (
        <Empty onNew={() => setEditing('new')} onExample={() => setHabits(examples(today))} />
      ) : tab === 'today' ? (
        <TodayView habits={active} today={today} day={day} setDay={setDay} update={update} open={setOpen} onNew={() => setEditing('new')} />
      ) : tab === 'habits' ? (
        <HabitList habits={habits} today={today} setHabits={setHabits} edit={setEditing} open={setOpen} />
      ) : (
        <YearView habits={active} today={today} />
      )}

      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New habit' : 'Edit habit'}>
        {editing && <HabitForm h={editing === 'new' ? null : editing} today={today} onSave={save} count={habits.length} onDelete={(id) => (setHabits((hs) => hs.filter((h) => h.id !== id)), setEditing(null))} />}
      </Dialog>
      <Dialog open={!!detail} onClose={() => setOpen(null)} title={detail?.name ?? ''}>
        {detail && <Detail key={detail.id + day} h={detail} today={today} day={tab === 'today' ? day : today} update={(fn) => update(detail.id, fn)} onEdit={() => (setOpen(null), setEditing(detail))} />}
      </Dialog>
    </div>
  );
}

function Empty({ onNew, onExample }: { onNew: () => void; onExample: () => void }) {
  return (
    <section className="max-w-xl rounded-2xl border border-line bg-card p-6">
      <h2 className="text-xl font-semibold">Small things, most days</h2>
      <p className="mt-1 text-muted">Track habits with goals that fit real life: every day, on certain days, or a few times a week. Rest days don't break a streak.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={onNew} className={primary}>
          Add a habit
        </button>
        <button onClick={onExample} className={ghost}>
          Try an example
        </button>
      </div>
    </section>
  );
}

function TodayView({ habits, today, day, setDay, update, open, onNew }: { habits: Habit[]; today: string; day: string; setDay: (d: string) => void; update: (id: string, fn: (h: Habit) => Habit) => void; open: (id: string) => void; onNew: () => void }) {
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i));
  const isToday = day === today;
  const list = isToday ? [...habits].sort((a, b) => Number(!due(a, today)) - Number(!due(b, today))) : habits.filter((h) => h.created <= day);
  const left = habits.filter((h) => due(h, today)).length;
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <button onClick={() => setDay(addDays(day, -7))} className="h-11 rounded-lg border border-line px-3" aria-label="Earlier week">
          ‹ Earlier
        </button>
        {!isToday && (
          <button onClick={() => setDay(today)} className="h-11 rounded-lg px-3 font-medium text-accent">
            Back to today
          </button>
        )}
        <button disabled={weekStart(day) === weekStart(today)} onClick={() => setDay([addDays(day, 7), today].sort()[0]!)} className="h-11 rounded-lg border border-line px-3 disabled:opacity-40" aria-label="Later week">
          Later ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {week.map((d) => {
          const all = habits.filter((h) => h.created <= d && (ruleOn(h, d).goal.kind === 'weekly' ? done(h, d) : scheduled(h, d)));
          const hit = all.filter((h) => done(h, d)).length;
          return (
            <button key={d} disabled={d > today} onClick={() => setDay(d)} aria-pressed={d === day} aria-label={`${parse(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${hit} of ${all.length} done`} className={`flex flex-col items-center rounded-xl py-2 disabled:opacity-40 ${d === day ? 'bg-accent text-paper' : 'hover:bg-card'}`}>
              <span className="text-xs">{DAY_NAMES[parse(d).getDay()]}</span>
              <span className="text-lg font-semibold">{parse(d).getDate()}</span>
              <span className={`mt-1 size-1.5 rounded-full ${all.length && hit === all.length ? (d === day ? 'bg-paper' : 'bg-accent') : 'bg-transparent'}`} />
            </button>
          );
        })}
      </div>
      <p className="text-muted">
        {isToday ? (left ? `${left} to go today.` : 'All done for today.') : `${parse(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}. Tap to fill in a day you missed logging.`}
      </p>
      <ul className="space-y-2">
        {list.map((h) => {
          const n = h.log[day] ?? 0;
          const ok = done(h, day);
          const s = streak(h, today);
          const target = ruleOn(h, day).target;
          const skip = skipped(h, day);
          const off = !skip && !scheduled(h, day);
          const weekDone = h.goal.kind === 'weekly' && !ok && doneInWeek(h, day) >= h.goal.times;
          return (
            <li key={h.id} className={`flex items-center gap-3 rounded-xl border p-3 ${ok ? 'border-accent bg-accent-soft' : 'border-line bg-card'} ${(off || skip || weekDone) && !ok ? 'opacity-60' : ''}`}>
              <button
                onClick={() => update(h.id, (x) => bump(x, day))}
                className={`grid size-12 shrink-0 place-items-center rounded-full border-2 text-lg font-semibold ${ok ? 'border-transparent text-paper' : 'border-line'}`}
                style={ok ? { background: COLOURS[h.colour % COLOURS.length] } : { borderColor: COLOURS[h.colour % COLOURS.length] }}
                aria-label={ok ? `Undo ${h.name}` : `Done: ${h.name}`}
              >
                {target > 1 ? n : ok ? '✓' : ''}
              </button>
              <button onClick={() => open(h.id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate font-medium">{h.name}</span>
                <span className="text-sm text-muted">
                  {skip && !ok ? "Skipped, streak's safe" : off ? 'Rest day' : weekDone ? 'Done for this week' : target > 1 ? `${n} of ${target} ${h.unit}` : goalText(h)}
                  {h.goal.kind === 'weekly' && !weekDone && (doneInWeek(h, day) >= h.goal.times ? ' · done for this week' : ` · ${doneInWeek(h, day)} of ${h.goal.times} this week`)}
                </span>
              </button>
              {target > 1 && n > 0 && (
                <button onClick={() => update(h.id, (x) => bump(x, day, -1))} className="size-11 rounded-full border border-line text-lg" aria-label={`One less ${h.unit}`}>
                  −
                </button>
              )}
              {s.n > 0 && (
                <span className="text-right text-sm">
                  <b className="block text-base">{s.n}</b>
                  <span className="text-muted">
                    {s.unit}
                    {s.n > 1 ? 's' : ''}
                  </span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button onClick={onNew} className={ghost}>
          + Habit
        </button>
        {list.some((h) => !done(h, day) && scheduled(h, day)) && (
          <button onClick={() => list.forEach((h) => !done(h, day) && !skipped(h, day) && update(h.id, (x) => toggleSkip(x, day)))} className={`${btn} text-muted hover:text-ink`}>
            Sick or away: skip the rest
          </button>
        )}
        {list.some((h) => skipped(h, day)) && (
          <button onClick={() => list.forEach((h) => skipped(h, day) && update(h.id, (x) => toggleSkip(x, day)))} className={`${btn} text-muted hover:text-ink`}>
            Undo skip
          </button>
        )}
      </div>
    </div>
  );
}

function Heat({ h, today, weeks }: { h: Habit; today: string; weeks: number }) {
  const c = COLOURS[h.colour % COLOURS.length];
  return (
    // newest week on the right; reversed so that if the card is too narrow, the oldest weeks are the ones cut off
    <div className="flex flex-row-reverse gap-[3px] overflow-x-auto" role="img" aria-label={`${h.name}: last ${weeks} weeks`}>
      {heatmap(today, weeks).reverse().map((col) => (
        <div key={col[0]} className="flex flex-col gap-[3px]">
          {col.map((d) => {
            const amt = Math.min(1, (h.log[d] ?? 0) / ruleOn(h, d).target);
            const future = d > today || d < h.created;
            return <span key={d} title={`${d}${h.log[d] ? `: ${h.log[d]}` : ''}${h.notes[d] ? ` · ${h.notes[d]}` : ''}`} className={`size-3 rounded-[3px] ${future ? 'bg-transparent' : 'bg-line/60'}`} style={amt ? { background: c, opacity: 0.35 + amt * 0.65 } : undefined} />;
          })}
        </div>
      ))}
    </div>
  );
}

function HabitList({ habits, today, setHabits, edit, open }: { habits: Habit[]; today: string; setHabits: ReturnType<typeof useHabits>[1]; edit: (h: Habit | 'new') => void; open: (id: string) => void }) {
  const [showArchived, setShowArchived] = useState(false);
  const shown = habits.filter((h) => h.archived === showArchived);
  const move = (id: string, dir: -1 | 1) =>
    setHabits((hs) => {
      const i = hs.findIndex((h) => h.id === id);
      const j = i + dir;
      if (j < 0 || j >= hs.length) return hs;
      const out = [...hs];
      [out[i], out[j]] = [out[j]!, out[i]!];
      return out;
    });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => edit('new')} className={primary}>
          + New habit
        </button>
        {habits.some((h) => h.archived) && (
          <button onClick={() => setShowArchived(!showArchived)} className="h-11 px-3 text-sm text-muted">
            {showArchived ? 'Show current' : 'Show archived'}
          </button>
        )}
      </div>
      <ul className="space-y-3">
        {shown.map((h) => {
          const s = streak(h, today);
          return (
            <li key={h.id} className="rounded-xl border border-line bg-card p-4">
              <div className="flex items-start gap-3">
                <button onClick={() => open(h.id)} className="min-w-0 flex-1 text-left">
                  <span className="font-semibold">{h.name}</span>
                  <span className="block text-sm text-muted">
                    {goalText(h)} · {Math.round(rate(h, today) * 100)}% last 30 days · streak {s.n} {s.unit}
                    {s.n === 1 ? '' : 's'} · best {best(h, today)}
                  </span>
                </button>
                <div className="flex shrink-0 gap-1 text-muted">
                  <button onClick={() => move(h.id, -1)} className="size-11 rounded hover:text-ink" aria-label="Move up">
                    ↑
                  </button>
                  <button onClick={() => move(h.id, 1)} className="size-11 rounded hover:text-ink" aria-label="Move down">
                    ↓
                  </button>
                  <button onClick={() => edit(h)} className="h-11 rounded px-2 text-sm hover:text-ink">
                    Edit
                  </button>
                </div>
              </div>
              <div className="mt-3">
                <Heat h={h} today={today} weeks={20} />
              </div>
            </li>
          );
        })}
      </ul>
      <section className="flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm">
        <span className="text-muted">Saved in this browser.</span>
        <button onClick={() => download(`habits-backup-${today}.json`, JSON.stringify(habits))} className="h-11 rounded-lg border border-line px-3">
          Back up
        </button>
        <button onClick={() => download('habits.csv', toCsv(habits), 'text/csv')} className="h-11 rounded-lg border border-line px-3">
          Spreadsheet (CSV)
        </button>
        {habits.some((h) => h.remind && !h.archived) && (
          <button onClick={() => download('habits.ics', toIcs(habits, today), 'text/calendar')} className="h-11 rounded-lg border border-line px-3">
            Reminders to calendar (.ics)
          </button>
        )}
        <label className="flex h-11 cursor-pointer items-center rounded-lg border border-line px-3">
          Restore…
          <input
            type="file"
            accept=".json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const hs = validate(JSON.parse(await f.text()));
                if (confirm(`Replace your habits with the ${hs.length} in this backup?`)) setHabits(hs);
              } catch (err) {
                alert(err instanceof SyntaxError ? "That file isn't a Habits backup." : (err as Error).message);
              }
            }}
          />
        </label>
      </section>
    </div>
  );
}

function YearView({ habits, today }: { habits: Habit[]; today: string }) {
  // Days where every habit scheduled that day was done, over the last year
  const days = heatmap(today, 53);
  const score = (d: string) => {
    const on = habits.filter((h) => h.created <= d && ruleOn(h, d).goal.kind === 'days' && scheduled(h, d));
    const weekly = habits.filter((h) => h.created <= d && ruleOn(h, d).goal.kind === 'weekly' && done(h, d));
    const total = on.length + weekly.length;
    return total ? (on.filter((h) => done(h, d)).length + weekly.length) / total : null;
  };
  const scores = days.flat().filter((d) => d <= today).map(score).filter((x): x is number => x !== null);
  const perfect = scores.filter((s) => s === 1).length;
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">The last year</h2>
        <p className="text-sm text-muted">
          Darker means more of that day's habits done. {perfect} day{perfect === 1 ? '' : 's'} with everything done.
        </p>
        <div className="mt-4 flex flex-row-reverse gap-[3px] overflow-x-auto pb-2">
          {[...days].reverse().map((col) => (
            <div key={col[0]} className="flex flex-col gap-[3px]">
              {col.map((d) => {
                const s = d <= today ? score(d) : null;
                return <span key={d} title={d} className={`size-3 rounded-[3px] ${s ? 'bg-accent' : d <= today ? 'bg-line/60' : ''}`} style={s ? { opacity: 0.25 + s * 0.75 } : undefined} />;
              })}
            </div>
          ))}
        </div>
      </section>
      <section className="grid gap-3 sm:grid-cols-2">
        {habits.map((h) => (
          <div key={h.id} className="rounded-xl border border-line bg-card p-4">
            <div className="flex items-baseline justify-between">
              <h3 className="font-medium">{h.name}</h3>
              <span className="text-sm text-muted">{Math.round(rate(h, today, 365) * 100)}% this year</span>
            </div>
            <div className="mt-2">
              <Heat h={h} today={today} weeks={26} />
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

function Detail({ h, today, day, update, onEdit }: { h: Habit; today: string; day: string; update: (fn: (h: Habit) => Habit) => void; onEdit: () => void }) {
  const [note, setNote] = useState(h.notes[day] ?? '');
  const s = streak(h, today);
  const week = byWeekday(h, today);
  const when = day === today ? 'today' : parse(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
  const notes = Object.entries(h.notes)
    .filter(([, n]) => n)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 10);
  return (
    <div className="space-y-4">
      <p className="text-muted">{goalText(h)}</p>
      <dl className="grid grid-cols-3 gap-3 text-center">
        <div className="rounded-lg bg-paper p-3">
          <dt className="text-xs text-muted">Streak</dt>
          <dd className="text-2xl font-semibold">{s.n}</dd>
        </div>
        <div className="rounded-lg bg-paper p-3">
          <dt className="text-xs text-muted">Best</dt>
          <dd className="text-2xl font-semibold">{best(h, today)}</dd>
        </div>
        <div className="rounded-lg bg-paper p-3">
          <dt className="text-xs text-muted">Last 30 days</dt>
          <dd className="text-2xl font-semibold">{Math.round(rate(h, today) * 100)}%</dd>
        </div>
      </dl>
      <Heat h={h} today={today} weeks={16} />
      {week.some((x) => x !== null) && (
        <div>
          <h3 className="text-sm font-medium">By day of the week</h3>
          <ul className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <li key={d}>
                <span className="flex h-12 items-end rounded bg-paper">
                  <span className="w-full rounded" style={{ height: `${(week[d] ?? 0) * 100}%`, background: COLOURS[h.colour % COLOURS.length] }} />
                </span>
                {DAY_NAMES[d]}
                <span className="block text-muted">{week[d] === null ? '–' : `${Math.round(week[d]! * 100)}%`}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <label className="block text-sm font-medium">
        Note for {when}
        <textarea
          value={note}
          onChange={(e) => {
            // saved as you type: closing with Esc never fires a blur
            const text = e.target.value;
            setNote(text);
            update((x) => {
              const { [day]: _, ...rest } = x.notes;
              return { ...x, notes: text.trim() ? { ...rest, [day]: text.trim() } : rest };
            });
          }}
          maxLength={1000}
          rows={2}
          placeholder="How did it go?"
          className="mt-1 w-full rounded-lg border border-line bg-paper p-3"
        />
      </label>
      {notes.length > 0 && (
        <ul className="space-y-1 text-sm">
          {notes.map(([d, n]) => (
            <li key={d}>
              <span className="text-muted">{parse(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}:</span> {n}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button onClick={onEdit} className={ghost}>
          Edit habit
        </button>
        {!done(h, day) && (
          <button onClick={() => update((x) => toggleSkip(x, day))} className={ghost}>
            {skipped(h, day) ? "Don't skip" : 'Skip'} {when}
          </button>
        )}
      </div>
    </div>
  );
}

function HabitForm({ h, today, onSave, onDelete, count }: { h: Habit | null; today: string; onSave: (h: Habit) => void; onDelete: (id: string) => void; count: number }) {
  const [name, setName] = useState(h?.name ?? '');
  const [kind, setKind] = useState<Goal['kind']>(h?.goal.kind ?? 'days');
  const [days, setDays] = useState<number[]>(h?.goal.kind === 'days' ? h.goal.days : [0, 1, 2, 3, 4, 5, 6]);
  const [times, setTimes] = useState(h?.goal.kind === 'weekly' ? h.goal.times : 3);
  const [target, setTarget] = useState(String(h?.target ?? 1));
  const [unit, setUnit] = useState(h?.unit ?? '');
  const [colour, setColour] = useState(h?.colour ?? count % COLOURS.length);
  const [created, setCreated] = useState(h?.created ?? today);
  const [remind, setRemind] = useState(h?.remind ?? '');
  const [err, setErr] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setErr('Give it a name.');
        if (kind === 'days' && !days.length) return setErr('Pick at least one day.');
        const goal: Goal = kind === 'days' ? { kind, days } : { kind, times };
        if (!isDay(created) || created > today) return setErr('The start date should be today or earlier.');
        const n = Math.max(1, Math.round(Number(target)) || 1);
        const base: Habit = h ? changeGoal(h, goal, n, today) : { id: crypto.randomUUID(), name: '', goal, target: n, unit: '', log: {}, notes: {}, created, archived: false, colour };
        onSave({ ...base, name: name.trim(), unit: unit.trim(), created, colour, remind: isTime(remind) ? remind : undefined });
      }}
      className="space-y-4"
    >
      <label className="block text-sm font-medium">
        Habit
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Read for 20 minutes" className={field} />
      </label>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">How often</legend>
        <div className="mb-3 inline-flex rounded-lg border border-line p-1">
          <button type="button" onClick={() => setKind('days')} className={`h-11 rounded-md px-3 text-sm ${kind === 'days' ? 'bg-accent text-paper' : ''}`}>
            On certain days
          </button>
          <button type="button" onClick={() => setKind('weekly')} className={`h-11 rounded-md px-3 text-sm ${kind === 'weekly' ? 'bg-accent text-paper' : ''}`}>
            Times a week
          </button>
        </div>
        {kind === 'days' ? (
          <div className="flex flex-wrap gap-1">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button key={d} type="button" onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])} className={`h-11 w-12 rounded-lg text-sm ${days.includes(d) ? 'bg-accent-soft font-semibold text-accent' : 'border border-line'}`} aria-pressed={days.includes(d)}>
                {DAY_NAMES[d]}
              </button>
            ))}
          </div>
        ) : (
          <label className="flex items-center gap-3 text-sm">
            <input type="range" min={1} max={7} value={times} onChange={(e) => setTimes(Number(e.target.value))} className="flex-1 accent-[var(--color-accent)]" />
            <span className="w-24 font-medium">{times}× a week</span>
          </label>
        )}
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">
          Amount a day
          <input value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, ''))} inputMode="numeric" className={field} />
        </label>
        <label className="text-sm font-medium">
          Counted in
          <input value={unit} onChange={(e) => setUnit(e.target.value)} disabled={target === '1' || target === ''} placeholder={target === '1' || target === '' ? 'Just done / not done' : 'glasses, pages…'} className={`${field} disabled:opacity-60`} />
        </label>
      </div>
      {h && <p className="text-sm text-muted">A new goal counts from today. Days you've already done keep the goal they had.</p>}
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">
          Started on
          <input type="date" value={created} max={today} onChange={(e) => setCreated(e.target.value)} className={field} />
        </label>
        <label className="text-sm font-medium">
          Remind me at (optional)
          <input type="time" value={remind} onChange={(e) => setRemind(e.target.value)} className={field} />
        </label>
      </div>
      {remind && <p className="text-sm text-muted">Reminders come from your calendar: after saving, use "Reminders to calendar" at the bottom of the Habits page.</p>}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">
        {COLOURS.map((c, i) => (
          <button key={c} type="button" role="radio" aria-checked={colour === i} onClick={() => setColour(i)} className={`size-11 rounded-full ${colour === i ? 'ring-2 ring-ink ring-offset-2 ring-offset-card' : ''}`} style={{ background: c }} aria-label={`Colour ${i + 1}`} />
        ))}
      </div>
      {err && (
        <p role="alert" className="text-sm text-late">
          {err}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={primary}>Save</button>
        {h && (
          <button type="button" onClick={() => onSave({ ...h, archived: !h.archived })} className={ghost}>
            {h.archived ? 'Bring back' : 'Archive'}
          </button>
        )}
        {h && (
          <button type="button" onClick={() => confirm(`Delete ${h.name} and its whole history? Archiving keeps it.`) && onDelete(h.id)} className={`${btn} ml-auto text-late hover:bg-late-soft`}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto max-h-[92dvh] w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-card p-0 text-ink">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 className="truncate text-lg font-semibold">{title}</h2>
        <button onClick={onClose} className="px-2 text-muted hover:text-ink" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="p-5">{open && children}</div>
    </dialog>
  );
}

function examples(today: string): Habit[] {
  const start = addDays(today, -120);
  // deterministic "mostly yes" pattern so the example looks lived-in
  const fill = (p: number, seed: number, amount = 1, onDays?: number[]) => {
    const log: Record<string, number> = {};
    for (let d = start, i = 0; d < today; d = addDays(d, 1), i++) {
      if (onDays && !onDays.includes(parse(d).getDay())) continue;
      if (((i * 9301 + seed * 49297) % 233280) / 233280 < p) log[d] = amount;
    }
    return log;
  };
  const base = { notes: {}, created: start, archived: false, unit: '', target: 1 };
  return [
    { ...base, id: crypto.randomUUID(), name: 'Walk 30 minutes', goal: { kind: 'days', days: [0, 1, 2, 3, 4, 5, 6] }, log: fill(0.82, 1), colour: 0 },
    { ...base, id: crypto.randomUUID(), name: 'Drink water', goal: { kind: 'days', days: [0, 1, 2, 3, 4, 5, 6] }, target: 8, unit: 'glasses', log: { ...fill(0.7, 2, 8), [today]: 3 }, colour: 1 },
    { ...base, id: crypto.randomUUID(), name: 'Gym', goal: { kind: 'weekly', times: 3 }, log: fill(0.45, 3), colour: 2 },
    { ...base, id: crypto.randomUUID(), name: 'Study session', goal: { kind: 'days', days: [1, 2, 3, 4, 5] }, log: fill(0.75, 4, 1, [1, 2, 3, 4, 5]), colour: 3 },
    { ...base, id: crypto.randomUUID(), name: 'No phone after 10pm', goal: { kind: 'days', days: [0, 1, 2, 3, 4, 5, 6] }, log: fill(0.6, 5), colour: 4 },
  ];
}

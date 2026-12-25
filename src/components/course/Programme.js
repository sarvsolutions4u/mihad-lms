'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Modal, Field, Alert, Spinner, Empty, Badge } from '@/components/ui';
import Icon from '@/components/Icon';
import { api, list, fmtDate, todayISO } from '@/lib/client';
import { HEADINGS, programLabel } from '@/lib/programs';

async function send(url, method, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(d.error || 'Something went wrong');
  return d;
}

/* ------------------------------------------------------------------ */
/* New course (admin): batch + subject + course page in one step       */
/* ------------------------------------------------------------------ */

const NEW_TYPES = HEADINGS.filter((h) => h.newType).map((h) => ({ value: h.newType, label: h.label }));

export function NewCourseModal({ open, onClose, type, onCreated }) {
  const blank = { type: type || 'short_term', name: '', teacher: '', totalHours: '', startDate: '', endDate: '', description: '' };
  const [f, setF] = useState(blank);
  const [teachers, setTeachers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setF({ ...blank, type: type || 'short_term' });
    setErr('');
    list('users', { role: 'teacher', sort: 'name', limit: 300 })
      .then((d) => setTeachers(d.items || []))
      .catch(() => setTeachers([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, type]);

  async function save() {
    setBusy(true);
    setErr('');
    try {
      const d = await send('/api/programs/courses', 'POST', f);
      window.dispatchEvent(new Event('programs:changed'));
      onCreated?.(d.course._id);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New course"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={busy || !f.name.trim()}>
            {busy ? 'Creating…' : 'Create and add modules'}
          </button>
        </>
      }
    >
      {err && <Alert onClose={() => setErr('')}>{err}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Goes under" className="sm:col-span-2">
          <div className="grid gap-2 sm:grid-cols-3">
            {NEW_TYPES.map((t) => (
              <label key={t.value} className={`cursor-pointer rounded-lg border px-3 py-2.5 text-sm font-semibold ${f.type === t.value ? 'border-maroon bg-maroon-50 text-maroon' : 'border-slate-200 text-slate-700 hover:border-slate-300'}`}>
                <input type="radio" className="sr-only" checked={f.type === t.value} onChange={() => setF({ ...f, type: t.value })} />
                {t.label}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Course name" className="sm:col-span-2">
          <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={f.type === 'acca' ? 'e.g. ACCA BT — Business and Technology' : 'e.g. Advanced Excel'} autoFocus />
        </Field>
        <Field label="Trainer">
          <select className="input" value={f.teacher} onChange={(e) => setF({ ...f, teacher: e.target.value })}>
            <option value="">Choose later</option>
            {teachers.map((t) => (
              <option key={t._id} value={t._id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Total hours" hint="Planned class hours for the whole course">
          <input className="input" type="number" min="0" value={f.totalHours} onChange={(e) => setF({ ...f, totalHours: e.target.value })} />
        </Field>
        <Field label="Start date" hint="Optional">
          <input className="input" type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} />
        </Field>
        <Field label="End date" hint="Optional — students’ access can end here">
          <input className="input" type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} />
        </Field>
        <Field label="Short description" className="sm:col-span-2">
          <textarea className="input min-h-[80px]" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What the course covers and who it is for" />
        </Field>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        This creates the course batch, assigns the trainer and opens the course editor, where you add the outline and the modules. Enrol students from the course
        page.
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Enrol students into a course (admin)                                */
/* ------------------------------------------------------------------ */

export function EnrolModal({ open, onClose, subject, courseDates, already = [], fixedStudent, onDone }) {
  const [students, setStudents] = useState(null);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState([]);
  const [dates, setDates] = useState({ startDate: '', endDate: '', totalHours: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr('');
    setPick(fixedStudent ? [fixedStudent._id] : []);
    setDates({ startDate: courseDates?.start || todayISO(), endDate: courseDates?.end || '', totalHours: courseDates?.hours || '' });
    if (fixedStudent) return;
    list('users', { role: 'student', sort: 'name', limit: 1000 })
      .then((d) => setStudents((d.items || []).filter((s) => s.active !== false)))
      .catch((e) => setErr(e.message));
  }, [open, fixedStudent, courseDates?.start, courseDates?.end, courseDates?.hours]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (students || []).filter((s) => !already.includes(String(s._id)) && (!t || `${s.name} ${s.email} ${s.admissionNo || ''}`.toLowerCase().includes(t)));
  }, [students, q, already]);

  async function save() {
    setBusy(true);
    setErr('');
    try {
      const d = await send('/api/programs/enrol', 'POST', { subject, students: pick, ...dates });
      window.dispatchEvent(new Event('programs:changed'));
      onDone?.(d.enrolled);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={fixedStudent ? `Enrol ${fixedStudent.name}` : 'Enrol students'}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={busy || !pick.length || !subject}>
            {busy ? 'Enrolling…' : `Enrol ${pick.length || ''} student${pick.length === 1 ? '' : 's'}`}
          </button>
        </>
      }
    >
      {err && <Alert onClose={() => setErr('')}>{err}</Alert>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Access from">
          <input className="input" type="date" value={dates.startDate} onChange={(e) => setDates({ ...dates, startDate: e.target.value })} />
        </Field>
        <Field label="Access until" hint="Blank = no end date">
          <input className="input" type="date" value={dates.endDate} onChange={(e) => setDates({ ...dates, endDate: e.target.value })} />
        </Field>
        <Field label="Course hours">
          <input className="input" type="number" min="0" value={dates.totalHours} onChange={(e) => setDates({ ...dates, totalHours: e.target.value })} />
        </Field>
      </div>
      {!fixedStudent && (
        <div className="mt-4">
          <input className="input" placeholder="Search students by name, email or admission no." value={q} onChange={(e) => setQ(e.target.value)} />
          {!students ? (
            <Spinner />
          ) : !shown.length ? (
            <Empty title="No students to add" hint={already.length ? 'Everyone found is already enrolled.' : undefined} />
          ) : (
            <ul className="mt-2 max-h-[45vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {shown.map((s) => {
                const on = pick.includes(String(s._id));
                return (
                  <li key={s._id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-50">
                      <input type="checkbox" checked={on} onChange={() => setPick(on ? pick.filter((x) => x !== String(s._id)) : [...pick, String(s._id)])} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-800">{s.name}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {s.classRoom?.name || programLabel(s.programType)} {s.admissionNo ? `· ${s.admissionNo}` : ''}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Students keep their other subjects. After the access date the course material locks for them; you can extend it any time.</p>
    </Modal>
  );
}

/** Admin: change one student's access dates. */
export function AccessModal({ open, onClose, subject, row, onDone }) {
  const [d, setD] = useState({ startDate: '', endDate: '', totalHours: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (open && row) setD({ startDate: row.startDate || '', endDate: row.endDate || '', totalHours: row.totalHours || '' });
    setErr('');
  }, [open, row]);
  if (!row) return null;
  async function save() {
    setBusy(true);
    try {
      await send('/api/programs/enrol', 'PATCH', { subject, student: row._id, ...d });
      onDone?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function removeStudent() {
    if (!window.confirm(`Take ${row.name} out of this course? Their attendance and progress stay on record.`)) return;
    setBusy(true);
    try {
      await send('/api/programs/enrol', 'DELETE', { subject, student: row._id });
      window.dispatchEvent(new Event('programs:changed'));
      onDone?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Access — ${row.name}`}
      footer={
        <>
          <button className="btn-ghost mr-auto text-red-600" onClick={removeStudent} disabled={busy}>
            Remove from course
          </button>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={busy}>
            Save
          </button>
        </>
      }
    >
      {err && <Alert onClose={() => setErr('')}>{err}</Alert>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Access from">
          <input className="input" type="date" value={d.startDate} onChange={(e) => setD({ ...d, startDate: e.target.value })} />
        </Field>
        <Field label="Access until" hint="Blank = no end date">
          <input className="input" type="date" value={d.endDate} onChange={(e) => setD({ ...d, endDate: e.target.value })} />
        </Field>
        <Field label="Course hours">
          <input className="input" type="number" min="0" value={d.totalHours} onChange={(e) => setD({ ...d, totalHours: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Course outline                                                      */
/* ------------------------------------------------------------------ */

/**
 * The topics a student has to learn, in order, with planned hours.
 *  student: sees what is covered and what is next
 *  trainer: ticks a topic as covered for the whole class or for chosen students
 */
export function OutlinePanel({ course, canManage, progress, students, onChanged, courseId }) {
  const topics = course.outline || [];
  const items = useMemo(() => Object.fromEntries((course.units || []).flatMap((u) => u.items).map((i) => [String(i._id), i])), [course.units]);
  const mine = new Set((progress?.covered || []).map((c) => String(c.topic)));
  const [ticking, setTicking] = useState(null); // topic being ticked
  const [err, setErr] = useState('');
  const totalHours = topics.reduce((a, t) => a + (t.hours || 0), 0);
  const roster = students?.students || [];
  const coveredBy = (tid) => roster.filter((s) => (s.covered || []).includes(String(tid))).length;
  const nextIdx = topics.findIndex((t) => !mine.has(String(t._id)));

  if (!topics.length) {
    return (
      <div className="card">
        <Empty
          title="No outline yet"
          hint={canManage ? 'Press Edit course and add the topics students have to learn, in order, with the planned hours.' : 'Your trainer has not added the course outline yet.'}
        />
      </div>
    );
  }

  return (
    <div className="card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-bold text-maroon">Course outline</h2>
          <p className="text-xs text-slate-500">
            {topics.length} topics{totalHours ? ` · ${totalHours} hours planned` : ''}
            {progress ? ` · ${mine.size} covered in class` : ''}
          </p>
        </div>
        {progress && (
          <div className="w-40">
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((mine.size / topics.length) * 100)}%` }} />
            </div>
          </div>
        )}
      </header>
      {err && (
        <div className="px-5 pt-3">
          <Alert onClose={() => setErr('')}>{err}</Alert>
        </div>
      )}
      <ol className="divide-y divide-slate-100">
        {topics.map((t, i) => {
          const isMine = mine.has(String(t._id));
          const n = canManage ? coveredBy(t._id) : 0;
          const all = canManage && roster.length > 0 && n === roster.length;
          return (
            <li key={t._id} className={`flex gap-3 px-5 py-3.5 ${progress && i === nextIdx ? 'bg-gold-50/40' : ''}`}>
              <span
                className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  isMine || all ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {isMine || all ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-800">{t.title}</p>
                  {t.hours ? <span className="text-xs text-slate-500">{t.hours} h</span> : null}
                  {progress && i === nextIdx && <Badge tone="gold">Next</Badge>}
                </div>
                {t.notes && <p className="mt-0.5 whitespace-pre-line text-xs text-slate-600">{t.notes}</p>}
                {(t.items || []).length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {t.items
                      .map((id) => items[String(id)])
                      .filter(Boolean)
                      .map((it) => (
                        <Link key={it._id} href={`/courses/${courseId}/${it._id}`} className="chip bg-maroon-50 text-maroon hover:bg-maroon-100">
                          Practise: {it.title}
                        </Link>
                      ))}
                  </div>
                )}
              </div>
              {canManage && (
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-xs text-slate-500">
                    {roster.length ? `${n}/${roster.length} covered` : ''}
                  </span>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setTicking(t)} disabled={!roster.length}>
                    Mark covered
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {ticking && (
        <TickModal
          topic={ticking}
          roster={roster}
          courseId={courseId}
          onClose={() => setTicking(null)}
          onDone={() => {
            setTicking(null);
            onChanged?.();
          }}
          onError={setErr}
        />
      )}
    </div>
  );
}

function TickModal({ topic, roster, courseId, onClose, onDone, onError }) {
  const [sel, setSel] = useState(() => roster.filter((s) => (s.covered || []).includes(String(topic._id))).map((s) => String(s._id)));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const was = roster.filter((s) => (s.covered || []).includes(String(topic._id))).map((s) => String(s._id));
      const add = sel.filter((x) => !was.includes(x));
      const drop = was.filter((x) => !sel.includes(x));
      if (add.length) await send(`/api/courses/${courseId}/outline`, 'POST', { topics: [topic._id], students: add, covered: true });
      if (drop.length) await send(`/api/courses/${courseId}/outline`, 'POST', { topics: [topic._id], students: drop, covered: false });
      onDone();
    } catch (e) {
      onError(e.message);
      onClose();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Covered: ${topic.title}`}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <div className="mb-2 flex gap-2">
        <button type="button" className="btn-ghost btn-sm" onClick={() => setSel(roster.map((s) => String(s._id)))}>
          Whole class
        </button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setSel([])}>
          Clear
        </button>
      </div>
      <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {roster.map((s) => {
          const on = sel.includes(String(s._id));
          return (
            <li key={s._id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-50">
                <input type="checkbox" checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== String(s._id)) : [...sel, String(s._id)])} />
                <span className="text-sm font-semibold text-slate-800">{s.name}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-slate-500">Tick the students who covered this topic in class. You can also tick topics while marking attendance.</p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Outline editor (inside Edit course)                                 */
/* ------------------------------------------------------------------ */

const tmp = () => `new-${Math.random().toString(36).slice(2, 9)}`;

export function OutlineEditor({ value, onChange, units }) {
  const saved = (units || []).flatMap((u) => u.items.filter((i) => i._id && !String(i._id).startsWith('new-')).map((i) => ({ ...i, unit: u.title })));
  const set = (i, patch) => onChange(value.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const move = (i, d) => {
    const a = [...value];
    const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    onChange(a);
  };
  const total = value.reduce((a, t) => a + (Number(t.hours) || 0), 0);
  return (
    <div>
      {value.length > 0 && (
        <ol className="mb-3 space-y-3">
          {value.map((t, i) => (
            <li key={t._id || i} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-start gap-2">
                <span className="mt-2 w-6 shrink-0 text-center text-xs font-bold text-slate-400">{i + 1}</span>
                <input className="input min-w-0 flex-1" placeholder="Topic, e.g. Lookup formulas (VLOOKUP, XLOOKUP)" value={t.title} onChange={(e) => set(i, { title: e.target.value })} />
                <input className="input w-24" type="number" min="0" step="0.5" placeholder="Hours" value={t.hours ?? ''} onChange={(e) => set(i, { hours: e.target.value })} aria-label="Hours" />
                <div className="flex gap-1">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => move(i, -1)} aria-label="Move topic up">
                    ↑
                  </button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => move(i, 1)} aria-label="Move topic down">
                    ↓
                  </button>
                  <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove topic">
                    ×
                  </button>
                </div>
              </div>
              <div className="mt-2 grid gap-2 pl-8 sm:grid-cols-2">
                <textarea className="input min-h-[52px] text-sm" placeholder="What students learn in this topic (optional)" value={t.notes || ''} onChange={(e) => set(i, { notes: e.target.value })} />
                <div>
                  <span className="label">Practice for this topic</span>
                  {saved.length ? (
                    <select
                      multiple
                      className="input h-auto min-h-[52px] text-sm"
                      value={(t.items || []).map(String)}
                      onChange={(e) => set(i, { items: Array.from(e.target.selectedOptions).map((o) => o.value) })}
                    >
                      {saved.map((it) => (
                        <option key={it._id} value={it._id}>
                          {it.unit} — {it.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-xs text-slate-500">Save the modules first, then link their activities here.</p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-ghost btn-sm" onClick={() => onChange([...value, { _id: tmp(), title: '', hours: '', notes: '', items: [] }])}>
          <Icon name="plus" className="h-3.5 w-3.5" /> Add a topic
        </button>
        {value.length > 0 && <span className="text-xs text-slate-500">{value.length} topics · {total} hours planned</span>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Little bits                                                         */
/* ------------------------------------------------------------------ */

export function AccessNote({ endDate, locked }) {
  if (locked) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
        <Icon name="lock" className="h-3.5 w-3.5" /> Finished {endDate ? fmtDate(endDate) : ''}
      </span>
    );
  }
  if (!endDate) return null;
  return <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs">Access until {fmtDate(endDate)}</span>;
}

export const progressPct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export { api as clientApi };

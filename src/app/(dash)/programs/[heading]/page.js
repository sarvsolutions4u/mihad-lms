'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '@/components/SessionProvider';
import { PageHeader, Spinner, Empty, Badge, Alert } from '@/components/ui';
import Icon from '@/components/Icon';
import { NewCourseModal } from '@/components/course/Programme';
import { headingByKey, programLabel, programTone } from '@/lib/programs';
import { fmtDate } from '@/lib/client';

async function getJson(url, opts) {
  const r = await fetch(url, { cache: 'no-store', ...opts });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(d.error || 'Something went wrong');
  return d;
}

function Bar({ percent, tone = 'bg-gold' }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** A learner's view of one course: progress, outline, access dates. */
function LearnerCourse({ row, c }) {
  return (
    <div className="space-y-2">
      {(c.learners || []).map((l) => (
        <div key={l.student}>
          {c.learners.length > 1 && <p className="text-xs font-semibold text-slate-600">{l.name}</p>}
          <div className="mb-1 flex justify-between text-xs text-slate-500">
            <span>
              {l.done}/{c.items} activities{c.topics ? ` · ${l.covered}/${c.topics} topics covered` : ''}
            </span>
            <span className="font-semibold text-slate-700">{l.percent}%</span>
          </div>
          <Bar percent={l.percent} />
          <p className="mt-1 text-[11px] text-slate-500">
            {l.locked ? (
              <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                <Icon name="lock" className="h-3 w-3" /> Course finished {l.endDate ? fmtDate(l.endDate) : ''} — material closed
              </span>
            ) : l.endDate ? (
              `Access until ${fmtDate(l.endDate)}`
            ) : row.dates?.end ? (
              `Course ends ${fmtDate(row.dates.end)}`
            ) : (
              ''
            )}
          </p>
        </div>
      ))}
    </div>
  );
}

function CourseRow({ row, staff, admin, onSetUp, heading }) {
  const c = row.main;
  const title = c?.title || row.subject.name;
  const learner = !staff;
  const academics = heading === 'academics';
  return (
    <div className="card flex flex-col p-5">
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-maroon text-white">
          <Icon name={headingByKey(heading)?.icon || 'courses'} className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          {c ? (
            <Link href={`/courses/${c._id}`} className="text-base font-bold text-slate-800 hover:text-maroon">
              {title}
            </Link>
          ) : (
            <Link href={`/subjects/${row.subject._id}`} className="text-base font-bold text-slate-800 hover:text-maroon">
              {title}
            </Link>
          )}
          <p className="text-xs text-slate-500">
            {row.classRoom.name !== title ? `${row.classRoom.name} · ` : ''}
            {row.subject.teacher ? `Trainer: ${row.subject.teacher}` : staff ? 'No trainer assigned' : ''}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {academics && <Badge tone={programTone(row.classRoom.programType)}>{programLabel(row.classRoom.programType)}</Badge>}
            {c?.hours ? <Badge>{c.hours} hours</Badge> : null}
            {c ? <Badge>{c.topics} topics · {c.items} activities</Badge> : null}
            {staff && row.students !== null && <Badge tone="blue">{row.students} students</Badge>}
            {row.dates?.start || row.dates?.end ? (
              <Badge>
                {row.dates.start ? fmtDate(row.dates.start) : '…'} – {row.dates.end ? fmtDate(row.dates.end) : '…'}
              </Badge>
            ) : null}
            {c && !c.published && <Badge tone="amber">Hidden from students</Badge>}
          </div>
        </div>
      </div>

      {learner && c && (
        <div className="mt-4">
          <LearnerCourse row={row} c={c} />
        </div>
      )}

      {row.practice.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-slate-500">Practice courses:</span>
          {row.practice.map((p) => (
            <Link key={p._id} href={`/courses/${p._id}`} className="chip bg-maroon-50 text-maroon hover:bg-maroon-100">
              {p.title}
            </Link>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {c ? (
          <Link href={`/courses/${c._id}`} className="btn-primary btn-sm">
            {learner ? 'Open course' : 'Course page'}
          </Link>
        ) : (
          !academics &&
          staff && (
            <button type="button" className="btn-primary btn-sm" onClick={() => onSetUp(row.subject._id)}>
              Set up course page
            </button>
          )
        )}
        <Link href={`/subjects/${row.subject._id}`} className="btn-ghost btn-sm">
          {academics ? 'Open subject' : staff ? 'Classes & attendance' : 'Classes & attendance'}
        </Link>
        {c && staff && (
          <Link href={`/courses/${c._id}?tab=students`} className="btn-ghost btn-sm">
            {admin ? 'Students & enrolment' : 'Student progress'}
          </Link>
        )}
      </div>
    </div>
  );
}

export default function ProgramPage({ params }) {
  const { heading } = use(params);
  const { user } = useSession();
  const router = useRouter();
  const meta = headingByKey(heading);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [creating, setCreating] = useState(false);
  const staff = ['admin', 'teacher'].includes(user?.role);
  const admin = user?.role === 'admin';

  const load = useCallback(() => {
    getJson(`/api/programs?heading=${heading}`)
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [heading]);
  useEffect(() => {
    load();
  }, [load]);

  async function setUp(subject) {
    try {
      const d = await getJson('/api/programs/courses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject }) });
      router.push(`/courses/${d.course._id}/edit`);
    } catch (e) {
      setErr(e.message);
    }
  }

  if (!meta) return <Empty title="Page not found" />;
  if (!user) return <Spinner />;

  const rows = data?.rows || [];
  const groups = heading === 'academics' ? Object.values(rows.reduce((a, r) => ({ ...a, [r.classRoom._id]: [...(a[r.classRoom._id] || []), r] }), {})) : [rows];

  return (
    <>
      <PageHeader title={meta.label} subtitle={meta.blurb}>
        {admin && meta.newType && (
          <button className="btn-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" className="h-4 w-4" /> New course
          </button>
        )}
        {admin && heading === 'academics' && (
          <Link href="/classes" className="btn-ghost">
            Classes & Subjects
          </Link>
        )}
      </PageHeader>

      {err && <Alert onClose={() => setErr('')}>{err}</Alert>}

      {!data ? (
        <Spinner />
      ) : !rows.length ? (
        <div className="card">
          <Empty
            title={staff ? `No ${meta.label.toLowerCase()} yet` : `You are not enrolled in any ${meta.label.toLowerCase()}`}
            hint={admin && meta.newType ? 'Press New course to create the first one.' : admin ? 'Add batches and subjects in Classes & Subjects.' : undefined}
          />
        </div>
      ) : (
        groups.map((g, gi) => (
          <section key={gi} className="mb-6">
            {heading === 'academics' && <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">{g[0].classRoom.name}</h2>}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {g.map((r) => (
                <CourseRow key={r.subject._id} row={r} staff={staff} admin={admin} onSetUp={setUp} heading={heading} />
              ))}
            </div>
          </section>
        ))
      )}

      <NewCourseModal
        open={creating}
        type={meta.newType}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          router.push(`/courses/${id}/edit?new=1`);
        }}
      />
    </>
  );
}

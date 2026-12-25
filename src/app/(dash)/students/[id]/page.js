'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, list, update, remove, fmtDate } from '@/lib/client';
import { useSession } from '@/components/SessionProvider';
import {
  PageHeader, Card, Table, Badge, Alert, Spinner, Empty, Stat, Tabs, FileLink, Modal, Confirm, JoinButton,
} from '@/components/ui';
import { statusTone } from '@/components/AttendanceRegister';
import { classLinkFor } from '@/lib/links';
import SubjectPicker from '@/components/SubjectPicker';
import CourseProgress from '@/components/CourseProgress';
import { PersonActivity } from '@/components/Activity';
import { SessionChip } from '@/components/Sessions';
import { programLabel, programTone } from '@/lib/programs';
import { EnrolModal as CourseEnrolModal } from '@/components/course/Programme';

const feeTone = (s) => ({ paid: 'green', overdue: 'red', partial: 'amber', pending: 'slate' }[s] || 'slate');
const money = (n, c = 'AED') => `${c} ${(Number(n) || 0).toLocaleString()}`;

export default function StudentPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState('upcoming');
  const [enrolOpen, setEnrolOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [courseEnrol, setCourseEnrol] = useState(false);
  const [pickSubject, setPickSubject] = useState('');
  const [progCourses, setProgCourses] = useState([]);

  const load = useCallback(async () => {
    try {
      setData(await api.get(`/api/students/${id}`));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error && !data) return <Alert>{error}</Alert>;
  if (!data) return <Spinner />;

  const { student, subjects, attendanceSummary: att, fees, parents, canManage } = data;
  const feeOutstanding = (fees || []).reduce((s, f) => s + Math.max(0, (f.amount || 0) - (f.paidAmount || 0)), 0);

  const upcoming = data.upcoming || [];
  const tabs = [
    { key: 'upcoming', label: 'Coming up', count: upcoming.length },
    { key: 'attendance', label: 'Attendance', count: att.total },
    { key: 'marks', label: 'Marks', count: data.marks.length },
    { key: 'work', label: 'Submitted work', count: data.submissions.length },
    ...(fees ? [{ key: 'fees', label: 'Fees', count: fees.length }] : []),
    ...(['admin', 'teacher'].includes(user?.role) ? [{ key: 'activity', label: 'Activity' }] : []),
  ];

  return (
    <>
      <button onClick={() => router.back()} className="mb-3 inline-block text-xs font-semibold text-slate-500 hover:text-maroon">
        ← Back
      </button>
      <PageHeader
        title={student.name}
        subtitle={[student.admissionNo, student.classRoom?.name, student.active === false ? 'Account disabled' : null].filter(Boolean).join(' · ')}
      >
        <Badge tone={programTone(student.programType || student.classRoom?.programType)}>{programLabel(student.programType || student.classRoom?.programType)}</Badge>
        <JoinButton url={classLinkFor({ classRoom: student.classRoom })} label="Batch class link" />
        {(user?.role === 'admin' || user?.role === 'parent') && (
          <Link href={`/reports?student=${student._id}`} className="btn-ghost">
            Progress report
          </Link>
        )}
        {canManage && (
          <>
            <button className="btn-ghost" onClick={() => setEnrolOpen(true)}>
              Change subjects
            </button>
            <button className="btn-danger" onClick={() => setConfirm(true)}>
              Remove student
            </button>
          </>
        )}
      </PageHeader>

      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert tone="success" onClose={() => setNotice('')}>
        {notice}
      </Alert>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Attendance" value={att.pct === null ? '—' : `${att.pct}%`} hint={att.total ? `${att.present} of ${att.total} sessions` : 'No sessions yet'} />
        <Stat label="Subjects" value={subjects.length} hint={student.enrolment === 'batch' ? 'All subjects of the batch' : 'Chosen subjects'} />
        <Stat label="Work submitted" value={data.submissions.length} />
        {fees ? (
          <Stat label="Fees outstanding" value={feeOutstanding ? money(feeOutstanding) : 'Nil'} hint={`${fees.filter((f) => f.status === 'overdue').length} overdue`} />
        ) : (
          <Stat label="Tests marked" value={data.marks.length} />
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5">
          <Card title="Details" bodyClass="px-5 py-4">
            <dl className="space-y-2.5 text-sm">
              <Row label="Email" value={student.email} />
              <Row label="Phone" value={student.phone || '—'} />
              <Row label="Batch" value={student.classRoom?.name || '—'} />
              <Row label="Admission no" value={student.admissionNo || '—'} />
              <Row label="Joined" value={fmtDate(student.createdAt)} />
              {canManage && <Row label="Last sign-in" value={student.lastLoginAt ? fmtDate(student.lastLoginAt) : 'Never'} />}
            </dl>
          </Card>

          {parents && (
            <Card title="Parents" bodyClass="px-5 py-4">
              {parents.length ? (
                <ul className="space-y-3">
                  {parents.map((p) => (
                    <li key={p._id} className="text-sm">
                      <p className="font-semibold text-slate-800">{p.name}</p>
                      <p className="text-xs text-slate-500">
                        {p.phone ? (
                          <a href={`tel:${p.phone}`} className="hover:text-maroon">
                            {p.phone}
                          </a>
                        ) : (
                          'No phone'
                        )}{' '}
                        · {p.email}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No parent account linked.</p>
              )}
            </Card>
          )}

          {(data.programCourses?.length > 0 || user?.role === 'admin') && (
            <Card
              title="Courses"
              action={
                user?.role === 'admin' && (
                  <button
                    className="text-xs font-semibold text-maroon hover:underline"
                    onClick={async () => {
                      const rows = [];
                      for (const h of ['exam-prep', 'upskilling', 'acca']) {
                        const d = await api.get(`/api/programs?heading=${h}`).catch(() => ({ rows: [] }));
                        rows.push(...(d.rows || []));
                      }
                      setProgCourses(rows);
                      setPickSubject('');
                      setCourseEnrol(true);
                    }}
                  >
                    Enrol in a course
                  </button>
                )
              }
              bodyClass="px-5 py-4"
            >
              {data.programCourses?.length ? (
                <ul className="space-y-2.5">
                  {data.programCourses.map((c) => (
                    <li key={c.subject} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {c.course ? (
                          <Link href={`/courses/${c.course}`} className="block truncate text-sm font-semibold text-maroon hover:underline">
                            {c.name}
                          </Link>
                        ) : (
                          <span className="block truncate text-sm font-semibold text-slate-800">{c.name}</span>
                        )}
                        <span className="block text-xs text-slate-500">
                          {programLabel(c.programType)}
                          {c.teacher ? ` · ${c.teacher}` : ''}
                        </span>
                      </div>
                      {c.locked ? (
                        <Badge tone="slate">Ended {fmtDate(c.endDate)}</Badge>
                      ) : c.endDate ? (
                        <span className="shrink-0 text-xs text-slate-500">until {fmtDate(c.endDate)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">Not enrolled in any Exam Preparation, Upskilling or ACCA course.</p>
              )}
            </Card>
          )}

          <Card
            title="Subjects"
            action={canManage && <button className="text-xs font-semibold text-maroon hover:underline" onClick={() => setEnrolOpen(true)}>Change</button>}
            bodyClass="px-5 py-4"
          >
            {subjects.length ? (
              <ul className="space-y-2">
                {subjects.map((s) => {
                  const a = att.bySubject.find((b) => b.subject === String(s._id));
                  return (
                    <li key={s._id} className="flex items-center justify-between gap-3">
                      <Link href={`/subjects/${s._id}`} className="min-w-0 text-sm font-semibold text-maroon hover:underline">
                        <span className="block truncate">{s.name}</span>
                        <span className="block truncate text-xs font-normal text-slate-500">
                          {s.classRoom?.name}
                          {s.teacher?.name ? ` · ${s.teacher.name}` : ''}
                        </span>
                      </Link>
                      {a ? <Badge tone={a.pct >= 85 ? 'green' : a.pct >= 70 ? 'amber' : 'red'}>{a.pct}%</Badge> : <span className="text-xs text-slate-400">—</span>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">Not enrolled in any subject.</p>
            )}
            {student.enrolment === 'batch' && subjects.length > 0 && (
              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                Enrolled in every subject of the batch. {canManage ? 'Use “Change” to pick specific subjects.' : ''}
              </p>
            )}
          </Card>
        </div>

        <div className="lg:col-span-2">
          {!!data.courses?.length && (
            <Card
              title="Course hours"
              className="mb-5"
              action={canManage && <Link href="/people" className="text-xs font-semibold text-maroon hover:underline">Edit hours & slots</Link>}
              bodyClass="space-y-3 p-4"
            >
              {data.courses.map((c) => (
                <CourseProgress key={c.subject} course={c} />
              ))}
              <p className="text-[11px] text-slate-500">Hours are deducted when the student is marked present or late. An absence in a one-to-one class moves the schedule forward instead.</p>
            </Card>
          )}
          <Tabs tabs={tabs} value={tab} onChange={setTab} />

          {tab === 'activity' && (
            <div className="card p-5">
              <PersonActivity userId={student._id} compact />
            </div>
          )}

          {tab === 'upcoming' && (
            <Card bodyClass="space-y-2 p-4">
              {upcoming.length ? (
                upcoming.map((u) => (
                  <div key={u._id} className="grid grid-cols-[5rem_1fr] items-start gap-2">
                    <p className="pt-2 text-xs font-bold text-maroon">
                      {fmtDate(u.date).replace(/ \d{4}$/, '')}
                      <span className="block text-[10px] font-medium text-slate-400">
                        {new Date(`${u.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}
                      </span>
                    </p>
                    <SessionChip s={u} />
                  </div>
                ))
              ) : (
                <Empty title="Nothing planned ahead" hint="Upcoming classes, work and tests from the lesson planner show here." />
              )}
            </Card>
          )}

          {tab === 'attendance' && (
            <Card bodyClass="px-5 py-4">
              {!!att.bySubject.length && (
                <div className="mb-4 flex flex-wrap gap-2">
                  {att.bySubject.map((b) => (
                    <Badge key={b.subject} tone={b.pct >= 85 ? 'green' : b.pct >= 70 ? 'amber' : 'red'}>
                      {b.name}: {b.pct}% ({b.present}/{b.total})
                    </Badge>
                  ))}
                </div>
              )}
              <Table
                columns={[
                  { key: 'date', header: 'Date', render: (r) => fmtDate(r.date) },
                  { key: 'subject', header: 'Subject', render: (r) => r.subject?.name || 'Whole day' },
                  { key: 'status', header: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
                  { key: 'remark', header: 'Remark', render: (r) => r.remark || '—' },
                ]}
                rows={data.attendance}
                empty={<Empty title="No attendance recorded yet" />}
              />
            </Card>
          )}

          {tab === 'marks' && (
            <Card bodyClass="px-5 py-4">
              <Table
                columns={[
                  { key: 'subject', header: 'Subject', render: (m) => m.subject?.name || '—' },
                  { key: 'examTitle', header: 'Test', render: (m) => m.examTitle || 'Test' },
                  { key: 'date', header: 'Date', render: (m) => fmtDate(m.date) },
                  {
                    key: 'score',
                    header: 'Score',
                    align: 'right',
                    render: (m) => (
                      <span className="font-semibold text-maroon">
                        {m.score} / {m.maxScore}
                        <span className="ml-1.5 text-xs font-normal text-slate-400">{m.maxScore ? Math.round((m.score / m.maxScore) * 100) : 0}%</span>
                      </span>
                    ),
                  },
                  { key: 'remark', header: 'Remark', render: (m) => m.remark || '—' },
                ]}
                rows={data.marks}
                empty={<Empty title="No marks yet" />}
              />
            </Card>
          )}

          {tab === 'work' && (
            <Card bodyClass="px-5 py-4">
              <Table
                columns={[
                  {
                    key: 'task',
                    header: 'Assignment',
                    render: (s) => (
                      <div>
                        <p className="font-semibold text-slate-800">{s.task?.title || '—'}</p>
                        <p className="text-xs text-slate-500">{s.task?.subject?.name}</p>
                      </div>
                    ),
                  },
                  {
                    key: 'when',
                    header: 'Submitted',
                    render: (s) => (
                      <span className="text-xs">
                        {fmtDate(s.submittedAt)}
                        {s.task?.deadline && String(s.submittedAt).slice(0, 10) > s.task.deadline && (
                          <Badge tone="red">Late</Badge>
                        )}
                      </span>
                    ),
                  },
                  { key: 'file', header: 'Work', render: (s) => (s.url ? <FileLink url={s.url} name={s.fileName || 'Open work'} /> : s.note ? <span className="text-xs text-slate-500">Note only</span> : '—') },
                  {
                    key: 'score',
                    header: 'Score',
                    align: 'right',
                    render: (s) => (s.score === undefined || s.score === null ? <span className="text-xs text-slate-400">Not graded</span> : `${s.score}${s.task?.maxMarks ? ` / ${s.task.maxMarks}` : ''}`),
                  },
                ]}
                rows={data.submissions}
                empty={<Empty title="No work submitted yet" />}
              />
            </Card>
          )}

          {tab === 'fees' && fees && (
            <Card
              bodyClass="px-5 py-4"
              title="Fee statement"
              action={
                <Link href={`/fees?student=${student._id}`} className="text-xs font-semibold text-maroon hover:underline">
                  {canManage ? 'Manage fees →' : 'Open fees →'}
                </Link>
              }
            >
              <Table
                columns={[
                  { key: 'title', header: 'Description' },
                  { key: 'amount', header: 'Amount', align: 'right', render: (f) => money(f.amount, f.currency) },
                  { key: 'paid', header: 'Paid', align: 'right', render: (f) => money(f.paidAmount, f.currency) },
                  { key: 'due', header: 'Due', render: (f) => fmtDate(f.dueDate) },
                  { key: 'status', header: 'Status', render: (f) => <Badge tone={feeTone(f.status)}>{f.status}</Badge> },
                  {
                    key: 'receipts',
                    header: 'Receipts',
                    render: (f) => {
                      const files = (f.payments || []).filter((p) => p.receipt?.url);
                      return files.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {files.map((p, i) => (
                            <FileLink key={i} url={p.receipt.url} name={p.receipt.name || `Receipt ${p.receiptNo || i + 1}`} compact />
                          ))}
                        </div>
                      ) : (
                        '—'
                      );
                    },
                  },
                ]}
                rows={fees}
                empty={<Empty title="No fee records" />}
              />
            </Card>
          )}
        </div>
      </div>

      {canManage && (
        <EnrolModal
          open={enrolOpen}
          student={student}
          onClose={() => setEnrolOpen(false)}
          onSaved={() => {
            setEnrolOpen(false);
            setNotice('Subjects updated');
            load();
          }}
          onError={setError}
        />
      )}

      <Confirm
        open={confirm}
        onClose={() => setConfirm(false)}
        message={`Remove ${student.name}? Their account, attendance, marks, submitted work and fee records (with receipts) will be deleted permanently. To keep the records instead, disable the account from People → Edit.`}
        onConfirm={async () => {
          try {
            await remove('users', student._id);
            router.push('/people');
          } catch (e) {
            setError(e.message);
            setConfirm(false);
          }
        }}
      />
      {courseEnrol && (
        <Modal
          open
          onClose={() => setCourseEnrol(false)}
          title={`Enrol ${student.name} in a course`}
          footer={
            <>
              <button className="btn-ghost" onClick={() => setCourseEnrol(false)}>
                Cancel
              </button>
              <button className="btn-primary" disabled={!pickSubject} onClick={() => setCourseEnrol('dates')}>
                Next
              </button>
            </>
          }
        >
          {!progCourses.length ? (
            <Empty title="No courses yet" hint="Create one under Exam Preparations, Upskilling Courses or ACCA." />
          ) : (
            <select className="input" value={pickSubject} onChange={(e) => setPickSubject(e.target.value)}>
              <option value="">Choose a course…</option>
              {progCourses
                .filter((r) => !(data.programCourses || []).some((c) => String(c.subject) === String(r.subject._id)))
                .map((r) => (
                  <option key={r.subject._id} value={r.subject._id}>
                    {programLabel(r.classRoom.programType)} — {r.main?.title || r.subject.name}
                    {r.subject.teacher ? ` (${r.subject.teacher})` : ''}
                  </option>
                ))}
            </select>
          )}
        </Modal>
      )}
      <CourseEnrolModal
        open={courseEnrol === 'dates'}
        onClose={() => setCourseEnrol(false)}
        subject={pickSubject}
        fixedStudent={student}
        courseDates={(() => {
          const r = progCourses.find((x) => String(x.subject._id) === String(pickSubject));
          return r ? { start: r.dates?.start || '', end: r.dates?.end || '', hours: r.main?.hours || '' } : undefined;
        })()}
        onDone={() => {
          setCourseEnrol(false);
          setNotice('Enrolled');
          load();
        }}
      />
    </>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="truncate text-right font-medium text-slate-800">{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Choose which subjects a student is enrolled in                       */
/* ------------------------------------------------------------------ */

function EnrolModal({ open, student, onClose, onSaved, onError }) {
  const [subjects, setSubjects] = useState([]);
  const [value, setValue] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValue((student.subjects || []).map((s) => String(s._id || s)));
    list('subjects', { sort: 'name', limit: 500 })
      .then((r) => setSubjects(r.items))
      .catch((e) => onError(e.message));
  }, [open, student, onError]);

  async function save() {
    setBusy(true);
    try {
      await update('users', student._id, { subjects: value });
      onSaved();
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={`Subjects for ${student.name}`}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save subjects'}
          </button>
        </>
      }
    >
      <SubjectPicker subjects={subjects} value={value} onChange={setValue} homeClassId={student.classRoom?._id} />
    </Modal>
  );
}

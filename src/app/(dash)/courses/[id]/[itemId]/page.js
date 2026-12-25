'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from '@/components/SessionProvider';
import { Spinner, Empty } from '@/components/ui';
import Icon from '@/components/Icon';
import Markdown from '@/components/course/Markdown';
import { ConversationPlayer, AudioItem, SpeakingTask, LinkVideo, TaskUpload } from '@/components/course/Players';
import DoubtDialog from '@/components/DoubtDialog';
import { FileView } from '@/components/FileViewer';
import { ITEM_KINDS } from '@/lib/courseShared';
import { headingOf } from '@/lib/programs';

export default function CourseItemPage({ params }) {
  const { id, itemId } = use(params);
  const { user } = useSession();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [doneNow, setDoneNow] = useState(false);
  const [asking, setAsking] = useState(false);
  const student = user?.role === 'student';
  const marked = useRef(false);

  const load = useCallback(() => {
    fetch(`/api/courses/${id}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => (d.ok ? setData(d) : setErr(d.error || 'Course not found')))
      .catch(() => setErr('Could not load the course'));
  }, [id]);
  useEffect(() => {
    load();
    marked.current = false;
    setDoneNow(false);
  }, [load, itemId]);

  const report = useCallback(
    (body) => {
      if (!student) return Promise.resolve();
      return fetch(`/api/courses/${id}/progress`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: itemId, ...body }) }).catch(() => {});
    },
    [id, itemId, student]
  );
  const markDone = useCallback(() => {
    if (marked.current) return;
    marked.current = true;
    setDoneNow(true);
    report({ done: true });
  }, [report]);

  // opening an item counts as "last visited"
  useEffect(() => {
    if (data && student && !data.locked) report({});
  }, [data, student, report]);

  if (err) return <Empty title={err} />;
  if (!data || !user) return <Spinner />;
  const { course } = data;
  const all = course.units.flatMap((u) => u.items.map((it) => ({ ...it, unit: u })));
  const pos = all.findIndex((i) => i._id === itemId);
  const item = all[pos];
  if (!item) return <Empty title="This activity was removed" />;
  const prev = all[pos - 1];
  const next = all[pos + 1];
  const k = ITEM_KINDS[item.kind] || ITEM_KINDS.notes;
  const isDone = doneNow || (data.progress?.done || []).includes(item._id);
  if (data.locked) {
    return (
      <div className="mx-auto max-w-xl">
        <div className="card p-6 text-center">
          <Icon name="lock" className="mx-auto h-8 w-8 text-slate-400" />
          <h1 className="mt-2 text-lg font-bold text-slate-800">This course has finished</h1>
          <p className="mt-1 text-sm text-slate-600">
            Your access to {course.title} ended{data.endDate ? ` on ${new Date(`${data.endDate}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}` : ''}. Please contact
            the office if you need more time.
          </p>
          <Link href={`/courses/${id}`} className="btn-primary mt-4">
            Back to the course
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex flex-wrap items-center gap-1 text-xs text-slate-500">
        <Link href={course.program ? `/programs/${headingOf(course.program).key}` : '/courses'} className="hover:text-maroon">
          {course.program ? headingOf(course.program).label : 'Courses'}
        </Link>
        <span>›</span>
        <Link href={`/courses/${id}`} className="font-semibold hover:text-maroon">
          {course.title}
        </Link>
        <span>›</span>
        <span className="truncate">{item.unit.title}</span>
      </div>

      <div className="mb-4 flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${['speaking', 'task'].includes(item.kind) ? 'bg-gold-50 text-gold-600' : 'bg-maroon-50 text-maroon'}`}>
          <Icon name={k.icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {k.label} · {pos + 1} of {all.length}
            {item.minutes ? ` · ${item.minutes} min` : ''}
          </p>
          <h1 className="text-xl font-bold text-slate-800">{item.title}</h1>
        </div>
        {student && isDone && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            <Icon name="check" className="h-3.5 w-3.5" /> Done
          </span>
        )}
      </div>

      {item.kind === 'conversation' && <ConversationPlayer key={item._id} item={item} onProgress={report} onDone={markDone} />}
      {item.kind === 'audio' && <AudioItem key={item._id} item={item} onProgress={report} onDone={markDone} />}
      {item.kind === 'notes' && (
        <div className="card p-5">
          <Markdown text={item.body} />
          {student && !isDone && (
            <button type="button" className="btn-primary mt-4" onClick={markDone}>
              <Icon name="check" className="h-4 w-4" /> I’ve read and practised these
            </button>
          )}
        </div>
      )}
      {item.kind === 'file' && (
        <div className="space-y-3">
          {item.body && <Markdown text={item.body} />}
          {item.file?.url ? (
            <div className="h-[70vh]" onPointerDown={markDone}>
              <FileView url={item.file.url} name={item.file.name} />
            </div>
          ) : item.link ? (
            <div onPointerDown={markDone}>
              <LinkVideo url={item.link} title={item.title} tall canAsk={['student', 'parent'].includes(user.role)} onAsk={() => setAsking(true)} />
              {asking && <DoubtDialog ask={{ link: item.link, fileName: item.title }} onClose={() => setAsking(false)} />}
            </div>
          ) : (
            <Empty title="No file added yet" />
          )}
          {student && !isDone && (item.file?.url || item.link) && (
            <button type="button" className="btn-ghost" onClick={markDone}>
              <Icon name="check" className="h-4 w-4" /> Mark as done
            </button>
          )}
        </div>
      )}
      {item.kind === 'video' && (
        <div className="space-y-3">
          {item.body && <Markdown text={item.body} />}
          {item.file?.url ? (
            <div className="h-[60vh] sm:h-[70vh]" onPointerDown={markDone}>
              <FileView url={item.file.url} name={item.file.name || item.title} />
            </div>
          ) : item.link ? (
            <div onPointerDown={markDone}>
              <LinkVideo url={item.link} title={item.title} canAsk={['student', 'parent'].includes(user.role)} onAsk={() => setAsking(true)} />
            </div>
          ) : (
            <Empty title="No video added yet" />
          )}
          {student && !isDone && (item.file?.url || item.link) && (
            <button type="button" className="btn-ghost" onClick={markDone}>
              <Icon name="check" className="h-4 w-4" /> I’ve watched it
            </button>
          )}
          {asking && <DoubtDialog ask={{ link: item.link, fileName: item.title, askTime: true }} onClose={() => setAsking(false)} />}
        </div>
      )}
      {item.kind === 'task' &&
        (student ? (
          <TaskUpload courseId={id} item={item} uploads={data.uploads || []} onSent={load} />
        ) : (
          <div className="card space-y-2 p-5">
            <Markdown text={item.prompt} />
            {item.tips && <p className="text-xs text-slate-600">💡 {item.tips}</p>}
            <p className="text-xs text-slate-500">
              Students upload their file here (up to 3 per task). Files appear under <b>Tasks to check</b> on the course page.
            </p>
          </div>
        ))}
      {item.kind === 'speaking' &&
        (student ? (
          <SpeakingTask courseId={id} item={item} attempts={data.attempts || []} onSent={load} />
        ) : (
          <div className="card space-y-2 p-5">
            <Markdown text={item.prompt} />
            {item.tips && <p className="text-xs text-slate-600">💡 {item.tips}</p>}
            <p className="text-xs text-slate-500">
              Students record up to {Math.round((item.maxSecs || 90) / 60 * 10) / 10} min here. Their recordings appear under <b>Speaking to review</b>.
            </p>
          </div>
        ))}

      <div className="mt-8 flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
        {prev ? (
          <Link href={`/courses/${id}/${prev._id}`} className="btn-ghost btn-sm max-w-[45%]">
            <span className="truncate">← {prev.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/courses/${id}/${next._id}`} className="btn-primary btn-sm max-w-[55%]" onClick={() => student && !['speaking', 'task'].includes(item.kind) && markDone()}>
            <span className="truncate">Next: {next.title} →</span>
          </Link>
        ) : (
          <Link href={`/courses/${id}`} className="btn-primary btn-sm">
            Back to the course
          </Link>
        )}
      </div>
    </div>
  );
}

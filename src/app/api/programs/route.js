import { dbConnect } from '@/lib/db';
import { Subject, ClassRoom, Course, CourseProgress, User } from '@/models';
import { requireSession } from '@/lib/auth';
import { getActorContext } from '@/lib/access';
import { enrolledStudentsFilter, subjectIdsForStudent } from '@/lib/enrol';
import { ok, fail, handleError, todayISO } from '@/lib/api';
import { headingByKey } from '@/lib/programs';
import { headingsFor, enrolmentOf, isExpired } from '@/lib/programCourses';
import { flatItems } from '@/lib/courses';

export const dynamic = 'force-dynamic';

/**
 * GET /api/programs            → { headings: ['academics', …] } the headings this person has (for the menu)
 * GET /api/programs?heading=k  → the courses / subjects under one heading, with progress (learners)
 *                                or student counts (staff)
 */
export async function GET(req) {
  try {
    const session = await requireSession(['admin', 'teacher', 'student', 'parent']);
    await dbConnect();
    const ctx = await getActorContext(session);
    const key = new URL(req.url).searchParams.get('heading');
    if (!key) return ok({ headings: await headingsFor(session, ctx) });

    const heading = headingByKey(key);
    if (!heading) return fail('Unknown heading', 404);

    const classes = await ClassRoom.find({ $or: [{ programType: { $in: heading.types } }, ...(heading.types.includes('academic') ? [{ programType: { $exists: false } }] : [])] })
      .select('name programType description')
      .lean();
    const classIds = classes.map((c) => c._id);
    const subjectFilter = { classRoom: { $in: classIds } };
    if (session.role === 'teacher') subjectFilter.teacher = session.uid;
    else if (session.role !== 'admin') subjectFilter._id = { $in: ctx.subjectIds };
    const subjects = await Subject.find(subjectFilter).populate('teacher', 'name').sort('name').lean();
    const subjectIds = subjects.map((s) => s._id);

    const courses = await Course.find({ subjects: { $in: subjectIds }, ...(['student', 'parent'].includes(session.role) ? { published: true } : {}) })
      .select('title subtitle program main totalHours startDate endDate outline units subjects published')
      .lean();

    // learners: their progress and enrolment dates
    const learnerIds = ctx.studentIds;
    const [progress, learners] = ['student', 'parent'].includes(session.role)
      ? await Promise.all([
          CourseProgress.find({ course: { $in: courses.map((c) => c._id) }, student: { $in: learnerIds } }).lean(),
          User.find({ _id: { $in: learnerIds } }).select('name courses subjects classRoom').lean(),
        ])
      : [[], []];
    const learnerSubjects = {};
    for (const l of learners) learnerSubjects[String(l._id)] = new Set(await subjectIdsForStudent(l));

    // staff: how many students in each subject
    const counts = {};
    if (['admin', 'teacher'].includes(session.role)) {
      await Promise.all(
        subjects.map(async (s) => {
          counts[String(s._id)] = await User.countDocuments({ ...enrolledStudentsFilter([s]), active: { $ne: false } });
        })
      );
    }

    const today = todayISO();
    const rows = subjects.map((s) => {
      const cls = classes.find((c) => String(c._id) === String(s.classRoom));
      const linked = courses.filter((c) => c.subjects.some((x) => String(x) === String(s._id)));
      const main = linked.find((c) => c.main) || null;
      const describe = (c) => {
        const items = flatItems(c);
        const out = {
          _id: c._id,
          title: c.title,
          subtitle: c.subtitle,
          main: !!c.main,
          items: items.length,
          topics: (c.outline || []).length,
          hours: c.totalHours || (c.outline || []).reduce((a, t) => a + (t.hours || 0), 0),
          published: c.published,
        };
        if (learners.length) {
          out.learners = learners
            .filter((l) => learnerSubjects[String(l._id)]?.has(String(s._id)))
            .map((l) => {
              const p = progress.find((x) => String(x.course) === String(c._id) && String(x.student) === String(l._id));
              const done = p ? p.done.filter((d) => items.some((i) => String(i._id) === String(d.item))).length : 0;
              const topicIds = new Set((c.outline || []).map((t) => String(t._id)));
              const covered = p ? (p.covered || []).filter((x) => topicIds.has(String(x.topic))).length : 0;
              const entry = enrolmentOf(l, s._id);
              return {
                student: l._id,
                name: l.name,
                done,
                percent: items.length ? Math.round((done / items.length) * 100) : 0,
                covered,
                endDate: entry?.endDate || '',
                startDate: entry?.startDate || '',
                locked: isExpired(entry, today),
                lastAt: p?.lastAt || null,
              };
            });
        }
        return out;
      };
      return {
        subject: { _id: s._id, name: s.name, teacher: s.teacher?.name || '' },
        classRoom: { _id: cls?._id, name: cls?.name || '', programType: cls?.programType || 'academic' },
        main: main ? describe(main) : null,
        practice: linked.filter((c) => !c.main).map(describe),
        dates: main ? { start: main.startDate || '', end: main.endDate || '' } : null,
        students: counts[String(s._id)] ?? null,
      };
    });

    return ok({ heading: { key: heading.key, label: heading.label, newType: heading.newType }, rows });
  } catch (err) {
    return handleError(err);
  }
}

import { dbConnect } from '@/lib/db';
import { Subject, ClassRoom, Course, User } from '@/models';
import { requireSession } from '@/lib/auth';
import { getActorContext } from '@/lib/access';
import { ok, fail, handleError } from '@/lib/api';
import { OUTLINE_PROGRAMS, programLabel } from '@/lib/programs';
import { isId, cleanDate, mainCourseFor } from '@/lib/programCourses';
import { logActivity } from '@/lib/activity';

export const dynamic = 'force-dynamic';

/**
 * POST /api/programs/courses
 *   New course (admin): { type: 'exam_prep'|'short_term'|'acca', name, teacher, totalHours, startDate, endDate, description }
 *     → makes the batch, its subject (with the trainer) and the course page in one go.
 *   Course page for an existing subject (admin, or that subject's trainer): { subject }
 */
export async function POST(req) {
  try {
    const session = await requireSession(['admin', 'teacher']);
    await dbConnect();
    const b = await req.json();

    if (b.subject) {
      if (!isId(b.subject)) return fail('Subject not found', 404);
      const ctx = await getActorContext(session);
      if (session.role === 'teacher' && !ctx.subjectIds.includes(String(b.subject))) return fail('Only this subject’s trainer can set up its course page', 403);
      const c = await mainCourseFor(b.subject, { create: true, by: session.uid });
      if (!c) return fail('Subject not found', 404);
      return ok({ course: { _id: String(c._id) } }, { status: 201 });
    }

    if (session.role !== 'admin') return fail('Only the office can create new courses', 403);
    const type = OUTLINE_PROGRAMS.includes(b.type) ? b.type : null;
    if (!type) return fail('Choose where the course goes: Exam Preparations, Upskilling Courses or ACCA', 422);
    const name = String(b.name || '').trim().slice(0, 120);
    if (!name) return fail('Give the course a name', 422);
    let teacher = null;
    if (b.teacher) {
      if (!isId(b.teacher)) return fail('Choose the trainer', 422);
      teacher = await User.findOne({ _id: b.teacher, role: 'teacher' }).select('_id name').lean();
      if (!teacher) return fail('Trainer not found', 404);
    }
    const startDate = cleanDate(b.startDate);
    const endDate = cleanDate(b.endDate);
    if (startDate && endDate && endDate < startDate) return fail('The end date is before the start date', 422);
    if (await ClassRoom.exists({ name, programType: type })) return fail(`There is already a ${programLabel(type)} course called “${name}”`, 409);

    const cls = await ClassRoom.create({ name, programType: type, description: String(b.description || '').slice(0, 500) });
    let subject;
    try {
      subject = await Subject.create({ name, classRoom: cls._id, teacher: teacher?._id });
    } catch (e) {
      await ClassRoom.deleteOne({ _id: cls._id });
      throw e;
    }
    const course = await Course.create({
      title: name,
      program: type,
      main: true,
      subjects: [subject._id],
      totalHours: Math.max(0, Math.min(2000, Number(b.totalHours) || 0)),
      startDate,
      endDate,
      description: String(b.description || '').slice(0, 5000),
      units: [{ title: 'Module 1', items: [] }],
      outline: [],
      published: true,
      createdBy: session.uid,
    });
    await logActivity({ uid: session.uid, role: session.role, req, type: 'post', name, detail: `New ${programLabel(type)} course`, subject: subject._id }).catch(() => {});
    return ok({ course: { _id: String(course._id) }, subject: { _id: String(subject._id) }, classRoom: { _id: String(cls._id) } }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}

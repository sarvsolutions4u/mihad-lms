import { dbConnect } from '@/lib/db';
import { Subject, User } from '@/models';
import { requireSession } from '@/lib/auth';
import { getActorContext } from '@/lib/access';
import { enrolledStudentsFilter } from '@/lib/enrol';
import { ok, fail, handleError, todayISO } from '@/lib/api';
import { isId, enrolStudent, unenrolStudent, enrolmentOf, isExpired, cleanDate } from '@/lib/programCourses';

export const dynamic = 'force-dynamic';

async function subjectFor(session, id) {
  if (!isId(id)) return null;
  const subject = await Subject.findById(id).populate('classRoom', 'name programType').lean();
  if (!subject) return null;
  if (session.role === 'teacher') {
    const ctx = await getActorContext(session);
    if (!ctx.subjectIds.includes(String(subject._id))) return null;
  }
  return subject;
}

/** GET ?subject= — who is enrolled, with their dates (admin / the subject's trainer). */
export async function GET(req) {
  try {
    const session = await requireSession(['admin', 'teacher']);
    await dbConnect();
    const subject = await subjectFor(session, new URL(req.url).searchParams.get('subject'));
    if (!subject) return fail('Course not found', 404);
    const students = await User.find({ ...enrolledStudentsFilter([subject]) })
      .select('name email admissionNo classRoom courses active')
      .populate('classRoom', 'name')
      .sort('name')
      .lean();
    const today = todayISO();
    return ok({
      subject: { _id: subject._id, name: subject.name, classRoom: subject.classRoom },
      students: students.map((s) => {
        const e = enrolmentOf(s, subject._id);
        return {
          _id: s._id,
          name: s.name,
          email: s.email,
          admissionNo: s.admissionNo || '',
          classRoom: s.classRoom?.name || '',
          active: s.active !== false,
          startDate: e?.startDate || '',
          endDate: e?.endDate || '',
          totalHours: e?.totalHours || 0,
          locked: isExpired(e, today),
        };
      }),
    });
  } catch (err) {
    return handleError(err);
  }
}

/** POST — enrol students: { subject, students: [ids], startDate?, endDate?, totalHours? } (admin) */
export async function POST(req) {
  try {
    const session = await requireSession(['admin']);
    await dbConnect();
    const b = await req.json();
    const subject = await subjectFor(session, b.subject);
    if (!subject) return fail('Course not found', 404);
    const ids = [...new Set((Array.isArray(b.students) ? b.students : [b.students]).map(String))].filter(isId).slice(0, 300);
    if (!ids.length) return fail('Choose at least one student', 422);
    const startDate = cleanDate(b.startDate);
    const endDate = cleanDate(b.endDate);
    if (startDate && endDate && endDate < startDate) return fail('The end date is before the start date', 422);
    let done = 0;
    for (const id of ids) {
      const st = await enrolStudent(id, subject._id, {
        startDate: b.startDate !== undefined ? startDate : undefined,
        endDate: b.endDate !== undefined ? endDate : undefined,
        totalHours: b.totalHours,
      });
      if (st) done += 1;
    }
    return ok({ enrolled: done });
  } catch (err) {
    return handleError(err);
  }
}

/** PATCH — change one student's dates: { subject, student, startDate?, endDate?, totalHours? } (admin) */
export async function PATCH(req) {
  try {
    const session = await requireSession(['admin']);
    await dbConnect();
    const b = await req.json();
    const subject = await subjectFor(session, b.subject);
    if (!subject || !isId(b.student)) return fail('Not found', 404);
    const st = await User.findOne({ _id: b.student, role: 'student' }).select('courses subjects classRoom').lean();
    if (!st) return fail('Student not found', 404);
    const startDate = b.startDate !== undefined ? cleanDate(b.startDate) : enrolmentOf(st, subject._id)?.startDate || '';
    const endDate = b.endDate !== undefined ? cleanDate(b.endDate) : enrolmentOf(st, subject._id)?.endDate || '';
    if (startDate && endDate && endDate < startDate) return fail('The end date is before the start date', 422);
    await enrolStudent(b.student, subject._id, { startDate: b.startDate, endDate: b.endDate, totalHours: b.totalHours });
    return ok({ saved: true });
  } catch (err) {
    return handleError(err);
  }
}

/** DELETE — { subject, student } take a student out of the course (admin). Their records stay. */
export async function DELETE(req) {
  try {
    const session = await requireSession(['admin']);
    await dbConnect();
    const b = await req.json();
    const subject = await subjectFor(session, b.subject);
    if (!subject || !isId(b.student)) return fail('Not found', 404);
    await unenrolStudent(b.student, subject._id);
    return ok({ removed: true });
  } catch (err) {
    return handleError(err);
  }
}

import mongoose from 'mongoose';
import { dbConnect } from '@/lib/db';
import { Course, CourseUpload, CourseProgress, StoredFile } from '@/models';
import { requireSession } from '@/lib/auth';
import { ok, fail, handleError } from '@/lib/api';
import { logActivity } from '@/lib/activity';
import { courseContext, courseScope, canManage, flatItems } from '@/lib/courses';
import { courseLockFor } from '@/lib/programCourses';
import { findFile } from '@/lib/files';

export const dynamic = 'force-dynamic';

const MAX_PER_TASK = 3;

/** GET — task uploads: a student's own, or all of them for the course's trainers. ?status=submitted|reviewed */
export async function GET(req, { params }) {
  try {
    const { id } = await params;
    const session = await requireSession(['admin', 'teacher', 'student']);
    await dbConnect();
    if (!mongoose.Types.ObjectId.isValid(String(id))) return fail('Course not found', 404);
    const ctx = await courseContext(session);
    const course = await Course.findOne({ _id: id, ...courseScope(session, ctx) }).select('subjects createdBy').lean();
    if (!course) return fail('Course not found', 404);
    const filter = { course: course._id };
    if (session.role === 'student') filter.student = session.uid;
    else if (!canManage(session, ctx, course)) return fail('Course not found', 404);
    const st = new URL(req.url).searchParams.get('status');
    if (['submitted', 'reviewed'].includes(st)) filter.status = st;
    const uploads = await CourseUpload.find(filter)
      .sort({ status: 1, createdAt: -1 })
      .limit(300)
      .populate({ path: 'student', select: 'name admissionNo classRoom', populate: { path: 'classRoom', select: 'name' } })
      .populate('reviewedBy', 'name')
      .lean();
    return ok({ uploads });
  } catch (err) {
    return handleError(err);
  }
}

/** POST — a student hands in a task file { item, file: { url, name, size }, note } */
export async function POST(req, { params }) {
  try {
    const { id } = await params;
    const session = await requireSession(['student']);
    await dbConnect();
    if (!mongoose.Types.ObjectId.isValid(String(id))) return fail('Course not found', 404);
    const ctx = await courseContext(session);
    const course = await Course.findOne({ _id: id, ...courseScope(session, ctx) }).lean();
    if (!course) return fail('Course not found', 404);
    if ((await courseLockFor(session.uid, course, ctx)).locked) return fail('This course has ended for you', 403);
    const b = await req.json();
    const item = flatItems(course).find((i) => String(i._id) === String(b.item));
    if (!item || item.kind !== 'task') return fail('Task not found', 404);
    const m = String(b.file?.url || '').match(/^\/api\/files\/([a-f0-9]{32})$/);
    if (!m) return fail('Upload your file first', 422);
    const meta = (await StoredFile.findById(m[1]).lean()) || (await findFile(m[1]))?.doc?.metadata;
    if (!meta || String(meta.uploadedBy) !== String(session.uid)) return fail('File not found', 404);
    const count = await CourseUpload.countDocuments({ course: course._id, item: item._id, student: session.uid });
    if (count >= MAX_PER_TASK) return fail(`You can send up to ${MAX_PER_TASK} files for each task`, 429);
    const up = await CourseUpload.create({
      course: course._id,
      item: item._id,
      itemTitle: item.title,
      student: session.uid,
      file: { url: b.file.url, name: String(b.file.name || meta.name || 'file').slice(0, 180), size: Number(b.file.size) || meta.size || 0 },
      note: String(b.note || '').slice(0, 500),
    });
    const now = new Date();
    await CourseProgress.updateOne({ course: course._id, student: session.uid }, { $set: { lastItem: item._id, lastAt: now } }, { upsert: true });
    await CourseProgress.updateOne({ course: course._id, student: session.uid, 'done.item': { $ne: item._id } }, { $push: { done: { item: item._id, at: now } } });
    const subject = (course.subjects || []).map(String).find((s) => ctx.subjectIds.includes(s));
    await logActivity({ uid: session.uid, role: 'student', type: 'submit', name: `${course.title} — ${item.title}`, detail: 'Course task', subject, req });
    return ok({ upload: { _id: String(up._id) } }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}

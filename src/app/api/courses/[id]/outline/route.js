import mongoose from 'mongoose';
import { dbConnect } from '@/lib/db';
import { Course } from '@/models';
import { requireSession } from '@/lib/auth';
import { ok, fail, handleError } from '@/lib/api';
import { courseContext, courseScope, canManage } from '@/lib/courses';
import { courseStudentIds, setCovered } from '@/lib/programCourses';

export const dynamic = 'force-dynamic';

/**
 * POST /api/courses/<id>/outline — trainers / admin
 *   { topics: [topicId…], students: [studentId…] | 'all', covered: true|false }
 */
export async function POST(req, { params }) {
  try {
    const { id } = await params;
    const session = await requireSession(['admin', 'teacher']);
    await dbConnect();
    if (!mongoose.Types.ObjectId.isValid(String(id))) return fail('Course not found', 404);
    const ctx = await courseContext(session);
    const course = await Course.findOne({ _id: id, ...courseScope(session, ctx) }).select('subjects createdBy outline').lean();
    if (!course || !canManage(session, ctx, course)) return fail('Course not found', 404);
    const b = await req.json();
    const known = new Set((course.outline || []).map((t) => String(t._id)));
    const topics = [...new Set((Array.isArray(b.topics) ? b.topics : [b.topics]).map(String))].filter((t) => known.has(t));
    if (!topics.length) return fail('Choose a topic', 422);
    const allowed = await courseStudentIds(session, ctx, course);
    const students = b.students === 'all' ? allowed : (Array.isArray(b.students) ? b.students : [b.students]).map(String).filter((s) => allowed.includes(s));
    if (!students.length) return fail('No students to update', 422);
    await setCovered(course._id, topics, students, b.covered !== false, session.uid);
    return ok({ updated: students.length });
  } catch (err) {
    return handleError(err);
  }
}

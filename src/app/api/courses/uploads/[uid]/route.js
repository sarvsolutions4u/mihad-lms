import mongoose from 'mongoose';
import { dbConnect } from '@/lib/db';
import { Course, CourseUpload } from '@/models';
import { requireSession } from '@/lib/auth';
import { ok, fail, handleError } from '@/lib/api';
import { courseContext, canManage } from '@/lib/courses';

export const dynamic = 'force-dynamic';

/**
 * PATCH /api/courses/uploads/<id>
 *   trainer / admin: { rating 1–5 (optional), feedback } → checked
 *   student (own):   { seen: true }
 */
export async function PATCH(req, { params }) {
  try {
    const { uid } = await params;
    const session = await requireSession(['admin', 'teacher', 'student']);
    await dbConnect();
    if (!mongoose.Types.ObjectId.isValid(String(uid))) return fail('Task file not found', 404);
    const u = await CourseUpload.findById(uid).lean();
    if (!u) return fail('Task file not found', 404);
    const b = await req.json();

    if (session.role === 'student') {
      if (String(u.student) !== String(session.uid)) return fail('Task file not found', 404);
      await CourseUpload.updateOne({ _id: u._id }, { $set: { seen: true } });
      return ok({});
    }

    const ctx = await courseContext(session);
    const course = await Course.findById(u.course).select('subjects createdBy').lean();
    if (!course || !canManage(session, ctx, course)) return fail('Task file not found', 404);
    const feedback = String(b.feedback || '').trim().slice(0, 2000);
    const rating = b.rating ? Math.round(Number(b.rating)) : null;
    if (rating !== null && !(rating >= 1 && rating <= 5)) return fail('Give a rating from 1 to 5 stars', 422);
    if (!feedback && !rating) return fail('Write a short note or give stars', 422);
    await CourseUpload.updateOne(
      { _id: u._id },
      { $set: { feedback, ...(rating ? { rating } : {}), status: 'reviewed', reviewedBy: session.uid, reviewedAt: new Date(), seen: false } }
    );
    return ok({});
  } catch (err) {
    return handleError(err);
  }
}

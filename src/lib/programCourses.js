import mongoose from 'mongoose';
import { User, Subject, ClassRoom, Course, CourseProgress } from '@/models';
import { subjectIdsForStudent, enrolledStudentsFilter } from '@/lib/enrol';
import { todayISO } from '@/lib/api';
import { HEADINGS } from '@/lib/programs';

/**
 * Programme courses — Exam Preparation, Upskilling and ACCA
 * ----------------------------------------------------------
 * A course made with "New course" is one batch (ClassRoom, with its programme
 * type) + one subject (the trainer) + one main Course (modules and outline).
 * Students are enrolled into the subject; each enrolment can carry a start
 * date, an end date and the course hours (User.courses). After the end date
 * the course material locks for that student; admin can extend it.
 */

const oid = (v) => new mongoose.Types.ObjectId(String(v));
export const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const isoDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');

/** The enrolment entry (dates, hours, slots) a student has for a subject. */
export const enrolmentOf = (student, subjectId) => (student?.courses || []).find((c) => String(c.subject) === String(subjectId)) || null;
export const isExpired = (entry, today = todayISO()) => !!(entry?.endDate && entry.endDate < today);

/** programme type of each subject id → { [subjectId]: type } */
export async function programTypesOf(subjectIds) {
  const subs = await Subject.find({ _id: { $in: subjectIds.filter(isId) } }).select('classRoom').lean();
  const classes = await ClassRoom.find({ _id: { $in: subs.map((s) => s.classRoom) } }).select('programType').lean();
  const typeOfClass = Object.fromEntries(classes.map((c) => [String(c._id), c.programType || 'academic']));
  return Object.fromEntries(subs.map((s) => [String(s._id), typeOfClass[String(s.classRoom)] || 'academic']));
}

/** Which of the four headings a person has (staff: admin all; trainer by their subjects). */
export async function headingsFor(session, ctx) {
  if (session.role === 'admin') return HEADINGS.map((h) => h.key);
  const types = Object.values(await programTypesOf(ctx.subjectIds));
  const keys = HEADINGS.filter((h) => types.some((t) => h.types.includes(t))).map((h) => h.key);
  return keys;
}

/**
 * Is this course locked for the student? Locked when every subject through
 * which the student has the course has an enrolment that ended.
 */
export async function courseLockFor(studentId, course, ctx) {
  const relevant = (course.subjects || []).map((s) => String(s._id || s)).filter((s) => ctx.subjectIds.includes(s));
  if (!relevant.length) return { locked: false };
  const me = await User.findById(studentId).select('courses').lean();
  const today = todayISO();
  const entries = relevant.map((s) => enrolmentOf(me, s));
  const locked = entries.every((e) => isExpired(e, today));
  const ends = entries.map((e) => e?.endDate).filter(Boolean).sort();
  return { locked, endDate: ends.at(-1) || '' };
}

/** Enrol a student into a subject (keeps their other subjects; adds or updates the dates). */
export async function enrolStudent(studentId, subjectId, { startDate, endDate, totalHours } = {}) {
  const st = await User.findOne({ _id: studentId, role: 'student' });
  if (!st) return null;
  // "no subjects picked" means every subject of the student's own batch: write those out first,
  // so adding this course does not take the batch subjects away
  if (!st.subjects.length && st.classRoom) st.subjects = (await subjectIdsForStudent(st)).map(oid);
  if (!st.subjects.some((s) => String(s) === String(subjectId))) st.subjects.push(oid(subjectId));
  let entry = st.courses.find((c) => String(c.subject) === String(subjectId));
  if (!entry) {
    st.courses.push({ subject: oid(subjectId), totalHours: 0, startDate: '', endDate: '', slots: [] });
    entry = st.courses.at(-1);
  }
  if (startDate !== undefined) entry.startDate = isoDate(startDate);
  if (endDate !== undefined) entry.endDate = isoDate(endDate);
  if (totalHours !== undefined && totalHours !== '' && totalHours !== null) entry.totalHours = Math.max(0, Math.min(2000, Number(totalHours) || 0));
  await st.save();
  return st;
}

/** Take a student out of a subject (their attendance and progress stay on record). */
export async function unenrolStudent(studentId, subjectId) {
  const st = await User.findOne({ _id: studentId, role: 'student' });
  if (!st) return null;
  if (!st.subjects.length && st.classRoom) st.subjects = (await subjectIdsForStudent(st)).map(oid);
  st.subjects = st.subjects.filter((s) => String(s) !== String(subjectId));
  st.courses = st.courses.filter((c) => String(c.subject) !== String(subjectId));
  await st.save();
  return st;
}

/** The main course of a subject (create it when asked). */
export async function mainCourseFor(subjectId, { create = false, by } = {}) {
  let c = await Course.findOne({ subjects: subjectId, main: true });
  if (c || !create) return c;
  const subject = await Subject.findById(subjectId).populate('classRoom', 'name programType').lean();
  if (!subject) return null;
  c = await Course.create({
    title: subject.name,
    program: subject.classRoom?.programType || '',
    main: true,
    subjects: [subject._id],
    description: '',
    units: [{ title: 'Module 1', items: [] }],
    outline: [],
    createdBy: by,
  });
  return c;
}

/** Clean the outline the editor sends. Linked activities must exist in the course. */
export function cleanOutline(outline, units) {
  const itemIds = new Set((units || []).flatMap((u) => (u.items || []).map((i) => String(i._id))));
  return (Array.isArray(outline) ? outline : []).slice(0, 80).map((t) => ({
    _id: isId(t._id) ? oid(t._id) : undefined,
    title: String(t.title || '').trim().slice(0, 200) || 'Untitled topic',
    hours: Math.max(0, Math.min(500, Number(t.hours) || 0)),
    notes: String(t.notes || '').slice(0, 2000),
    items: (Array.isArray(t.items) ? t.items : []).map(String).filter((x) => itemIds.has(x)).slice(0, 30).map(oid),
  }));
}

export const cleanDate = isoDate;

/** The students a trainer may tick topics for in this course. */
export async function courseStudentIds(session, ctx, course) {
  const subjectIds = session.role === 'admin' ? course.subjects.map(String) : course.subjects.map(String).filter((s) => ctx.subjectIds.includes(s));
  const subjects = await Subject.find({ _id: { $in: subjectIds } }).select('classRoom').lean();
  if (!subjects.length) return [];
  return (await User.find({ ...enrolledStudentsFilter(subjects), active: { $ne: false } }).select('_id').lean()).map((s) => String(s._id));
}

/** Tick (or untick) outline topics as covered for some students. */
export async function setCovered(courseId, topicIds, studentIds, covered, by) {
  const topics = topicIds.map((t) => oid(t));
  const now = new Date();
  for (const sid of studentIds) {
    const filter = { course: courseId, student: sid };
    await CourseProgress.updateOne(filter, { $pull: { covered: { topic: { $in: topics } } } }, { upsert: true });
    if (covered) await CourseProgress.updateOne(filter, { $push: { covered: { $each: topics.map((topic) => ({ topic, at: now, by })) } } });
  }
}



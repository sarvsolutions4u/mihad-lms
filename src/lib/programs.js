/** Shared by pages: programme types, session kinds and weekdays. */

export const PROGRAMS = [
  { value: 'academic', label: 'Academic', hint: 'School subjects (CBSE, IGCSE, NIOS, GED…) — topics planned ahead on a fixed schedule' },
  { value: 'exam_prep', label: 'Exam Preparation', hint: 'Exam-focused batches — a course outline, tests, parents can follow progress' },
  { value: 'short_term', label: 'Short-term upskilling', hint: 'Courses by hours with day/time slots — a course outline, topics ticked after each class' },
  { value: 'acca', label: 'ACCA', hint: 'ACCA papers by hours with day/time slots — a course outline per paper' },
  { value: 'university', label: 'University & Diploma', hint: 'Planned topics; a one-to-one absence moves the schedule forward' },
];
export const programLabel = (v) => PROGRAMS.find((p) => p.value === v)?.label || 'Academic';
export const programTone = (v) => ({ academic: 'slate', exam_prep: 'blue', short_term: 'gold', acca: 'green', university: 'maroon' }[v] || 'slate');

/**
 * The four main headings of the portal. Each student sees only the headings
 * they are enrolled in. University & Diploma sits under Academics.
 */
export const HEADINGS = [
  { key: 'academics', label: 'Academics', icon: 'school', types: ['academic', 'university'], newType: null, blurb: 'School subjects and tuition batches.' },
  { key: 'exam-prep', label: 'Exam Preparations', icon: 'target', types: ['exam_prep'], newType: 'exam_prep', blurb: 'Exam-focused batches with a course outline and practice material.' },
  { key: 'upskilling', label: 'Upskilling Courses', icon: 'rocket', types: ['short_term'], newType: 'short_term', blurb: 'Short courses: your practice guide between classes.' },
  { key: 'acca', label: 'ACCA', icon: 'award', types: ['acca'], newType: 'acca', blurb: 'ACCA coaching, one course per paper.' },
];
export const headingOf = (type) => HEADINGS.find((h) => h.types.includes(type || 'academic')) || HEADINGS[0];
export const headingByKey = (key) => HEADINGS.find((h) => h.key === key);

/** Parents can follow these programmes (academic tuition and exam preparation). */
export const PARENT_PROGRAMS = ['academic', 'university', 'exam_prep'];
export const parentsSee = (type) => PARENT_PROGRAMS.includes(type || 'academic');
/** These programmes follow a course outline instead of the dated academic plan. */
export const OUTLINE_PROGRAMS = ['exam_prep', 'short_term', 'acca'];
export const usesOutline = (type) => OUTLINE_PROGRAMS.includes(type);
/** Courses by hours, with each student's weekly day/time slots. */
export const HOUR_PROGRAMS = ['short_term', 'acca'];
export const byHours = (type) => HOUR_PROGRAMS.includes(type);
/** One-to-one classes: when the only student is absent, the schedule moves forward. */
export const oneToOne = (type) => ['short_term', 'acca', 'university'].includes(type);

export const KINDS = [
  { value: 'class', label: 'Class', hint: 'Topic to be taught', tone: 'maroon' },
  { value: 'work', label: 'Work', hint: 'What students will do', tone: 'gold' },
  { value: 'test', label: 'Test', hint: 'Topics in the test', tone: 'red' },
  { value: 'revision', label: 'Revision', hint: 'What will be revised', tone: 'green' },
  { value: 'holiday', label: 'No class', hint: 'Holiday / no session', tone: 'slate' },
];
export const kindOf = (v) => KINDS.find((k) => k.value === v) || KINDS[0];

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_INDEX = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };

export function addDaysISO(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const weekdayOf = (iso) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(`${iso}T00:00:00Z`).getUTCDay()];

/** Dates between from..to (inclusive) on the chosen weekdays (max 400). */
export function datesOnDays(from, to, days) {
  const out = [];
  if (!from || !to || !days.length) return out;
  for (let d = from, i = 0; d <= to && i < 400; d = addDaysISO(d, 1), i += 1) if (days.includes(weekdayOf(d))) out.push(d);
  return out;
}

export const fmtTime = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
export const fmtRange = (a, b) => (a ? `${fmtTime(a)}${b ? `–${fmtTime(b)}` : ''}` : '');

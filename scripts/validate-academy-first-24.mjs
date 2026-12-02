import fs from "node:fs";

const file = new URL("../data/specialist-course-catalogue-200.json", import.meta.url);
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const first24 = data.courses.filter(course => Number(course.number) >= 1 && Number(course.number) <= 6);
assert(first24.length === 24, "Expected six replacement courses in each of four disciplines");
const counts = { bu: 0, ts: 0, ms: 0, la: 0 };
const ids = new Set();
for (const course of first24) {
  assert(!ids.has(course.id), `Duplicate course ID: ${course.id}`);
  ids.add(course.id);
  counts[course.discipline_code]++;
  assert(course.status === "locked_pending_internal_review", `${course.id} must remain locked pending review`);
  assert(course.checkout_enabled === false, `${course.id} checkout must remain disabled`);
  assert(course.title?.trim() && course.objective?.trim(), `${course.id} needs a title and objective`);
}
assert(Object.values(counts).every(count => count === 6), "Expected six replacement courses in each discipline");
console.log(JSON.stringify({ ok: true, replacementCourses: first24.length, counts }, null, 2));

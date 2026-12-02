import fs from "node:fs";

const file = new URL("../data/specialist-course-catalogue-200.json", import.meta.url);
const catalogue = JSON.parse(fs.readFileSync(file, "utf8"));
const courses = catalogue.courses ?? [];
const disciplines = ["bu", "ts", "ms", "la"];
const failures = [];
const add = (ok, message) => { if (!ok) failures.push(message); };

add(courses.length === 200, `Expected 200 catalogue entries; found ${courses.length}`);
add(new Set(courses.map(c => c.id)).size === 200, "Course IDs are not unique");
for (const code of disciplines) {
  const group = courses.filter(c => c.discipline_code === code);
  add(group.length === 50, `${code}: expected 50 entries; found ${group.length}`);
  add(group.every(c => c.status === "locked_pending_internal_review"), `${code}: a course is not locked pending review`);
  add(group.every(c => c.checkout_enabled === false), `${code}: a course checkout is enabled`);
  add(group.every(c => c.title?.trim() && c.objective?.trim()), `${code}: missing title or objective`);
}
add(courses.every(c => c.price_type === "one_off" && c.price_gbp === 9.99), "Course price metadata is inconsistent");

console.log(JSON.stringify({ ok: failures.length === 0, total: courses.length, failures }, null, 2));
if (failures.length) process.exit(1);

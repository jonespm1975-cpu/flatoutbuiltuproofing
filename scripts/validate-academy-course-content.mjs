#!/usr/bin/env node
/**
 * Release gate for the 176 specialist-course source packs.
 * This is a structural/editorial screen, not competent technical approval.
 * Run from the repository root: node scripts/validate-academy-course-content.mjs
 */
import fs from "node:fs";

const files = [
  "course-production/remaining-176/bu-courses-07-to-50.json",
  "course-production/remaining-176/ts-courses-07-to-50.json",
  "course-production/remaining-176/ms-courses-07-to-50.json",
  "course-production/remaining-176/la-courses-07-to-50.json"
];
const failures = [];
const allIds = new Set();
const globalQuestionStems = new Map();
const normalise = value => String(value ?? "").toLowerCase()
  .replace(/https?:\/\/\S+/g, " ")
  .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
const duplicateRatio = values => {
  const clean = values.map(normalise).filter(Boolean);
  return clean.length ? 1 - new Set(clean).size / clean.length : 1;
};
const fail = (id, message) => failures.push(`${id}: ${message}`);

let total = 0;
for (const file of files) {
  if (!fs.existsSync(file)) {
    failures.push(`Missing source pack: ${file}`);
    continue;
  }
  let pack;
  try { pack = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (error) { failures.push(`${file}: invalid JSON (${error.message})`); continue; }
  if (!Array.isArray(pack.courses)) {
    failures.push(`${file}: courses must be an array`);
    continue;
  }
  for (const course of pack.courses) {
    total++;
    const id = course.id || "(missing id)";
    if (!course.id || allIds.has(course.id)) fail(id, "missing or duplicate course ID");
    allIds.add(course.id);
    if (!course.title || !course.objective || course.objective.trim().length < 80)
      fail(id, "title or measurable learning objective missing/too short");
    if (!Array.isArray(course.sections) || course.sections.length !== 4) {
      fail(id, "must contain exactly four learning sections");
    } else {
      const headings = course.sections.map(s => s.heading);
      const bodies = course.sections.map(s => s.body);
      if (new Set(headings.map(normalise)).size !== 4)
        fail(id, "section headings must be distinct");
      if (headings.some(x => !x) || bodies.some(x => !x || x.trim().length < 350))
        fail(id, "each section needs a heading and at least 350 characters of substantive teaching");
      if (duplicateRatio(bodies) > 0.05) fail(id, "lesson sections repeat substantially");
      if (bodies.some(b => /\b(lorem ipsum|insert content|coming soon|course title here)\b/i.test(b)))
        fail(id, "placeholder text found");
    }
    if (!course.exercise || course.exercise.trim().length < 120 ||
        !course.exercise_model || course.exercise_model.trim().length < 120)
      fail(id, "exercise and model response must both be substantive");
    if (!course.worked_example?.scenario || !course.worked_example?.reasoning ||
        !course.worked_example?.conclusion)
      fail(id, "worked example must include scenario, reasoning and conclusion");
    if (!Array.isArray(course.assessment) || course.assessment.length !== 5) {
      fail(id, "must contain exactly five assessment questions");
    } else {
      const questions = course.assessment.map(q => q.question);
      if (questions.some(q => !q || q.trim().length < 25))
        fail(id, "question stem missing or too short");
      if (duplicateRatio(questions) > 0)
        fail(id, "assessment question stems are duplicated within course");
      const correctPositions = new Set();
      for (const [index, q] of course.assessment.entries()) {
        // Remove course-specific names and IDs so template reuse across courses is detected.
        const signature = normalise(q.question)
          .replace(normalise(course.title), " ")
          .replace(normalise(id), " ")
          .replace(/\b(built up roofing|tile slate|metal sheet|liquid applied roofing systems)\b/g, " ")
          .replace(/\s+/g, " ").trim();
        if (signature) {
          const previous = globalQuestionStems.get(signature);
          if (previous) fail(id, `question ${index + 1}: generic stem template reused from ${previous}`);
          else globalQuestionStems.set(signature, id);
        }
        if (!Array.isArray(q.options) || q.options.length !== 4 ||
            new Set(q.options.map(normalise)).size !== 4)
          fail(id, `question ${index + 1}: requires four distinct answer options`);
        if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct > 3)
          fail(id, `question ${index + 1}: invalid correct-answer index`);
        else correctPositions.add(q.correct);
        if (!q.rationale || q.rationale.trim().length < 60)
          fail(id, `question ${index + 1}: rationale too short`);
      }
      if (correctPositions.size < 2)
        fail(id, "correct answers are concentrated in one option position; rebalance and verify the key");
    }
    if (!course.diagram?.kind || !course.diagram?.title ||
        !Array.isArray(course.diagram.labels) || course.diagram.labels.length < 3 ||
        !course.diagram.caption)
      fail(id, "visual specification is incomplete");
    if (course.nfrc_dependent !== false || course.release_locked !== true ||
        course.checkout_enabled !== false)
      fail(id, "release controls must remain non-NFRC-dependent, locked and checkout-disabled");
  }
}
if (total !== 176) failures.push(`Expected 176 courses across source packs; found ${total}`);

console.log(`Checked ${total} courses across ${files.length} source packs.`);
console.log(`Distinct normalized question templates: ${globalQuestionStems.size}`);
console.log(`Blocking failures: ${failures.length}`);
for (const issue of failures) console.error(`FAIL  ${issue}`);
if (failures.length) {
  console.error("RELEASE HOLD: source content has not passed the automated quality gate.");
  process.exit(1);
}
console.log("Structural/editorial gate passed. Competent technical review and end-to-end tests are still mandatory.");

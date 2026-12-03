import { supabase } from './auth.js';

const catalog = {
  'beginner-training-course': { title: 'Beginner Training Course — Roof Inspection and Planning', area: 'Built-Up Roofing', duration: 'Free introductory lesson' },
  'bu-01': { title: 'Built-up membrane systems and specification', area: 'Built-Up Roofing', duration: 'Specialist course' },
  'bu-02': { title: 'Decks, substrates and moisture investigation', area: 'Built-Up Roofing', duration: 'Specialist course' },
  'bu-03': { title: 'Tapered insulation and falls planning', area: 'Built-Up Roofing', duration: 'Specialist course' },
  'bu-04': { title: 'Vapour control, insulation and interfaces', area: 'Built-Up Roofing', duration: 'Specialist course' },
  'bu-05': { title: 'Outlets, upstands and flashing review', area: 'Built-Up Roofing', duration: 'Specialist course' },
  'bu-06': { title: 'Quality, hot-work awareness and handover', area: 'Built-Up Roofing', duration: 'Specialist course' },
  'ts-01': { title: 'Roof geometry, pitch and setting-out', area: 'Tile & Slate', duration: 'Specialist course' },
  'ts-02': { title: 'Underlays, ventilation and battens', area: 'Tile & Slate', duration: 'Specialist course' },
  'ts-03': { title: 'Tile and slate systems, fixing design', area: 'Tile & Slate', duration: 'Specialist course' },
  'ts-04': { title: 'Ridges, hips, valleys and flashings', area: 'Tile & Slate', duration: 'Specialist course' },
  'ts-05': { title: 'Roof openings, abutments and weatherproof interfaces', area: 'Tile & Slate', duration: 'Specialist course' },
  'ts-06': { title: 'Inspection, maintenance and safe handover', area: 'Tile & Slate', duration: 'Specialist course' },
  'ms-01': { title: 'Sheet profiles and system selection', area: 'Metal & Sheet', duration: 'Specialist course' },
  'ms-02': { title: 'Supports, fixing schedules and standing seams', area: 'Metal & Sheet', duration: 'Specialist course' },
  'ms-03': { title: 'Weatherproofing, seals and interfaces', area: 'Metal & Sheet', duration: 'Specialist course' },
  'ms-04': { title: 'Insulation, condensation and thermal design', area: 'Metal & Sheet', duration: 'Specialist course' },
  'ms-05': { title: 'Handling, fragile surfaces and safe installation awareness', area: 'Metal & Sheet', duration: 'Specialist course' },
  'ms-06': { title: 'Inspection, coatings and maintenance', area: 'Metal & Sheet', duration: 'Specialist course' },
  'la-01': { title: 'Liquid system selection and design', area: 'Liquid Applied', duration: 'Specialist course' },
  'la-02': { title: 'Substrate assessment and preparation acceptance', area: 'Liquid Applied', duration: 'Specialist course' },
  'la-03': { title: 'Primers, adhesion and material compatibility', area: 'Liquid Applied', duration: 'Specialist course' },
  'la-04': { title: 'Reinforcement and junction detailing', area: 'Liquid Applied', duration: 'Specialist course' },
  'la-05': { title: 'Application conditions, coverage and cure review', area: 'Liquid Applied', duration: 'Specialist course' },
  'la-06': { title: 'Inspection, curing, maintenance and handover', area: 'Liquid Applied', duration: 'Specialist course' }
};

const root = document.querySelector('#roofingLibrary');
if (root) initialise();

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function courseInfo(id) {
  return catalog[id] || { title: id.replaceAll('-', ' '), area: 'Specialist learning', duration: 'Purchased course' };
}
async function initialise() {
  const status = root.querySelector('[data-library-status]');
  const owned = root.querySelector('[data-owned]');
  const progressList = root.querySelector('[data-progress]');
  const certificates = root.querySelector('[data-certificates]');
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) throw new Error('Sign in to see your personal course library.');
    const userId = sessionData.session.user.id;
    const [accessResult, receiptResponse, progressResult, certificateResult] = await Promise.all([
      supabase.from('course_access').select('course_id,stripe_checkout_session_id,created_at').eq('user_id', userId).like('stripe_checkout_session_id', 'cs_live_%'),
      fetch('https://fhyhshakmvqwzdyannec.supabase.co/functions/v1/my-purchase-confirmations', {
        headers: { Authorization: 'Bearer ' + sessionData.session.access_token, apikey: 'sb_publishable_U5QORbnSzGR4j1_8hrmCGg_GOeQ5jwu' },
        cache: 'no-store'
      }),
      supabase.from('course_lesson_progress').select('course_id,lesson_key,lesson_title,completed_at').eq('user_id', userId).order('completed_at', { ascending: false }),
      supabase.from('course_certificates').select('course_id,certificate_code,issued_at,assessment_score').eq('user_id', userId).order('issued_at', { ascending: false })
    ]);
    if (accessResult.error) throw new Error('Your owned courses could not be loaded. Please try again.');
    if (!receiptResponse.ok) throw new Error('Your purchase records could not be checked. Please refresh.');
    const receiptData = await receiptResponse.json();
    const liveReceipts = (receiptData.records || []).filter(r => r.terms_version !== 'sandbox-test' && String(r.stripe_checkout_session_id || '').startsWith('cs_live_'));
    const receiptIds = new Set(liveReceipts.map(r => r.course_id));
    const courseIds = [...new Set([...(accessResult.data || []).map(r => r.course_id), ...receiptIds])];
    const receiptByCourse = new Map(liveReceipts.map(r => [r.course_id, r]));
    const progress = progressResult.error ? [] : (progressResult.data || []);
    const certs = certificateResult.error ? [] : (certificateResult.data || []);
    const completedByCourse = new Map();
    for (const item of progress) {
      if (!completedByCourse.has(item.course_id)) completedByCourse.set(item.course_id, []);
      completedByCourse.get(item.course_id).push(item);
    }
    root.querySelector('[data-owned-count]').textContent = String(courseIds.length);
    root.querySelector('[data-completed-count]').textContent = String(progress.length);
    root.querySelector('[data-certificate-count]').textContent = String(certs.length);
    owned.replaceChildren();
    if (!courseIds.length) {
      owned.append(node('p', 'library-empty', 'Your purchased courses will appear here automatically after Stripe verifies your payment.'));
    } else {
      for (const id of courseIds) {
        const info = courseInfo(id);
        const card = node('article', 'library-course');
        const top = node('div', 'library-course-top');
        top.append(node('span', 'library-tag', info.area), node('span', 'library-owned', 'OWNED'));
        card.append(top, node('h3', '', info.title), node('p', 'library-meta', info.duration));
        const courseProgress = completedByCourse.get(id) || [];
        const list = node('ul', 'library-completed-list');
        for (const item of courseProgress) list.append(node('li', '', item.lesson_title + ' · ' + new Date(item.completed_at).toLocaleDateString('en-GB')));
        if (courseProgress.length) card.append(node('p', 'library-progress-title', 'Completed lessons'), list);
        else card.append(node('p', 'library-meta', 'No lessons marked complete yet.'));
        const form = node('form', 'library-progress-form');
        const lessonInput = node('input', 'library-lesson-input');
        lessonInput.type = 'text';
        lessonInput.name = 'lesson_title';
        lessonInput.maxLength = 180;
        lessonInput.required = true;
        lessonInput.placeholder = 'Lesson or chapter completed';
        lessonInput.setAttribute('aria-label', 'Lesson or chapter completed');
        const mark = node('button', 'library-mark-button', 'Add completed lesson');
        mark.type = 'submit';
        form.append(lessonInput, mark);
        const feedback = node('p', 'library-meta');
        feedback.setAttribute('role', 'status');
        form.addEventListener('submit', async event => {
          event.preventDefault();
          const title = lessonInput.value.trim();
          if (!title) return;
          mark.disabled = true;
          feedback.textContent = 'Saving your progress…';
          const { error } = await supabase.from('course_lesson_progress').upsert({
            user_id: userId, course_id: id,
            lesson_key: title.toLocaleLowerCase('en-GB').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100),
            lesson_title: title
          }, { onConflict: 'user_id,course_id,lesson_key' });
          if (error) {
            feedback.textContent = 'Could not save progress. Please try again.';
            mark.disabled = false;
          } else {
            feedback.textContent = 'Progress saved.';
            location.reload();
          }
        });
        card.append(form, feedback);
        if (id === 'beginner-training-course') {
          const link = node('a', 'library-link', 'Open your course');
          link.href = 'members.html#paidContent';
          card.append(link);
        } else {
          const link = node('a', 'library-link', 'Open course reader');
          link.href = 'specialist-learning.html';
          card.append(link);
        }
        owned.append(card);
      }
    }
    progressList.replaceChildren();
    if (progressResult.error) progressList.append(node('p', 'library-empty', 'Lesson progress tracking will be available when the dashboard database update is installed.'));
    else if (!progress.length) progressList.append(node('p', 'library-empty', 'Completed lessons will appear here as you record your progress in your owned courses.'));
    else for (const item of progress.slice(0, 12)) progressList.append(node('p', 'library-progress-row', item.lesson_title + ' · ' + courseInfo(item.course_id).title));
    certificates.replaceChildren();
    if (certificateResult.error) certificates.append(node('p', 'library-empty', 'Certificate records will appear here when certificate issuing is enabled.'));
    else if (!certs.length) certificates.append(node('p', 'library-empty', 'No certificates have been issued to this account yet. Certificates will appear here after an eligible assessment and verified issue.'));
    else for (const cert of certs) {
      const card = node('article', 'library-certificate');
      card.append(node('strong', '', courseInfo(cert.course_id).title), node('p', 'library-meta', 'Certificate ' + cert.certificate_code + ' · Issued ' + new Date(cert.issued_at).toLocaleDateString('en-GB')));
      if (cert.assessment_score !== null) card.append(node('p', 'library-meta', 'Assessment score: ' + cert.assessment_score + '%'));
      certificates.append(card);
    }
    status.textContent = 'Your personal roofing library is up to date.';
  } catch (error) {
    status.textContent = error.message || 'Your library is temporarily unavailable.';
  }
}

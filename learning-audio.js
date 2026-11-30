/* Free, on-device narration for public learning pages. No paid audio service, recording, network request or account change. */
(() => {
  'use strict';
  const path = location.pathname.split('/').pop().replace(/\.html$/i, '') || 'index';
  const freeLearningPages = new Set([
    'index','built-up-roofing','tile-slate-roofing','metal-sheet-roofing',
    'liquid-applied-roofing','free-hub','introduction','inspection-and-preparation',
    'tape-measure','health-safety','tool-safety','cscs','tapered-insulation',
    'tapered-falls-practice','tapered-video-academy','tapered-animated-lessons',
    'new-to-flat-roofing','roofing-connect'
  ]);
  if (!freeLearningPages.has(path)) return;

  const main = document.querySelector('main');
  if (!main) return;
  // Never add narration to a page whose primary content is protected or signed-in.
  if (document.querySelector('#paidContent, #app, [type="password"], [data-paid-page="true"]')) return;

  const panel = document.createElement('details');
  panel.className = 'fobur-audio';
  panel.dataset.noNarration = 'true';
  panel.innerHTML = `
    <summary>🔊 Free audio learning</summary>
    <p class="fobur-audio-intro">Listen to the visible free learning material using a voice already available on your device. No subscription or audio download is needed.</p>
    <div class="fobur-audio-controls">
      <button type="button" data-action="listen">▶ Listen</button>
      <button type="button" data-action="pause" disabled>Ⅱ Pause</button>
      <button type="button" data-action="resume" disabled>▶ Resume</button>
      <button type="button" data-action="stop" disabled>■ Stop</button>
      <label>Speed
        <select aria-label="Narration speed">
          <option value="0.8">Slow</option>
          <option value="1" selected>Normal</option>
          <option value="1.2">Fast</option>
        </select>
      </label>
      <label>Voice
        <select data-voice aria-label="British English voice">
          <option value="">Automatic British English</option>
        </select>
      </label>
    </div>
    <p class="fobur-audio-status" role="status" aria-live="polite">Ready — press Listen when you are ready.</p>`;
  panel.style.cssText = 'margin:16px 0 22px;padding:16px;border:1px solid #d5ab52;border-radius:13px;background:linear-gradient(145deg,#292012,#101010);color:#f5eddd';
  const summary = panel.querySelector('summary');
  summary.style.cssText = 'color:#f3cd78;font-weight:800;cursor:pointer;font-size:1.05rem';
  const controls = panel.querySelector('.fobur-audio-controls');
  controls.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:9px;margin:12px 0';
  controls.querySelectorAll('button').forEach(button => {
    button.style.cssText = 'background:#17130b;color:#ffdc8c;border:1px solid #b99143;border-radius:8px;padding:10px 13px;font:inherit;font-weight:700;cursor:pointer';
  });
  controls.querySelectorAll('label').forEach(label => {
    label.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:#e8d8b4';
  });
  controls.querySelectorAll('select').forEach(select => {
    select.style.cssText = 'background:#171717;color:#fff;border:1px solid #947333;border-radius:7px;padding:8px;max-width:100%';
  });
  main.prepend(panel);

  const status = panel.querySelector('.fobur-audio-status');
  const voiceSelect = panel.querySelector('[data-voice]');
  const speedSelect = panel.querySelector('select[aria-label="Narration speed"]');
  const buttons = Object.fromEntries([...panel.querySelectorAll('[data-action]')].map(b => [b.dataset.action,b]));
  const synth = window.speechSynthesis;
  let voices = [];
  let chunks = [];
  let chunkIndex = 0;
  let runId = 0;
  let active = false;

  if (!synth || !('SpeechSynthesisUtterance' in window)) {
    status.textContent = 'Audio narration is not supported by this browser. Try the latest Safari or Chrome.';
    buttons.listen.disabled = true;
    return;
  }

  function loadVoices() {
    voices = synth.getVoices().filter(v => /^en-GB$/i.test(v.lang));
    const previous = voiceSelect.value;
    voiceSelect.replaceChildren(new Option('Automatic British English',''));
    voices.forEach((voice, i) => voiceSelect.add(new Option(voice.name + ' · ' + voice.lang, String(i))));
    if (previous && Number(previous) < voices.length) voiceSelect.value = previous;
    if (!voices.length) status.textContent = 'Waiting for a British English voice from your device. Automatic voice will be used if none is listed.';
  }
  loadVoices();
  if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', loadVoices);
  else window.addEventListener('load', loadVoices, {once:true});

  function setState(state) {
    buttons.listen.disabled = state === 'playing' || state === 'paused';
    buttons.pause.disabled = state !== 'playing';
    buttons.resume.disabled = state !== 'paused';
    buttons.stop.disabled = state === 'ready';
  }
  function getLessonText() {
    const copy = main.cloneNode(true);
    copy.querySelectorAll('.fobur-audio, nav, script, style, video, audio, button, form, svg, figure, .academy-topnav, .fobur-depth, [aria-hidden="true"], #paidContent, #app, .paid-content, [data-paid-content], .course-paywall').forEach(el => el.remove());
    copy.querySelectorAll('details:not([open])').forEach(el => el.remove());
    copy.querySelectorAll('a').forEach(a => a.replaceWith(document.createTextNode(a.textContent || '')));
    return (copy.innerText || copy.textContent || '')
      .replace(/\u00a0/g,' ')
      .replace(/[ \t]+/g,' ')
      .replace(/\n\s*\n\s*\n+/g,'\n\n')
      .trim()
      .slice(0, 24000);
  }
  function makeChunks(text) {
    const paragraphs = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const result = [];
    let current = '';
    for (const paragraph of paragraphs) {
      const parts = paragraph.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [paragraph];
      for (const part of parts) {
        const sentence = part.trim();
        if (!sentence) continue;
        if ((current + ' ' + sentence).trim().length > 220) {
          if (current) result.push(current);
          current = sentence;
        } else current = (current + ' ' + sentence).trim();
      }
      if (current) { result.push(current); current = ''; }
    }
    if (current) result.push(current);
    return result;
  }
  function selectedVoice() {
    const i = voiceSelect.value;
    return i !== '' ? voices[Number(i)] || null : voices.find(v => /natural|enhanced|premium/i.test(v.name)) || voices[0] || null;
  }
  function speakNext(id) {
    if (id !== runId || !active) return;
    if (chunkIndex >= chunks.length) {
      active = false; setState('ready'); status.textContent = 'Finished — you have reached the end of the free learning material.';
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunks[chunkIndex++]);
    const voice = selectedVoice();
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang || 'en-GB'; }
    else utterance.lang = 'en-GB';
    utterance.rate = Number(speedSelect.value);
    utterance.onend = () => speakNext(id);
    utterance.onerror = event => {
      if (id !== runId) return;
      active = false; setState('ready');
      status.textContent = event.error === 'canceled' || event.error === 'interrupted' ? 'Stopped.' : 'The device voice could not continue. Press Listen to try again.';
    };
    synth.speak(utterance);
  }
  buttons.listen.addEventListener('click', () => {
    const text = getLessonText();
    if (!text) { status.textContent = 'There is no visible lesson text to read on this page.'; return; }
    runId++; synth.cancel(); chunks = makeChunks(text); chunkIndex = 0; active = true;
    setState('playing');
    status.textContent = voices.length ? 'British English narration playing.' : 'Narration playing with your device’s default voice.';
    speakNext(runId);
  });
  buttons.pause.addEventListener('click', () => {
    if (active && !synth.paused) { synth.pause(); setState('paused'); status.textContent = 'Paused.'; }
  });
  buttons.resume.addEventListener('click', () => {
    if (active && synth.paused) { synth.resume(); setState('playing'); status.textContent = 'Narration resumed.'; }
  });
  buttons.stop.addEventListener('click', () => {
    runId++; active = false; synth.cancel(); chunkIndex = 0; setState('ready'); status.textContent = 'Stopped.';
  });
  speedSelect.addEventListener('change', () => {
    if (active && !synth.paused) {
      // Apply the new speed from the next sentence without losing the current position.
      const id = ++runId; synth.cancel(); active = true; setState('playing'); speakNext(id);
    }
  });
  voiceSelect.addEventListener('change', () => {
    if (active) {
      const id = ++runId; synth.cancel(); active = true; setState('playing'); speakNext(id);
    }
  });
  window.addEventListener('pagehide', () => { runId++; synth.cancel(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active && !synth.paused) synth.pause();
  });
})();
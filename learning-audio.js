/* Free, on-device voice learning. Uses the browser Speech Synthesis API only:
   no paid voice provider, external audio file, microphone, or network request. */
(() => {
  if (window.__foburFreeVoiceInstalled) return;
  window.__foburFreeVoiceInstalled = true;

  const root = document.querySelector('main') || document.body;
  const panel = document.createElement('details');
  panel.className = 'fobur-audio';
  panel.dataset.noNarration = 'true';
  panel.innerHTML = `
    <summary>🔊 Free voice learning</summary>
    <p>Listen to the visible lesson using a voice supplied by your device. No subscription or paid audio service is used.</p>
    <div class="fobur-audio-controls">
      <button type="button" data-audio="play">▶ Listen</button>
      <button type="button" data-audio="pause">Pause</button>
      <button type="button" data-audio="stop">Stop</button>
      <label>Voice <select data-audio="voice" aria-label="Choose a device voice"><option value="">British English (automatic)</option></select></label>
      <label>Speed <select data-audio="speed" aria-label="Speech speed"><option value="0.8">Slow</option><option value="1" selected>Normal</option><option value="1.2">Fast</option></select></label>
    </div>
    <p role="status" aria-live="polite">Ready — press Listen when you are ready.</p>`;
  root.prepend(panel);

  const status = panel.querySelector('[role="status"]');
  const voiceSelect = panel.querySelector('[data-audio="voice"]');
  const speedSelect = panel.querySelector('[data-audio="speed"]');
  const playButton = panel.querySelector('[data-audio="play"]');
  const synth = window.speechSynthesis;
  let utterances = [];
  let selectedVoice = null;
  let current = 0;

  const artwork = root.matches('.viewport') && root.querySelector('.page-panel');
  if (artwork) {
    const fit = document.createElement('button');
    fit.type = 'button';
    fit.className = 'fobur-fit-toggle';
    fit.textContent = 'Fit screen';
    fit.setAttribute('aria-pressed', 'false');
    panel.querySelector('summary').append(fit);
    const resize = () => {
      if (fit.getAttribute('aria-pressed') !== 'true') return;
      const stack = root.querySelector('.stack');
      const tabs = root.querySelector('.tabs');
      const note = root.querySelector('.visually-note');
      if (!stack || !tabs) return;
      root.style.removeProperty('--fobur-fit-width');
      const total = stack.getBoundingClientRect().height + tabs.getBoundingClientRect().height + (note?.getBoundingClientRect().height || 0);
      const available = (window.visualViewport?.height || window.innerHeight) - panel.getBoundingClientRect().height - 20;
      const width = root.getBoundingClientRect().width;
      if (total > 0 && available > 0) root.style.setProperty('--fobur-fit-width', Math.max(210, Math.floor(width * Math.min(1, available / total))) + 'px');
    };
    fit.addEventListener('click', event => {
      event.preventDefault();
      const on = fit.getAttribute('aria-pressed') !== 'true';
      fit.setAttribute('aria-pressed', String(on));
      fit.textContent = on ? 'Normal size' : 'Fit screen';
      if (on) resize(); else root.style.removeProperty('--fobur-fit-width');
    });
    window.addEventListener('resize', resize);
    window.addEventListener('hashchange', resize);
    panel.addEventListener('toggle', resize);
  }

  function getVoices() {
    if (!synth) return [];
    return synth.getVoices();
  }
  function refreshVoices() {
    const voices = getVoices();
    const previous = voiceSelect.value;
    voiceSelect.replaceChildren(new Option('British English (automatic)', ''));
    voices.forEach((voice, index) => {
      const option = new Option(voice.name + ' (' + voice.lang + ')', String(index));
      voiceSelect.add(option);
    });
    if (previous && Number(previous) < voices.length) voiceSelect.value = previous;
    selectedVoice = voices.find(v => /^en-GB$/i.test(v.lang)) || voices.find(v => /^en[-_]/i.test(v.lang)) || null;
    if (voiceSelect.value !== '' && voices[Number(voiceSelect.value)]) selectedVoice = voices[Number(voiceSelect.value)];
    status.textContent = voices.length ? 'Ready — using a free voice supplied by your device.' : 'Ready — device voices will appear when the browser makes them available.';
  }
  if (synth) {
    refreshVoices();
    if ('onvoiceschanged' in synth) synth.addEventListener('voiceschanged', refreshVoices);
  }

  function pageText() {
    const clone = (document.querySelector('main') || document.body).cloneNode(true);
    clone.querySelectorAll('script,style,noscript,nav,button,select,input,textarea,form,[data-no-narration],.fobur-audio,footer,[aria-hidden="true"]').forEach(el => el.remove());
    return (clone.innerText || clone.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 12000);
  }
  function makeChunks(text) {
    const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
    const chunks = [];
    let part = '';
    for (const sentence of sentences) {
      const next = (part + ' ' + sentence).trim();
      if (next.length > 220 && part) { chunks.push(part); part = sentence.trim(); }
      else part = next;
    }
    if (part) chunks.push(part);
    return chunks;
  }
  function speakNext() {
    if (!synth || current >= utterances.length) {
      if (current >= utterances.length) status.textContent = 'Lesson audio finished.';
      return;
    }
    const utterance = new SpeechSynthesisUtterance(utterances[current]);
    utterance.rate = Number(speedSelect.value) || 1;
    const voices = getVoices();
    const voice = voiceSelect.value !== '' ? voices[Number(voiceSelect.value)] : selectedVoice;
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'en-GB';
    utterance.onstart = () => { status.textContent = 'Speaking — section ' + (current + 1) + ' of ' + utterances.length + '.'; };
    utterance.onend = () => { current += 1; speakNext(); };
    utterance.onerror = event => {
      if (event.error !== 'canceled' && event.error !== 'interrupted') status.textContent = 'Audio could not play. Try another device voice or restart the lesson.';
    };
    synth.speak(utterance);
  }
  function stop() {
    if (synth) synth.cancel();
    utterances = [];
    current = 0;
    status.textContent = 'Stopped.';
  }

  playButton.addEventListener('click', () => {
    if (!synth || !('SpeechSynthesisUtterance' in window)) {
      status.textContent = 'This browser does not provide built-in speech audio. Try the latest Safari or Chrome.';
      return;
    }
    if (synth.paused && utterances.length) {
      synth.resume();
      status.textContent = 'Resuming lesson audio.';
      return;
    }
    stop();
    const text = pageText();
    if (!text) { status.textContent = 'No lesson text was found on this page.'; return; }
    utterances = makeChunks(text);
    current = 0;
    status.textContent = 'Starting free device voice…';
    speakNext();
  });
  panel.querySelector('[data-audio="pause"]').addEventListener('click', () => {
    if (synth?.speaking && !synth.paused) { synth.pause(); status.textContent = 'Paused.'; }
    else if (synth?.paused) { synth.resume(); status.textContent = 'Resumed.'; }
  });
  panel.querySelector('[data-audio="stop"]').addEventListener('click', stop);
  voiceSelect.addEventListener('change', () => {
    const voices = getVoices();
    selectedVoice = voiceSelect.value === '' ? (voices.find(v => /^en-GB$/i.test(v.lang)) || voices.find(v => /^en[-_]/i.test(v.lang)) || null) : voices[Number(voiceSelect.value)];
    if (synth?.speaking) { stop(); status.textContent = 'Voice changed. Press Listen to restart.'; }
  });
  speedSelect.addEventListener('change', () => {
    if (synth?.speaking) { stop(); status.textContent = 'Speed changed. Press Listen to restart.'; }
  });
  window.addEventListener('pagehide', () => synth?.cancel());
  document.addEventListener('visibilitychange', () => { if (document.hidden && synth?.speaking) synth.pause(); });
})();

/* Text-to-speech for Bangla.
 * Two engines:
 *   device - the browser's speechSynthesis (needs a Bangla voice installed)
 *   online - Google Translate's speech audio. This is an UNOFFICIAL endpoint:
 *            it can stop working at any time, and the text is sent to Google.
 * Text is spoken in short chunks, because Chrome cuts long utterances off.
 * Pause = cancel and remember the position (pause/resume is unreliable on Android).
 */
const TTS = (() => {
  const synth = window.speechSynthesis;
  const audio = new Audio();
  audio.preload = 'auto';
  let voices = [], chunks = [], i = 0, run = 0, state = 'idle', opts = {}, cb = {}, engine = '', watchdog, keep;

  const isBangla = v => /^bn([-_]|$)/i.test(v.lang) || /bangla|bengali|বাংলা/i.test(v.name);
  function loadVoices(onChange) {
    if (!synth) return;
    const read = () => { const v = synth.getVoices().filter(isBangla); if (v.length !== voices.length) { voices = v; onChange?.(); } };
    read();
    synth.addEventListener?.('voiceschanged', read);
    [300, 1000, 3000].forEach(t => setTimeout(read, t));   // some browsers never fire the event
  }

  function split(text, max = 180) {
    const out = [];
    let cur = '';
    for (const sentence of text.replace(/\s+/g, ' ').trim().match(/[^।?!.;]+[।?!.;]*["”’')]*\s*/g) || []) {
      const parts = sentence.length > max
        ? sentence.match(new RegExp(`.{1,${max}}(\\s|$)|.{1,${max}}`, 'g'))
        : [sentence];
      for (const p of parts) {
        if (cur && (cur + p).length > max) { out.push(cur.trim()); cur = ''; }
        cur += p;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function pickEngine() {
    if (opts.engine === 'online') return 'online';
    if (opts.engine === 'device') return synth ? 'device' : 'online';
    return synth && voices.length ? 'device' : 'online';
  }

  function set(s) { state = s; cb.state?.(s, i, chunks.length, engine); }

  function halt() {                      // stop sound, ignore callbacks from the old run
    run++;
    clearTimeout(watchdog); clearInterval(keep);
    audio.onended = audio.onerror = null;
    audio.pause();
    if (synth && (synth.speaking || synth.pending)) synth.cancel();
  }

  function fail(msg) { halt(); set('paused'); cb.error?.(msg); }

  function speak() {
    const busy = synth && (synth.speaking || synth.pending);
    halt();
    const mine = run;
    if (i >= chunks.length) { set('idle'); cb.done?.(); return; }
    set('playing');
    cb.chunk?.(chunks[i], i);
    const next = () => { if (mine === run) { i++; speak(); } };

    if (engine === 'online') {
      audio.src = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=bn&q=' + encodeURIComponent(chunks[i].text);
      audio.defaultPlaybackRate = audio.playbackRate = opts.rate;
      audio.onended = next;
      audio.onerror = () => mine === run && fail(navigator.onLine
        ? 'Online voice did not respond. Try "Device voice" in Menu → Listen.'
        : 'You are offline. Online voice needs internet.');
      audio.play().catch(e => { if (mine === run && e.name === 'NotAllowedError') fail('Tap play to start audio.'); });
      return;
    }

    const u = new SpeechSynthesisUtterance(chunks[i].text);
    const voice = voices.find(v => v.voiceURI === opts.voice) || voices.find(v => /BD/i.test(v.lang)) || voices[0];
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang.replace('_', '-') : 'bn-BD';
    u.rate = opts.rate;
    u.onstart = () => clearTimeout(watchdog);
    u.onend = () => { clearTimeout(watchdog); next(); };
    u.onerror = e => {
      if (mine !== run || e.error === 'canceled' || e.error === 'interrupted') return;
      deviceFailed();
    };
    TTS._utterance = u;                  // keep a reference or Chrome may drop onend
    const go = () => {
      if (mine !== run) return;
      synth.speak(u);
      watchdog = setTimeout(() => mine === run && deviceFailed(), 5000);
    };
    busy ? setTimeout(go, 80) : go();    // Chrome needs a gap after cancel()
  }

  function deviceFailed() {
    if (opts.engine === 'auto') { engine = 'online'; cb.error?.('Device voice failed. Using online voice.'); speak(); }
    else fail('This device could not speak Bangla. Choose "Auto" in Menu → Listen.');
  }

  return {
    loadVoices,
    get voices() { return voices; },
    get state() { return state; },
    split,
    /* parts: [{text, el}] - call directly from a tap so audio is allowed to start */
    start(parts, options, callbacks) {
      halt();
      opts = { ...options }; cb = callbacks;
      chunks = parts.flatMap(p => split(p.text).map(text => ({ text, el: p.el })));
      i = 0; engine = pickEngine();
      speak();
    },
    toggle() { if (state === 'playing') { halt(); set('paused'); } else if (state === 'paused') speak(); },
    skip(d) { if (state === 'idle') return; i = Math.max(0, Math.min(chunks.length - 1, i + d)); speak(); },
    rate(r) { opts.rate = r; if (engine === 'online') audio.playbackRate = r; else if (state === 'playing') speak(); },
    stop() { if (state === 'idle') return; halt(); chunks = []; set('idle'); },
  };
})();

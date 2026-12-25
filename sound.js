// The mixer of the browser version: lib/game/sound.dart decides what is heard, this plays it.
(() => {
  const base = 'assets/assets/sound/';
  const loops = { menu: 29.09091, calm: 36.92308, hot: 36.92308 };
  const data = {}, waiting = {}, playing = {};
  let ctx, fx, music, wanted = '', heat = 0, level = 1, sfxOn = true, musicOn = true, voices = 0, played = 0;
  const get = k => { try { return localStorage.getItem('tf_' + k); } catch (_) { return null; } };
  const set = (k, v) => { try { localStorage.setItem('tf_' + k, v); } catch (_) {} };
  sfxOn = get('sfx') !== '0';
  musicOn = get('music') !== '0';

  const file = (name, tries = 6) => fetch(base + name + '.m4a')
    .then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); })
    .catch(e => { if (tries <= 1) throw e; return new Promise(ok => setTimeout(ok, 600 * (7 - tries))).then(() => file(name, tries - 1)); });
  const load = name => waiting[name] ??= file(name)
    .then(b => new Promise((ok, bad) => ctx.decodeAudioData(b, ok, bad)))
    .then(b => { if (waiting[name]) data[name] = b; })
    .catch(e => { delete waiting[name]; console.warn('sound', name, e); });

  // browsers allow sound only from a touch on
  const wake = () => {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      ctx = new C({ latencyHint: 'interactive' });
      const top = ctx.createDynamicsCompressor(); // many shots at once stay clean
      top.threshold.value = -14; top.knee.value = 10; top.ratio.value = 8; top.attack.value = .003; top.release.value = .2;
      top.connect(ctx.destination);
      fx = ctx.createGain(); fx.gain.value = sfxOn ? .9 : 0; fx.connect(top);
      music = ctx.createGain(); music.gain.value = musicOn ? .4 : 0; music.connect(top);
      names.forEach(load);
      tune();
    }
    if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {});
  };
  for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, wake, true);
  document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume().catch(() => {}); });

  const fade = (g, v, s) => { g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(v, ctx.currentTime, s / 3); };
  const start = async name => {
    if (playing[name]) return;
    const slot = playing[name] = {};
    await load(name);
    if (playing[name] !== slot || !data[name]) { if (playing[name] === slot) delete playing[name]; return; }
    slot.gain = ctx.createGain(); slot.gain.gain.value = 0; slot.gain.connect(music);
    slot.src = ctx.createBufferSource(); slot.src.buffer = data[name]; slot.src.loop = true;
    // the file goes on for half a second after its round, so the jump back falls between two equal places
    slot.src.loopStart = .25; slot.src.loopEnd = .25 + loops[name];
    slot.src.connect(slot.gain);
  };
  const stop = name => {
    const s = playing[name]; delete playing[name];
    if (s?.src && s.on) { fade(s.gain.gain, 0, .8); s.src.stop(ctx.currentTime + 1.5); }
  };
  const tune = async () => {
    if (!ctx) return;
    const need = !musicOn ? [] : wanted === 'battle' ? ['calm', 'hot'] : wanted ? [wanted] : [];
    for (const n in playing) if (!need.includes(n)) stop(n);
    await Promise.all(need.map(start));
    const slots = need.map(n => playing[n]);
    if (slots.some(s => !s?.src)) return;
    if (slots.some(s => !s.on)) { // both layers of the battle start on the same beat
      const t = ctx.currentTime + .05;
      for (const s of slots) if (!s.on) { s.on = true; s.src.start(t); }
    }
    for (const n of need) fade(playing[n].gain.gain, (n === 'hot' ? heat : 1) * level, n === 'hot' ? 2.5 : 1.2);
  };

  let names = [];
  window.tfSound = {
    // more sounds; voices (their names have a _) replace the voices of another side
    names: list => {
      const more = list.split(' '), old = n => n.includes('_') && !more.includes(n);
      if (more.some(n => n.includes('_'))) {
        for (const n of names.filter(old)) { delete data[n]; delete waiting[n]; }
        names = names.filter(n => !old(n));
      }
      names = [...new Set([...names, ...more])];
      if (ctx) names.forEach(load);
    },
    play: (name, vol, pan, delay) => {
      if (!ctx || !sfxOn || ctx.state !== 'running' || !data[name] || voices > 28) return;
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = data[name]; g.gain.value = vol;
      s.connect(g);
      if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(fx); } else g.connect(fx);
      voices++; played++;
      s.onended = () => voices--;
      s.start(ctx.currentTime + delay);
    },
    music: (name, h, l) => { wanted = name; heat = h; level = l; tune(); },
    sfxOn: () => sfxOn, musicOn: () => musicOn,
    setSfx: v => { sfxOn = v; set('sfx', v ? 1 : 0); if (ctx) fade(fx.gain, v ? .9 : 0, .1); },
    setMusic: v => { musicOn = v; set('music', v ? 1 : 0); if (ctx) fade(music.gain, v ? .4 : 0, .1); tune(); },
    state: () => JSON.stringify({ ctx: ctx?.state, loaded: Object.keys(data).length, played, voices, wanted, heat, tunes: Object.keys(playing) }),
    tap: () => { const a = ctx.createAnalyser(); a.fftSize = 2048; fx.connect(a); music.connect(a); const b = new Float32Array(2048); return () => { a.getFloatTimeDomainData(b); return Math.sqrt(b.reduce((q, v) => q + v * v, 0) / 2048); }; },
  };
})();

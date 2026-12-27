/* the real moon: where it is, how full it is and which way it leans (standard low precision astronomy) */
const RAD = Math.PI / 180, E = RAD * 23.4397, S = Math.sin, C = Math.cos;
const decl = (l, b) => Math.asin(S(b) * C(E) + C(b) * S(E) * S(l)), asc = (l, b) => Math.atan2(S(l) * C(E) - Math.tan(b) * S(E), C(l));
export function moon(ms, lat, lon) {
  const d = ms / 864e5 - 10957.5, L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * S(M), b = RAD * 5.128 * S(F), far = 385001 - 20905 * C(M), ra = asc(l, b), de = decl(l, b);
  const Ms = RAD * (357.5291 + .98560028 * d), ls = Ms + RAD * (1.9148 * S(Ms) + .02 * S(2 * Ms) + .0003 * S(3 * Ms)) + RAD * 102.9372 + Math.PI, sr = asc(ls, 0), sd = decl(ls, 0);
  const p = RAD * lat, Hh = RAD * (280.16 + 360.9856235 * d) + RAD * lon - ra, alt = Math.asin(S(p) * S(de) + C(p) * C(de) * C(Hh)), az = Math.atan2(S(Hh), C(Hh) * S(p) - Math.tan(de) * C(p)), pa = Math.atan2(S(Hh), Math.tan(p) * C(de) - S(de) * C(Hh));
  const e = Math.acos(S(sd) * S(de) + C(sd) * C(de) * C(sr - ra)), AU = 149598e3, inc = Math.atan2(AU * S(e), far - AU * C(e)), limb = Math.atan2(C(sd) * S(sr - ra), S(sd) * C(de) - C(sd) * S(de) * C(sr - ra));
  const lit = (1 + C(inc)) / 2, phase = .5 + .5 * inc * (limb < 0 ? -1 : 1) / Math.PI;
  return { alt: alt / RAD, az: az / RAD, lit, phase, tilt: (limb - pa) / RAD, north: pa / RAD };
}
export const moonName = (m) => { const p = m.phase, w = p < .5; return m.lit > .985 ? 'Full moon' : m.lit < .015 ? 'New moon' : Math.abs(m.lit - .5) < .06 ? (w ? 'First quarter' : 'Last quarter') : (w ? 'Waxing ' : 'Waning ') + (m.lit > .5 ? 'gibbous' : 'crescent'); };
export function moonRise(t0, lat, lon) { let a = moon(t0, lat, lon).alt; const out = {}; for (let k = 1; k <= 288; k++) { const t = t0 + k * 3e5, b = moon(t, lat, lon).alt; if (a < -.3 && b >= -.3) out.rise ??= (k - 1 + (-.3 - a) / (b - a)) / 12; if (a >= -.3 && b < -.3) out.set ??= (k - 1 + (-.3 - a) / (b - a)) / 12; a = b; } return out; }
/* a lit shape with the bright edge to the right; the drawing turns it to match the sky */
export const moonPath = (r, lit) => { const x = Math.abs(1 - 2 * lit) * r; return `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${x.toFixed(2)} ${r} 0 0 ${lit > .5 ? 1 : 0} 0 ${-r}Z`; };

/* ---------- soft sound, all made on the phone: rain, wind, crickets, birds and small answers to taps ---------- */
export function sound(AC) {
  const x = AC || new (window.AudioContext || window.webkitAudioContext)(); try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
  const out = x.createGain(), lim = x.createDynamicsCompressor(); out.gain.value = AC ? .8 : 0; lim.threshold.value = -14; lim.ratio.value = 5; out.connect(lim).connect(x.destination);
  const gain = (v, to = out) => { const g = x.createGain(); g.gain.value = v; g.connect(to); return g; }, fxb = gain(2.1), filt = (type, f, q, to) => { const b = x.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, pan = (v, to) => { if (!x.createStereoPanner) return to; const p = x.createStereoPanner(); p.pan.value = v; p.connect(to); return p; };
  const buf = (sec, f, ch = 2) => { const b = x.createBuffer(ch, Math.floor(sec * x.sampleRate), x.sampleRate); for (let c = 0; c < ch; c++) f(b.getChannelData(c), x.sampleRate, c); return b; };
  const loop = (b, to, rate = 1) => { const s = x.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(); return s; };
  /* noise whose end melts into its start, so the loop has no seam */
  const seam = (d, sr) => { const n = Math.floor(sr * .4), m = d.length - n; for (let i = 0; i < n; i++) { const k = i / n; d[m + i] = d[m + i] * Math.sqrt(1 - k) + d[i] * Math.sqrt(k); } return n; };
  const pink = buf(6, (d, sr) => { let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; a = .997 * a + w * .03; b = .985 * b + w * .075; c = .95 * c + w * .15; d[i] = (a + b + c + w * .12) * .5; } seam(d, sr); });
  const drops = buf(5, (d, sr) => { for (let k = 0; k < 260; k++) { const at = Math.floor(Math.random() * (d.length - 2400)), f = 1400 + Math.random() * 3800, v = Math.pow(Math.random(), 2.2) * .5, len = 260 + Math.random() * 900; for (let i = 0; i < len; i++) d[at + i] += Math.sin(i / sr * f * 6.283 * (1 + i / len * .25)) * v * Math.exp(-i / len * 6); } });
  const cricket = (f, rate, off) => buf(1 / rate, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; let e = 0; for (let k = 0; k < 3; k++) { const u = (t - off - k * .043) / .03; if (u > 0 && u < 1) e = Math.sin(u * Math.PI) ** 1.5; } d[i] = Math.sin(t * f * 6.283) * e; } }, 1);
  const G = { rain: gain(0), wind: gain(0), bugs: gain(0) };
  loop(pink, filt('highpass', 420, .4, filt('lowpass', 7200, .3, gain(.8, G.rain)))); loop(drops, gain(.34, G.rain)); loop(pink, filt('lowpass', 260, .3, gain(.5, G.rain)), .7);
  { const a = filt('bandpass', 420, .7, G.wind), l = x.createOscillator(), lg = x.createGain(), l2 = x.createOscillator(), l3 = x.createGain(), sw = gain(.75, a); loop(pink, sw, .6); l.frequency.value = .09; lg.gain.value = 190; l.connect(lg).connect(a.frequency); l2.frequency.value = .143; l3.gain.value = .35; l2.connect(l3).connect(sw.gain); l.start(); l2.start(); }
  for (const [f, r, o, p, v] of [[4350, 1.72, .02, -.6, .085], [4710, 1.53, .1, .55, .06], [4080, 1.91, .05, .1, .045]]) loop(cricket(f, r, o), gain(v, pan(p, G.bugs)));
  let st = {}, live = false, on = false, bird = 0, thunder = 0;
  const ease = (g, v, t = .8) => g.gain.setTargetAtTime(v, x.currentTime, t);
  const tone = (f0, f1, t, len, v, type = 'sine', to = fxb, a = .008) => { const o = x.createOscillator(), g = x.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0004, t + len); o.connect(g).connect(to); o.start(t); o.stop(t + len + .03); };
  const hush = (t, len, v, f, q = .8, type = 'bandpass') => { const s = x.createBufferSource(), g = x.createGain(); s.buffer = pink; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + len * .3); g.gain.linearRampToValueAtTime(0, t + len); const b = filt(type, f, q, g); g.connect(fxb); s.connect(b); s.start(t, Math.random() * 4, len + .05); };
  const bell = (f, t, v, len = 1.3) => { tone(f, f, t, len, v); tone(f * 2.76, f * 2.76, t, len * .45, v * .32); tone(f * 5.4, f * 5.4, t, len * .2, v * .14); };
  const chirp = (t) => { const p = pan(Math.random() * 1.6 - .8, out), n = 2 + Math.floor(Math.random() * 4), f = 2500 + Math.random() * 1500, v = .012 + Math.random() * .014; for (let i = 0; i < n; i++) tone(f * (1 + Math.random() * .3), f * (.8 + Math.random() * .5), t + i * (.11 + Math.random() * .03), .09, v, 'sine', p); };
  const roll = (t) => { hush(t, 3.6, .7, 95, .5, 'lowpass'); hush(t + .35, 2.6, .4, 150, .6, 'lowpass'); };
  const timer = AC ? 0 : setInterval(() => {
    if (!on || !live || x.state !== 'running') return; const t = x.currentTime;
    if (t > bird) { bird = t + 1.6 + Math.random() * 6; if (st.birds > .05 && Math.random() < st.birds) chirp(t + .05); } if (t > thunder) { thunder = t + 9 + Math.random() * 10; if (st.storm > .5) roll(t + .1); }
  }, 400);
  const mix = () => { const t = on && live; if (!AC) out.gain.setTargetAtTime(t ? .8 : 0, x.currentTime, t ? .5 : .15); ease(G.rain, (st.rain || 0) * .5); ease(G.wind, Math.max(0, (st.wind || 0) - .16) * .75 + (st.snow || 0) * .05); ease(G.bugs, st.bugs || 0); };
  return {
    x, hit(n, at) {
      if (!AC && (!on || x.state !== 'running')) return; const t = (at ?? x.currentTime) + .02;
      if (n === 'train') for (const [s, l] of [[0, .55], [.7, 1.15]]) { const lp = filt('lowpass', 1500, .5, gain(.5, fxb)); for (const f of [277.2, 349.2, 415.3, 523.3]) { tone(f, f * .992, t + s, l, .055, 'sawtooth', lp, .05); tone(f * 1.004, f * .996, t + s, l, .03, 'triangle', lp, .05); } }
      else if (n === 'car') for (const s of [0, .17]) { tone(2350, 2350, t + s, .07, .05, 'square', filt('lowpass', 4200, .5, gain(.7, fxb))); tone(1760, 1760, t + s, .07, .06); }
      else if (n === 'on' || n === 'off') { hush(t, .03, .5, 2600, 1.2); tone(n === 'on' ? 620 : 410, n === 'on' ? 760 : 330, t + .01, .09, .07, 'triangle'); }
      else if (n === 'dreidel') { let s = 0; for (let i = 0; i < 24; i++) { s += .035 + i * i * .00042; tone(900 + (i % 2) * 180 - i * 12, 700, t + s, .045, .05 * (1 - i / 40), 'triangle'); } }
      else if (n === 'candles') [392, 493.9, 587.3, 784].forEach((f, i) => bell(f, t + i * .16, .05, 2.4));
      else if (n === 'purim') for (let i = 0; i < 14; i++) hush(t + i * .055, .03, .5, 1500 + (i % 3) * 500, 3);
      else if (['sukkah', 'seder', 'honey'].includes(n)) [440, 554.4, 659.3, 880].forEach((f, i) => bell(f, t + i * .09, .05, 1.6));
      else if (n === 'menorah') [523.3, 659.3, 784, 1046.5].forEach((f, i) => bell(f, t + i * .11, .055, 1.8));
      else if (n === 'hit') { hush(t, .022, .3, 2100, 1.4); tone(1060, 880, t, .045, .075, 'triangle'); }
      else if (n === 'table') { hush(t, .016, .2, 3300, 2); tone(1480, 1330, t, .032, .05, 'triangle'); }
      else if (n === 'grass') hush(t, .06, .16, 420, .8);
      else if (n === 'flag') for (let i = 0; i < 5; i++) hush(t + i * .21, .24, .34 - i * .04, 520 + (i % 2) * 260, .7);
      else if (n === 'us') { bell(784, t, .06, 1.2); bell(1174.7, t + .16, .06, 1.7); }
      else if (n === 'bell') for (const s of [0, .2]) { bell(2210, t + s, .045, .6); bell(2275, t + s, .03, .6); }
      else if (n === 'dog') for (const s of [0, .24]) { tone(520, 210, t + s, .12, .17, 'sawtooth', filt('lowpass', 1300, 1.2, gain(.8, fxb))); hush(t + s, .08, .3, 900, .8); }
      else if (n === 'hey') { tone(1250, 1850, t, .13, .05); tone(1850, 1400, t + .17, .2, .05); }
      else if (n === 'boom') { const v = .55 + Math.random() * .45; hush(t, .9, .9 * v, 110, .6, 'lowpass'); tone(95, 38, t, .5, .16 * v); for (let i = 0; i < 9; i++) hush(t + .25 + Math.random() * .7, .035, .1 * v * Math.random(), 3200 + Math.random() * 2500, 2); }
      else if (n === 'tick') tone(880, 860, t, .14, .05, 'triangle');
      else if (n === 'jet') { [[659.3, 0], [523.3, .24], [784, .48]].forEach(([f, d]) => bell(f, t + d, .045, 1.5)); [[.5, 1.7, .22, 190], [1.2, 1.9, .3, 330], [2.0, 2.1, .3, 560], [3.0, 2.6, .22, 430], [4.3, 2.8, .12, 250]].forEach(([d, l, v, f]) => hush(t + d, l, v, f, .6, 'lowpass')); tone(150, 330, t + .7, 3.2, .012, 'triangle'); }
      else if (n === 'snow') { for (let i = 0; i < 4; i++) hush(t + i * .2, .16, .16, 1500 + (i % 2) * 500, .9); bell(784, t + .1, .045, 1.2); bell(1174.7, t + .28, .045, 1.6); }
      else if (n === 'snowman') { for (let i = 0; i < 6; i++) bell([1568, 1318.5, 1760, 1568, 1975.5, 2093][i], t + i * .1, .026, .7); tone(220, 330, t, .16, .06, 'triangle'); tone(330, 262, t + .2, .2, .05, 'triangle'); }
      else if (n === 'splash') for (const [d, v] of [[0, 1], [.34, .75]]) { hush(t + d, .3, .42 * v, 900, .6); hush(t + d + .03, .42, .2 * v, 2600, .7); tone(190, 80, t + d, .16, .1 * v); for (let i = 0; i < 5; i++) tone(900 + Math.random() * 900, 1500 + Math.random() * 900, t + d + .16 + Math.random() * .3, .07, .022 * v); }
      else if (n === 'spray') { for (let i = 0; i < 9; i++) hush(t + i * .13, .1, .13, 3600, .8); hush(t, 1.5, .1, 5200, .5, 'highpass'); bell(784, t + .1, .045, 1.2); bell(1174.7, t + .28, .045, 1.6); }
      else if (n === 'sign') [659.3, 987.8, 1318.5, 1568, 1975.5].forEach((f, i) => bell(f, t + i * .07, .035, 1.5));
    },
    set(s) { const c = (v) => Math.max(0, Math.min(1, v)), warm = s.season === 'summer' ? 1 : s.season === 'winter' ? 0 : .55; const n = { rain: c(s.rain), snow: c(s.snow), wind: c(s.wind), storm: s.storm || 0, bugs: c(s.night * 1.5 - .4) * c(1 - s.rain * 2.5) * (s.warm ? warm : 0), birds: c(1 - s.night * 2) * c(1 - s.rain * 2) * (s.season === 'winter' ? .25 : .8) }; if (Object.keys(n).some((k) => Math.abs((st[k] ?? -9) - n[k]) > .012)) { st = n; mix(); } },
    on(v) { on = v; if (v) x.resume?.(); mix(); }, live(v) { if (live !== v) { live = v; mix(); } }, wake() { if (on && x.state !== 'running') x.resume?.(); }
  };
}

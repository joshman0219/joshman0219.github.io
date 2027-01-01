/* What is really on at the stadium: the Falcons at home, and any Georgia game played there. The schedule is looked up once a day,
   the score while a game is on, and every real play is turned into one that the players in the model can run. */
const API = 'https://site.api.espn.com/apis/site/v2/sports/football/', NY = 'America/New_York', num = (v) => Number.isFinite(+v) ? +v : 0, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const nyDay = (at) => new Intl.DateTimeFormat('en-CA', { timeZone: NY }).format(new Date(at));
const US = { ga: { id: '61', lg: 'college-football', name: 'Georgia', ab: 'UGA' }, fal: { id: '1', lg: 'nfl', name: 'Falcons', ab: 'ATL' } };
/* one is here already, for a phone that can't reach the schedule yet */
const SEED = [{ t: Date.parse('2027-01-01T21:00Z'), id: '401874342', k: 'ga', opp: 'BYU', ab: 'BYU' }];

export async function schedule(old) {
  if (old?.v === 2 && Date.now() - old.at < 72e5) return old; const L = []; let ok = 0;
  await Promise.all([['ga', 2], ['ga', 3], ['fal', 2], ['fal', 3]].map(async ([k, s]) => { try { const u = US[k], q = await fetch(`${API}${u.lg}/teams/${k === 'ga' ? 61 : 'atl'}/schedule?seasontype=${s}`), j = await q.json(); if (!j.events) return; ok++; for (const e of j.events) { const c = e.competitions?.[0]; if (c?.venue?.fullName !== 'Mercedes-Benz Stadium' || /CANCEL|POSTPONE/.test(c.status?.type?.name || '')) continue; const them = c.competitors?.find((x) => String(x.team?.id || x.id) !== u.id)?.team; L.push({ t: Date.parse(e.date), id: String(e.id), k, opp: them?.shortDisplayName || them?.location || 'Visitors', ab: them?.abbreviation || 'VIS' }); } } catch {} }));
  return ok ? { v: 2, at: Date.now(), L: L.filter((x, i) => x.t && L.findIndex((q) => q.id === x.id) === i) } : old || null;
}
/* today's game, until the small hours of the next morning */
export const today = (S, now = Date.now()) => [...(S?.L || []), ...SEED].find((g) => now < g.t + 9 * 36e5 && nyDay(g.t) === nyDay(now - 4 * 36e5) || Math.abs(now - g.t) < 4 * 36e5) || null;

const isPlay = (p) => { const t = p.type?.text || ''; if (/timeout|end |coin|two-minute|challenge|^penalty/i.test(t) || /no play/i.test(p.text || '')) return ''; return /kickoff/i.test(t) ? 'kick' : /field goal/i.test(t) ? 'fg' : /extra point|two[- ]point/i.test(t) ? 'xp' : /punt/i.test(t) ? 'punt' : /intercept/i.test(t) ? 'int' : /incompletion/i.test(t) ? 'inc' : /sack/i.test(t) ? 'sack' : /rush/i.test(t) ? 'run' : /pass|reception/i.test(t) ? 'pass' : /fumble|safety/i.test(t) ? (/ pass /i.test(p.text || '') ? 'pass' : 'run') : ''; };
/* how far a team is from its own goal line. The feed counts yards from the home side */
const losOf = (s, us, home) => { const id = String(s?.team?.id || ''), y = num(s?.yardLine), z = num(s?.yardsToEndzone); return clamp(Math.round(z > 0 && z < 100 ? 100 - z : (id === home ? y : 100 - y)), 1, 99); };
const secs = (c) => { const m = /(\d+):(\d+)/.exec(c?.displayValue || c || ''); return m ? +m[1] * 60 + +m[2] : 0; }, mix = (n) => { const e = Math.sin(n * 127.1) * 43758.5453; return e - Math.floor(e); };
export function toPlay(p, us, home) {
  const kind = isPlay(p); if (!kind) return null; const sid = String(p.start?.team?.id || ''), off = sid === us ? 0 : 1, n = num(String(p.id).slice(-6)) + num(p.sequenceNumber), txt = p.text || '', score = home === us ? [num(p.homeScore), num(p.awayScore)] : [num(p.awayScore), num(p.homeScore)], td = !!p.scoringPlay && /touchdown|\bTD\b/i.test(p.type?.text + ' ' + txt) ? 1 : 0, back = /return|intercept|fumble.*(opponent|return)/i.test(p.type?.text || '') && kind !== 'run' && kind !== 'pass';
  const o = { id: String(p.id), q: num(p.period?.number) || 1, clk: secs(p.clock), off, los: losOf(p.start, us, home), dn: clamp(num(p.start?.down), 0, 4), dist: Math.max(1, num(p.start?.distance) || 10), kind, gain: clamp(num(p.statYardage), -25, 99), hz: Math.round((mix(n) - .5) * 30), seed: n % 999983 || 7, s: /left/i.test(txt) ? -1 : /right/i.test(txt) ? 1 : mix(n + 3) < .5 ? -1 : 1, sc: score, after: score, scored: td && !(back && kind !== 'int') ? 1 : 0 };
  o.dir = (o.q % 2 === 1) === (off === 0) ? 1 : -1; const room = 100 - o.los;
  if (kind === 'kick') { /* whoever kicks has it at the start of the play in one league and the receivers in the other */ const e = String(p.end?.team?.id || ''); if (e && e === sid && !/touchdown/i.test(p.type?.text || '')) { o.off = 1 - off; o.dir *= -1; } o.los = 35; o.dn = 0; o.hz = 0; o.gain = 0; const r = /for (\d+) yards?/i.exec(txt.split(/\. /).pop()); o.tb = /touchback/i.test(txt) || /out of bounds|onside/i.test(txt) ? 1 : 0; o.ret = o.tb ? 0 : clamp(r ? +r[1] : num(p.statYardage) || 22, 4, 92); if (td) o.ret = 92; }
  else if (kind === 'punt') { const d = /punts? (?:for )?(-?\d+) y/i.exec(txt); o.d = clamp(d ? +d[1] : 42, 15, Math.max(16, 99 - o.los)); const r = /(?:returns?|return|to \w+ \d+) for (\d+) yards?/i.exec(txt.replace(/punts? (?:for )?-?\d+ yards?/i, '')); o.ret = /fair catch|touchback|downed|out of bounds/i.test(txt) ? 0 : clamp(r ? +r[1] : 0, 0, 60); o.gain = 0; }
  else if (kind === 'fg') { o.good = /good/i.test(p.type?.text || '') && !/no good|missed|blocked/i.test(txt + p.type?.text) ? 1 : 0; o.gain = 0; o.dn ||= 4; }
  else if (kind === 'xp') { o.good = /good|success/i.test(p.type?.text || '') && !/no good/i.test(txt) ? 1 : 0; o.los = 97; o.dn = 0; o.gain = 0; o.hz = 0; }
  else if (kind === 'inc') o.gain = clamp(Math.round(/deep/i.test(txt) ? 20 + mix(n) * 18 : 5 + mix(n) * 12), 4, room + 5);
  else if (kind === 'int') o.gain = clamp(Math.round(/deep/i.test(txt) ? 20 + mix(n) * 12 : 8 + mix(n) * 9), 5, room + 5);
  else if (kind === 'sack') o.gain = Math.min(-1, o.gain || -6);
  else { if (td && !back) { o.td = 1; o.gain = room; } else o.gain = clamp(o.gain, 1 - o.los, room - 1); o.wide = kind === 'run' && /end|sideline|pushed ob|out of bounds/i.test(txt) ? 1 : 0; }
  return o;
}
/* the whole state of a game from one answer: score, clock, and its plays in the order they happened */
export function read(j, g) {
  const u = US[g.k], C = j?.header?.competitions?.[0], us = C?.competitors?.find((x) => String(x.team?.id || x.id) === u.id), them = C?.competitors?.find((x) => x !== us), st = C?.status; if (!us || !them || !st?.type) return null;
  const home = String(C.competitors.find((x) => x.homeAway === 'home')?.team?.id || ''), L = [], raw = [...(j.drives?.previous || []), ...(j.drives?.current ? [j.drives.current] : [])].flatMap((d) => d.plays || []), have = new Set(); let prev = [0, 0];
  for (const p of raw) { if (!p?.id || have.has(p.id)) continue; have.add(p.id); const o = toPlay(p, u.id, home); if (!o) continue; /* the score on the board before the snap, and the kick after a touchdown, which the feed counts in with it */ o.sc = prev; const gained = [o.after[0] - prev[0], o.after[1] - prev[1]]; prev = o.after; L.push(o); const w = gained[0] > 0 ? 0 : 1; if (o.kind !== 'xp' && gained[w] >= 7) { o.after = [o.after[0] - (w ? 0 : gained[0] - 6), o.after[1] - (w ? gained[1] - 6 : 0)]; L.push({ ...o, id: o.id + 'x', kind: 'xp', off: w, dir: (o.q % 2 === 1) === (w === 0) ? 1 : -1, los: 97, dn: 0, gain: 0, td: 0, hz: 0, scored: 0, good: 1, sc: o.after, after: prev, ret: 0 }); } }
  const last = raw[raw.length - 1], e = last?.end, k = L[L.length - 1], kicks = k && (k.kind === 'xp' || k.kind === 'fg' && k.good || k.after[0] + k.after[1] - k.sc[0] - k.sc[1] > 1) || !k, eo = String(e?.team?.id || '') === u.id ? 0 : 1;
  const next = kicks ? { kind: 'kick', off: k ? k.off : 1, los: 35, dn: 0, dist: 10, tb: 1, ret: 0 } : { kind: 'run', off: eo, los: losOf(e, u.id, home), dn: clamp(num(e?.down) || 1, 1, 4), dist: Math.max(1, num(e?.distance) || 10), s: 1 }; const q = num(st.period) || 1; Object.assign(next, { q, clk: secs(st.displayClock), gain: 0, hz: 0, seed: 5 + L.length, sc: [num(us.score), num(them.score)], dir: (q % 2 === 1) === (next.off === 0) ? 1 : -1, hold: 1 });
  const col = (t) => { const c = [t?.color, t?.alternateColor].find((x) => /^[0-9a-f]{6}$/i.test(x || '') && parseInt(x, 16) && !/^f{6}$/i.test(x)); return c ? '#' + c : ''; };
  return { id: g.id, state: /POSTPONE|CANCEL|SUSPEND.*POST/i.test(st.type.name || '') ? 'off' : st.type.state, half: /HALFTIME/.test(st.type.name || '') ? 1 : 0, q, clk: secs(st.displayClock), us: num(us.score), them: num(them.score), name: them.team?.location && g.k === 'ga' ? them.team.location : them.team?.name || them.team?.shortDisplayName || g.opp, ab: them.team?.abbreviation || g.ab, color: col(them.team), plays: L, next };
}
export async function score(g) { try { const q = await fetch(`${API}${US[g.k].lg}/summary?event=${g.id}`, { cache: 'no-store' }); return q.ok ? read(await q.json(), g) : null; } catch { return null; } }
export const team = (g) => US[g.k];

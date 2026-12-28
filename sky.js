/* The real sky over the house: where every star you can see by eye stands at a given moment, and the bright planets.
   Star and constellation data from d3-celestial, (c) 2015 Olaf Frohn, BSD 3-Clause license (see vendor/celestial-LICENSE.txt). */
const D2R = Math.PI / 180, sin = Math.sin, cos = Math.cos;
export const S0 = .3984, AZ0 = 214 * D2R; /* the scale, and the compass direction from the house to the downtown skyline */
export const vec = (ra, de) => { const a = ra * D2R, d = de * D2R; return [cos(d) * cos(a), cos(d) * sin(a), sin(d)]; };
/* turns a direction among the stars into east, north, up at this place and moment */
export function turn(ms, lat, lon) {
  const d = ms / 864e5 + 2440587.5 - 2451545, th = (280.46061837 + 360.98564736629 * d + lon) * D2R, p = lat * D2R, s = sin(th), c = cos(th);
  return [-s, c, 0, -sin(p) * c, -sin(p) * s, cos(p), cos(p) * c, cos(p) * s, sin(p)];
}
export const mul = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const EL = [ /* N, i, w, a, e, M with their daily changes */
  ['Mercury', 48.3313, 3.24587e-5, 7.0047, 5e-8, 29.1241, 1.01444e-5, .387098, .205635, 5.59e-10, 168.6562, 4.0923344368, 0, [1, .93, .84]],
  ['Venus', 76.6799, 2.4659e-5, 3.3946, 2.75e-8, 54.891, 1.38374e-5, .72333, .006773, -1.302e-9, 48.0052, 1.6021302244, -4.2, [1, .98, .9]],
  ['Mars', 49.5574, 2.11081e-5, 1.8497, -1.78e-8, 286.5016, 2.92961e-5, 1.523688, .093405, 2.516e-9, 18.6021, .5240207766, .4, [1, .62, .42]],
  ['Jupiter', 100.4542, 2.76854e-5, 1.303, -1.557e-7, 273.8777, 1.64505e-5, 5.20256, .048498, 4.469e-9, 19.895, .0830853001, -2.4, [1, .95, .84]],
  ['Saturn', 113.6634, 2.3898e-5, 2.4886, -1.081e-7, 339.3939, 2.97661e-5, 9.55475, .055546, -9.499e-9, 316.967, .0334442282, .7, [1, .9, .7]] ];
const orbit = (a, e, M) => { M *= D2R; let E = M + e * sin(M) * (1 + e * cos(M)); for (let i = 0; i < 6; i++) E -= (E - e * sin(E) - M) / (1 - e * cos(E)); const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E); return [Math.atan2(y, x), Math.hypot(x, y)]; };
export function planets(ms) {
  const d = ms / 864e5 + 2440587.5 - 2451543.5, ws = (282.9404 + 4.70935e-5 * d) * D2R, [vs, rs] = orbit(1, .016709 - 1.151e-9 * d, 356.047 + .9856002585 * d), xs = rs * cos(vs + ws), ys = rs * sin(vs + ws), ob = (23.4393 - 3.563e-7 * d) * D2R;
  return EL.map(([n, N0, N1, i0, i1, w0, w1, a, e0, e1, M0, M1, mag, c]) => { const N = (N0 + N1 * d) * D2R, i = (i0 + i1 * d) * D2R, [v, r] = orbit(a, e0 + e1 * d, M0 + M1 * d), u = v + (w0 + w1 * d) * D2R, x = r * (cos(N) * cos(u) - sin(N) * sin(u) * cos(i)) + xs, y = r * (sin(N) * cos(u) + cos(N) * sin(u) * cos(i)) + ys, z = r * sin(u) * sin(i), ye = y * cos(ob) - z * sin(ob), ze = y * sin(ob) + z * cos(ob), R = Math.hypot(x, ye, ze);
    return { n, v: [x / R, ye / R, ze / R], mag: n === 'Mars' ? -2.35 + 3.6 * Math.log10(Math.max(.4, R) * r / .55) * 1.4 : mag, c }; });
}
/* how the sky is laid on the screen: a stereographic view keeps every constellation's shape */
export function view(az, al, s, yc, asp) {
  const f = [sin(az) * cos(al), cos(az) * cos(al), sin(al)], r = [cos(az), -sin(az), 0], u = [-sin(az) * sin(al), -cos(az) * sin(al), cos(al)];
  return { f, r, u, s, yc, asp, at(h) { const x = h[0] * r[0] + h[1] * r[1], y = h[0] * u[0] + h[1] * u[1] + h[2] * u[2], z = h[0] * f[0] + h[1] * f[1] + h[2] * f[2]; if (z < -.55) return null; const k = 2 / (1 + z) * s; return [.5 + x * k / asp, 1 - (yc + y * k)]; } };
}
const tint = (b) => { b = Math.max(-.4, Math.min(2, b)); return b < .3 ? [.72 + (b + .4) * .3, .82 + (b + .4) * .2, 1] : b < .8 ? [1, .97 - (b - .3) * .1, .95 - (b - .3) * .3] : [1, .90 - (b - .8) * .18, .78 - (b - .8) * .32]; };
export function load(url) { return fetch(url).then((r) => { if (!r.ok) throw Error('sky'); return r.json(); }).then((d) => { const n = d.s.length / 4, e = new Float32Array((n + 5) * 3), m = new Float32Array(n + 5), c = new Float32Array((n + 5) * 3); for (let i = 0; i < n; i++) { e.set(vec(d.s[i * 4] / 50, d.s[i * 4 + 1] / 50), i * 3); m[i] = d.s[i * 4 + 2] / 10; c.set(tint(d.s[i * 4 + 3] / 10), i * 3); }
  return { n, e, m, c, con: d.c.map(([name, rank, ra, de, ls]) => ({ name, rank, v: vec(ra, de), ls: ls.map((l) => { const o = []; for (let i = 0; i < l.length; i += 2) o.push(vec(l[i], l[i + 1])); return o; }) })), names: d.n.map(([name, ra, de, mag]) => ({ name, v: vec(ra, de), mag })) }; }); }

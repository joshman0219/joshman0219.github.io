/* A small floating block of Atlanta: a house on a tree lined street, a park pond, and Atlanta landmarks behind it.
   Every shape is built here in code. createWorld(canvas) returns { set, start, stop, spin, resize, info }. */
import * as T from '../vendor/three.module.min.js';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), PI = Math.PI;
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const col = (h) => new T.Color(h);

/* ---------- shared look: snow settles on whatever faces up, rain darkens and shines it, trees sway ---------- */
const U = { uSnow: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 }, uWind: { value: .3 }, uNight: { value: 0 }, uHome: { value: 0 } };
function look(m, o = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vUp; varying float vLit; uniform float uTime; uniform float uWind; ${o.windows ? 'attribute float lit;' : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      vUp = normalize(mat3(modelMatrix) * objectNormal); vLit = ${o.windows ? 'lit' : '0.'};`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${o.sway ? `float sw = max(0., position.y - .35) * uWind * .05; transformed.x += sin(uTime * 1.7 + position.x * .9 + position.z) * sw; transformed.z += cos(uTime * 1.3 + position.z * .8) * sw * .7;` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vUp; varying float vLit; uniform float uSnow; uniform float uWet; uniform float uNight; uniform float uHome;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float up = smoothstep(.3, .72, normalize(vUp).y);
      ${o.windows ? '' : `diffuseColor.rgb *= 1. - .3 * uWet * up;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .96, 1.), up * uSnow * ${(o.snow ?? 1).toFixed(2)});`}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .28, uWet * up * ${o.shine ? '1.' : '.45'});`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${o.windows ? `float on = vLit > 1.5 ? uHome : smoothstep(0., .25, uNight * 1.15 - vLit);
      totalEmissiveRadiance += mix(vec3(1., .5, .16), vec3(1., .72, .36), fract(vLit * 7.3)) * on * (vLit > 1.5 ? 1.05 : .8);` : ''}`);
  };
  m.customProgramCacheKey = () => JSON.stringify(o);
  return m;
}

/* ---------- collecting shapes into a few big meshes ---------- */
class Bag {
  constructor() { this.g = []; }
  add(geo, color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(1, 1, 1)));
    if (this.m) g.applyMatrix4(this.m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    const n = g.attributes.position.count, c = col(color), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); this.g.push(g); return g;
  }
  box(w, h, d, color, x, y, z, ry = 0, r = .035, rx = 0, rz = 0) { return this.add(r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)) : new T.BoxGeometry(w, h, d), color, x, y + h / 2, z, ry, rx, rz); }
  cyl(r0, r1, h, color, x, y, z, seg = 14) { return this.add(new T.CylinderGeometry(r0, r1, h, seg), color, x, y + h / 2, z); }
  ball(r, color, x, y, z, sy = 1, d = 2) { const g = new T.IcosahedronGeometry(r, d); g.scale(1, sy, 1); return this.add(g, color, x, y, z); }
  mesh(mat, cast = true, recv = true) { const m = new T.Mesh(mergeGeometries(this.g), mat); m.castShadow = cast; m.receiveShadow = recv; return m; }
}
const smooth = (g) => { /* round normals for lumpy foliage */ const p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(); g.computeBoundingSphere(); const c = g.boundingSphere.center; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(c).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; };

function buildWorld() {
  const root = new T.Group(), solid = new Bag(), road = new Bag(), grass = new Bag(), win = [], sway = new Bag(), bare = new Bag(), crown = new Bag(), glow2 = new Bag(), bloom = new Bag(), leaf = [new Bag(), new Bag(), new Bag()], R = rng(20261224);
  const S = 6;

  /* the block: turf, soil and rock */
  const slab = (s, r) => { const p = new T.Shape(), h = s; p.moveTo(-h + r, -h); p.lineTo(h - r, -h); p.quadraticCurveTo(h, -h, h, -h + r); p.lineTo(h, h - r); p.quadraticCurveTo(h, h, h - r, h); p.lineTo(-h + r, h); p.quadraticCurveTo(-h, h, -h, h - r); p.lineTo(-h, -h + r); p.quadraticCurveTo(-h, -h, -h + r, -h); return p; };
  const plate = (bag, s, r, y, h, c, bev = .06) => { const g = new T.ExtrudeGeometry(slab(s - bev, r), { depth: h - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 6 }); g.rotateX(-PI / 2); bag.add(g, c, 0, y - h + bev, 0); };
  plate(grass, S, .75, 0, .3, '#ffffff', .09);
  plate(solid, S - .05, .75, -.27, .55, '#9a6240'); plate(solid, S - .12, .75, -.8, .5, '#7f4d33'); plate(solid, S - .2, .8, -1.28, .3, '#643b2a', .1);
  for (let i = 0; i < 46; i++) { const e = Math.floor(R() * 4), t = (R() - .5) * 10.4, y = -.45 - R() * .75, q = S - .12, x = e < 2 ? t : (e === 2 ? q : -q), z = e < 2 ? (e ? q : -q) : t; const g = new T.IcosahedronGeometry(.07 + R() * .1, 1); g.scale(1.3, .8, 1); solid.add(g, ['#c9a17c', '#b98c68', '#a97a5a', '#d8b996'][i % 4], x, y, z, R() * 3); }

  /* street, sidewalks, crossing */
  const zS = 3.55;
  road.box(12, .05, 1.75, '#555b68', 0, -.01, zS, 0, .02);
  solid.box(12, .09, .62, '#d3cfc6', 0, 0, zS - 1.2, 0, .03); solid.box(12, .09, .5, '#d3cfc6', 0, 0, zS + 1.13, 0, .03);
  for (const e of [-1, 1]) { road.box(.05, .24, 1.75, '#454a56', e * 5.99, -.22, zS, 0, .015); solid.box(.05, .24, .62, '#bdb8ae', e * 5.99, -.2, zS - 1.2, 0, .015); solid.box(.05, .24, .5, '#bdb8ae', e * 5.99, -.2, zS + 1.13, 0, .015); }
  for (let x = -5.6; x < 5.8; x += .62) { solid.box(.012, .012, .56, '#aaa59b', x, .085, zS - 1.2, 0, 0); solid.box(.012, .012, .46, '#aaa59b', x, .085, zS + 1.13, 0, 0); }
  for (let x = -5.5; x < 5.8; x += .8) if (x < -2.9 || x > -.9) road.box(.42, .012, .06, '#f4d66a', x, .038, zS, 0, 0);
  for (let i = 0; i < 6; i++) road.box(.95, .012, .15, '#f3f1ea', -1.9, .038, zS - .72 + i * .288, 0, 0);
  const HK = 1.22, HM = new T.Matrix4().makeTranslation(2, 0, 2.04).multiply(new T.Matrix4().makeScale(HK, HK, HK)).multiply(new T.Matrix4().makeTranslation(-2, 0, -2.04)), HP = (p) => new T.Vector3(...p).applyMatrix4(HM).toArray();
  solid.m = road.m = HM;
  /* paver driveway: garage wide at the house, bending toward the right at the street */
  const hx = 2.0, zf = .72, w = 2.1;
  { const L = (z) => { const t = (z - zf) / (2.04 - zf), e = t * t * (3 - 2 * t); return [hx - .86 + e * .22, hx + .98 + e * .5]; };
    const sh = new T.Shape(); for (let i = 0; i <= 12; i++) { const z = zf + (2.06 - zf) * i / 12; i ? sh.lineTo(L(z)[0], -z) : sh.moveTo(L(z)[0], -z); } for (let i = 12; i >= 0; i--) { const z = zf + (2.06 - zf) * i / 12; sh.lineTo(L(z)[1], -z); }
    const g = new T.ExtrudeGeometry(sh, { depth: .035, bevelEnabled: false }); g.rotateX(-PI / 2); road.add(g, '#85868b', 0, 0, 0);
    const tone = ['#a3a3a6', '#97989d', '#adacab', '#9fa0a5']; let k = 0; for (let z = zf + .05; z < 2.03; z += .078) { const [a, b] = L(z); for (let x = a + .03 + (k % 2) * .075; x < b - .06; x += .15) road.box(Math.min(.136, b - x - .02), .012, .064, tone[Math.floor(R() * 4)], x + .068, .034, z, 0, 0); k++; }
    /* walk along the right side to the front door */
    road.box(.5, .035, 1.5, '#85868b', hx + w / 2 + .27, 0, zf - .62, 0, 0); for (let z = zf - 1.32; z < zf + .1; z += .1) for (let i = 0; i < 3; i++) road.box(.146, .012, .086, tone[Math.floor(R() * 4)], hx + w / 2 + .11 + i * .158, .034, z, 0, 0);
    solid.m = null; { const x = L(2.05).map((v) => 2 + (v - 2) * HK); solid.box(x[1] - x[0], .1, .6, '#c3c1bb', (x[0] + x[1]) / 2, 0, zS - 1.2, 0, .02); } }
  road.m = null;

  /* windows are little lit panels; lit > 1.5 means part of the home */
  const pane = (w, h, x, y, z, ry, lit, c = '#8fb4cf') => { const g = new T.PlaneGeometry(w, h).toNonIndexed(); g.rotateY(ry); g.translate(x, y, z); if (solid.m) g.applyMatrix4(solid.m); g.deleteAttribute('uv'); const k = col(c), a = [], l = []; for (let i = 0; i < 6; i++) { a.push(k.r, k.g, k.b); l.push(lit); } g.setAttribute('color', new T.Float32BufferAttribute(a, 3)); g.setAttribute('lit', new T.Float32BufferAttribute(l, 1)); win.push(g); };
  const facade = (cx, cz, w, d, y0, y1, nx, nz, rows, o = {}) => {
    const ph = (y1 - y0) / rows, c = o.c || '#86aecb', gap = o.gap ?? .3;
    for (let r = 0; r < rows; r++) {
      const y = y0 + ph * (r + .5);
      for (let i = 0; i < nx; i++) { const pw = w / nx, x = cx - w / 2 + pw * (i + .5); pane(pw * (1 - gap), ph * (o.tall || .62), x, y, cz + d / 2 + .012, 0, R() * 1.35, c); pane(pw * (1 - gap), ph * (o.tall || .62), x, y, cz - d / 2 - .012, PI, R() * 1.35, c); }
      for (let i = 0; i < nz; i++) { const pw = d / nz, z = cz - d / 2 + pw * (i + .5); pane(pw * (1 - gap), ph * (o.tall || .62), cx + w / 2 + .012, y, z, PI / 2, R() * 1.35, c); pane(pw * (1 - gap), ph * (o.tall || .62), cx - w / 2 - .012, y, z, -PI / 2, R() * 1.35, c); }
    }
  };

  /* Atlanta: simplified versions of real landmarks, squeezed together to fit the block */
  const oct = (bag, r0, r1, h, c, x, y, z) => bag.add(new T.CylinderGeometry(r1, r0, h, 8), c, x, y + h / 2, z, PI / 8);
  { // Bank of America Plaza: red granite, open gold pyramid and spire
    const x = -4.4, z = -4.4, a = '#a4574a', b = '#b4695a'; solid.box(1.5, .35, 1.5, '#84463b', x, 0, z); solid.box(1.16, 4.35, 1.16, a, x, .3, z); solid.box(.66, 4.5, 1.27, b, x, .3, z, 0, .02); solid.box(1.27, 4.5, .66, b, x, .3, z, 0, .02);
    facade(x, z, 1.16, 1.16, .5, 4.55, 7, 7, 15, { gap: .42, tall: .74, c: '#5c6f82' }); facade(x, z, .6, 1.27, .5, 4.7, 4, 0, 15, { gap: .34, tall: .8, c: '#54687c' }); facade(x, z, 1.27, .6, .5, 4.7, 0, 4, 15, { gap: .34, tall: .8, c: '#54687c' });
    solid.box(1.0, .22, 1.0, a, x, 4.6, z, 0, .02); solid.box(.84, .14, .84, b, x, 4.8, z, 0, .02);
    solid.add(new T.ConeGeometry(.5, 1.3, 4), '#9b6a35', x, 5.56, z, PI / 4); const n = 9; for (let k = 0; k < n; k++) { const f = k / n, q = .8 * (1 - f) + .05; crown.box(q, .045, q, '#f0bd4f', x, 4.94 + f * 1.3, z, 0, .008); }
    for (const [u, v] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { const A = new T.Vector3(x + u * .4, 4.94, z + v * .4), V = new T.Vector3(x, 6.3, z).sub(A), g = new T.CylinderGeometry(.014, .026, V.length(), 6); g.translate(0, V.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), V.clone().normalize())); crown.add(g, '#f6cf70', A.x, A.y, A.z); }
    crown.cyl(.012, .04, .8, '#f6d37c', x, 6.2, z, 8);
  }
  { // 191 Peachtree: twin shafts, each with an open columned crown
    const x = -4.55, z = -2.42, c = '#e2d5c8'; solid.box(1.42, .4, 1.1, '#d3c4b5', x, 0, z); solid.box(.3, 3.95, .78, '#b9a999', x, .3, z, 0, 0);
    for (const q of [-1, 1]) { const X = x + q * .365; solid.box(.63, 3.95, .98, c, X, .3, z, 0, .02); facade(X, z, .63, .98, .5, 4.2, 4, 6, 15, { gap: .4, tall: .74, c: '#71899c' }); solid.box(.52, .16, .8, c, X, 4.22, z, 0, .02); solid.box(.42, .12, .52, '#d3c4b5', X, 4.37, z, 0, .015);
      for (const u of [-1, 1]) for (const v of [-1, 1]) solid.ball(.055, '#d3c4b5', X + u * .25, 4.28, z + v * .4, 1, 1);
      glow2.box(.19, .3, .27, '#ffd68a', X, 4.5, z, 0, .01); for (const [u, v] of [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1], [0, -1], [0, 1]]) { solid.cyl(.024, .024, .34, '#eee3d6', X + u * .17, 4.48, z + v * .22, 7); solid.ball(.036, '#eee3d6', X + u * .17, 4.91, z + v * .22, 1, 1); } solid.box(.42, .06, .52, '#eee3d6', X, 4.82, z, 0, .01); }
  }
  { // Westin Peachtree Plaza: mirrored glass cylinder, dark band on top, elevator tube and mast
    const x = -2.72, z = -4.8; solid.box(1.15, .32, 1.05, '#cdc2b1', x, 0, z); solid.cyl(.47, .47, 4.2, '#2f4556', x, .3, z, 40); for (let r = 0; r < 17; r++) for (let i = 0; i < 22; i++) { const a = i / 22 * PI * 2; pane(.115, .205, x + Math.sin(a) * .476, .45 + r * .228, z + Math.cos(a) * .476, a, R() * 1.5, ['#a7cbdd', '#8fb8cf', '#b9d8e6'][(i + (r >> 2)) % 3]); }
    solid.cyl(.485, .485, .27, '#262c34', x, 4.32, z, 40); solid.cyl(.475, .485, .05, '#d5dde2', x, 4.59, z, 40); solid.cyl(.12, .12, 4.45, '#7fa3b7', x + .5, .25, z + .1, 16); solid.cyl(.125, .125, .04, '#d5dde2', x + .5, 4.69, z + .1, 16); solid.cyl(.1, .14, .1, '#59636d', x, 4.62, z, 12); solid.cyl(.008, .018, .8, '#e9edf0', x, 4.7, z, 6);
  }
  { // One Atlantic Center: rose granite, gothic shoulders, green copper pyramid with a gold lantern
    const x = -1.1, z = -4.45, c = '#c29485', d2 = '#ad7f71'; solid.box(1.36, .3, 1.36, d2, x, 0, z); solid.box(1.18, 3.85, 1.18, c, x, .2, z, 0, .05); facade(x, z, 1.18, 1.18, .4, 3.95, 8, 8, 11, { gap: .3, tall: .84, c: '#4d6480' });
    for (let i = 0; i <= 4; i++) { const u = -.54 + i * .27; for (const s of [-1, 1]) { solid.box(.05, 3.9, .05, d2, x + u, .25, z + s * .6, 0, .008); solid.box(.05, 3.9, .05, d2, x + s * .6, .25, z + u, 0, .008); } }
    solid.box(1.04, .3, 1.04, c, x, 4.0, z, 0, .03); solid.box(.9, .26, .9, d2, x, 4.26, z, 0, .03); for (const u of [-1, 1]) for (const v of [-1, 1]) solid.add(new T.ConeGeometry(.055, .2, 4), d2, x + u * .55, 4.13, z + v * .55, PI / 4);
    solid.add(new T.ConeGeometry(.62, .95, 4), '#4d8f8c', x, 4.98, z, PI / 4); for (const [u, v] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { const A = new T.Vector3(x + u * .435, 4.51, z + v * .435), V = new T.Vector3(x, 5.46, z).sub(A), g = new T.CylinderGeometry(.01, .014, V.length(), 5); g.translate(0, V.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), V.clone().normalize())); crown.add(g, '#f0c45c', A.x, A.y, A.z); }
    crown.cyl(.055, .065, .16, '#f0bd4f', x, 5.38, z, 8); crown.add(new T.ConeGeometry(.06, .24, 8), '#f6cf70', x, 5.66, z);
  }
  { // Truist Plaza: many cornered pale grid, dark glass steps on top
    const x = .5, z = -4.72, c = '#d6d0c4', dk = '#38475a'; solid.box(1.4, .28, 1.4, '#bdb6a9', x, 0, z); for (const [a, b, h] of [[1.22, .62, 4.35], [.62, 1.22, 4.35], [1.02, 1.02, 4.25]]) { solid.box(a, h, b, c, x, .2, z, 0, .015); facade(x, z, a, b, .35, h + .12, Math.round(a * 6), Math.round(b * 6), 19, { gap: .24, tall: .6, c: '#46586b' }); }
    let y = 4.42; for (const [a, h] of [[1.0, .26], [.78, .28], [.54, .27], [.3, .24]]) { solid.box(a, h, a * .62, dk, x, y, z, 0, .01); solid.box(a * .62, h, a, dk, x, y, z, 0, .01); solid.box(a * .84, h - .03, a * .84, '#4b6078', x, y, z, 0, .01); facade(x, z, a, a * .62, y + .03, y + h, Math.round(a * 7), 0, 2, { gap: .2, tall: .7, c: '#6f8ba4' }); facade(x, z, a * .62, a, y + .03, y + h, 0, Math.round(a * 7), 2, { gap: .2, tall: .7, c: '#6f8ba4' }); y += h; } solid.cyl(.07, .09, .08, '#f3f5f6', x, y, z, 10); solid.cyl(.007, .012, .28, '#f3f5f6', x, y + .06, z, 5);
  }
  for (const [k, x, z] of [['king', 2.05, -4.6], ['queen', 3.38, -4.5]]) { // King and Queen: dark glass, bright white crowns
    let y = 0; solid.box(1.12, .14, 1.12, '#b9bec4', x, 0, z); for (const [q, h, n] of [[.6, 2.55, 11], [.51, .42, 2], [.42, .3, 1], [.35, .16, 0]]) { oct(solid, q, q, h, '#2b3543', x, y + .1, z); const ap = q * Math.cos(PI / 8), side = 2 * q * Math.sin(PI / 8); for (let r = 0; r < n; r++) for (let i = 0; i < 8; i++) { const a = i * PI / 4; for (const u of [-1, 0, 1]) pane(side * .29, h / n * .5, x + Math.sin(a) * (ap + .008) + Math.cos(a) * u * side * .315, y + .1 + h / n * (r + .55), z + Math.cos(a) * (ap + .008) - Math.sin(a) * u * side * .315, a, R() * 1.5, '#5f7d98'); } y += h; }
    y += .1; const W2 = '#ffffff', post = (w2, h, d2, px2, py, pz2) => glow2.box(w2, h, d2, W2, x + px2, py, z + pz2, 0, .004); const m = .31; for (const s of [-1, 1]) { post(m * 2, .026, .026, 0, y + .12, s * m); post(.026, .026, m * 2, s * m, y + .12, 0); for (const t of [-1, -.35, .35, 1]) { post(.024, .13, .024, t * m, y, s * m); post(.024, .13, .024, s * m, y, t * m); } }
    if (k === 'king') { const q = .19; for (const s of [-1, 1]) { post(q * 2, .03, .03, 0, y + .4, s * q); post(.03, .03, q * 2, s * q, y + .4, 0); for (const t of [-1, 1]) post(.03, .42, .03, s * q, y, t * q); } post(.07, .46, .07, 0, y, 0); }
    else { for (const a of [0, PI / 2]) glow2.add(new T.TorusGeometry(.24, .017, 6, 20, PI), W2, x, y + .13, z, a); post(.06, .42, .06, 0, y, 0); }
    solid.cyl(.006, .01, .3, '#dfe4e8', x, y + .4, z, 5);
  }
  { // Mercedes-Benz Stadium: faceted silver bowl under a pinwheel roof of eight petals
    const x = -2.55, z = -2.62, q = 1.0; oct(solid, .88, .95, .3, '#4f6a7d', x, 0, z); oct(solid, .95, q, .34, '#aab5be', x, .28, z); oct(solid, q, .3, .14, '#8d99a4', x, .6, z);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4, P = (t, rr, y) => new T.Vector3(Math.sin(t) * rr, y, Math.cos(t) * rr), A = P(a, q + .02, .63), Bq = P(a + PI / 4, q + .02, .74), C2 = P(a + PI * .62, .17, .93), g = new T.BufferGeometry(), dn = new T.Vector3(0, -.05, 0), t = [A, Bq, C2], u = t.map((v) => v.clone().add(dn)), f = [t[0], t[1], t[2], u[0], u[2], u[1]]; for (let k = 0; k < 3; k++) { const l = (k + 1) % 3; f.push(t[k], u[k], u[l], t[k], u[l], t[l]); } g.setFromPoints(f); g.computeVertexNormals(); solid.add(g, i % 2 ? '#e9eff2' : '#b9c6cf', x, 0, z); }
    for (let i = 0; i < 8; i++) { const a = i * PI / 4, ap = .95 * Math.cos(PI / 8); for (const u of [-1, 0, 1]) pane(.19, .16, x + Math.sin(a) * (ap - .025) + Math.cos(a) * u * .22, .15, z + Math.cos(a) * (ap - .025) - Math.sin(a) * u * .22, a, R() * .8, '#9dbdd0'); } oct(glow2, .15, .15, .02, '#ffffff', x, .92, z);
    solid.box(2.3, .03, 2.3, '#c9c4b8', x, -.005, z, 0, .3);
  }

  solid.m = HM;
  /* the house: a white modern farmhouse with a steep front gable */
  const wall = '#fdfcf9', batten = '#e9e7e1', trim = '#ffffff', shingle = '#565660', black = '#26282e', stone = '#bfa283', glass = '#6f8da3';
  const D = 2.75, zb = zf - D, zc = zf - D / 2, eave = 1.5, ridge = 2.42;
  const prism = (pts, dp, c, x, y, z, ry = 0, bag = solid) => { const p = new T.Shape(); pts.forEach(([a, b], i) => i ? p.lineTo(a, b) : p.moveTo(a, b)); p.closePath(); const g = new T.ExtrudeGeometry(p, { depth: dp, bevelEnabled: false }); g.translate(0, 0, -dp / 2); bag.add(g, c, x, y, z, ry); };
  /* a flat roof plank between two points of a cross section, dp deep; ry turns the section */
  const plank = (a, b, dp, x, y, z, ry = 0, c = shingle, th = .07) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new RoundedBoxGeometry(L, th, dp, 2, .018); g.translate(0, th / 2, 0); g.rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0); solid.add(g, c, x, y, z, ry); };
  solid.box(w + .06, .1, D + .06, stone, hx, 0, zc, 0, .02); solid.box(w, eave - .05, D, wall, hx, .05, zc, 0, .012);
  /* main roof runs side to side; its section is seen from the right */
  const rs = (ridge - eave) / (D / 2); prism([[-D / 2, 0], [D / 2, 0], [0, ridge - eave]], w - .02, wall, hx, eave, zc, PI / 2);
  plank([-D / 2 + .3, .3 * rs], [0, ridge - eave], w + .16, hx, eave, zc, PI / 2);
  /* turned to face the right side, the section's minus end is the street: that slope is split so the gable wall runs straight up */
  plank([0, ridge - eave], [D / 2 + .1, -.1 * rs], w + .16, hx, eave, zc, PI / 2); solid.box(w + .2, .055, .05, black, hx, eave - .1, zb - .12, 0, .01);
  for (const s of [-1, 1]) { const sw = (w + .16 - 1.34) / 2, sx = hx + s * (.67 + sw / 2); plank([-D / 2 - .1, -.1 * rs], [0, ridge - eave], sw, sx, eave, zc, PI / 2); solid.box(sw + .02, .055, .05, black, sx, eave - .1, zf + .12, 0, .01); }
  /* steep front gable, flush with the garage wall */
  const gw = 1.34, sh2 = .5, pk = 1.4, gd = 1.38, gz = zf + .02 - gd / 2;
  solid.box(gw, .36, .04, wall, hx, eave - .35, zf, 0, 0);
  prism([[-gw / 2, 0], [gw / 2, 0], [gw / 2, sh2], [0, pk], [-gw / 2, sh2]], gd, wall, hx, eave - .02, gz);
  { const k = (pk - sh2) / (gw / 2), o = .07; plank([-gw / 2 - o, sh2 - o * k], [0, pk], gd + .05, hx, eave - .02, gz + .01); plank([0, pk], [gw / 2 + o, sh2 - o * k], gd + .05, hx, eave - .02, gz + .01);
    for (const s of [-1, 1]) { const L = Math.hypot(gw / 2 + .05, (gw / 2 + .05) * k), g = new T.BoxGeometry(L, .07, .03); g.rotateZ(-s * Math.atan(k)); g.translate(s * (gw / 4 + .02), (sh2 + pk) / 2 - .06, 0); solid.add(g, trim, hx, eave - .02, zf + .035); } }
  /* little flat topped dormers on both sides of it */
  for (const s of [-1, 1]) { const x = hx + s * .82; solid.box(.32, .56, .9, wall, x, eave, zf - .62, 0, .01); solid.box(.42, .055, 1.02, shingle, x + s * .02, eave + .55, zf - .6, 0, .015); solid.box(.42, .05, .03, black, x + s * .02, eave + .54, zf - .085, 0, .008); }
  /* board and batten */
  for (let x = -w / 2 + .09; x < w / 2; x += .117) solid.box(.018, 1.36, .016, batten, hx + x, .12, zf + .004, 0, 0);
  for (let x = -.585; x < .62; x += .117) { const h = sh2 + (pk - sh2) * (1 - Math.abs(x) / (gw / 2)) - .1 + .32; solid.box(.018, h, .016, batten, hx + x, eave - .32, zf + .024, 0, 0); }
  for (let z = -D / 2 + .1; z < D / 2; z += .125) { const h = eave - .15 + (ridge - eave) * (1 - Math.abs(z) / (D / 2)); for (const s of [-1, 1]) solid.box(.016, h, .018, batten, hx + s * (w / 2 + .004), .12, zc + z, 0, 0); }
  solid.box(w + .02, .035, .035, trim, hx, 1.13, zf + .008, 0, .005);
  /* windows: white frames, dark panes, white bars */
  const sash = (ww, hh, x, y, z, ry, nx = 2, ny = 2, c = glass) => { const X = Math.sin(ry), Z = Math.cos(ry), B2 = (a, b, dd, u, v, q) => solid.box(Math.abs(Z) * a + Math.abs(X) * dd, b, Math.abs(X) * a + Math.abs(Z) * dd, trim, x + Z * u + X * q, y + v - b / 2, z - X * u + Z * q, 0, 0);
    B2(ww + .09, hh + .09, .04, 0, 0, .01); pane(ww, hh, x + X * .034, y, z + Z * .034, ry, 2, c); for (let i = 1; i < nx; i++) B2(.014, hh, .012, -ww / 2 + ww * i / nx, 0, .036); for (let i = 1; i < ny; i++) B2(ww, .014, .012, 0, -hh / 2 + hh * i / ny, .036); };
  sash(.24, .44, hx - .145, eave + .36, zf + .03, 0); sash(.24, .44, hx + .145, eave + .36, zf + .03, 0);
  for (const s of [-1, 1]) sash(.11, .15, hx + s * .84, eave + .33, zf - .165, 0);
  /* carriage doors, painted white: plain panels in a raised frame */
  const gy = .1, gh = .72, gwid = 1.56; solid.box(gwid + .12, gh + .08, .05, trim, hx, .05, zf + .012, 0, .008); solid.box(gwid, gh, .03, '#f8f7f4', hx, .07, zf + .03, 0, 0);
  for (let i = 0; i < 4; i++) { const pw = gwid / 4, x = hx - gwid / 2 + pw * (i + .5), lw = pw - .07; pane(lw, .115, x, .07 + gh - .095, zf + .048, 0, 2, glass); for (let j = 1; j < 3; j++) solid.box(.013, .115, .014, trim, x - lw / 2 + lw * j / 3, .07 + gh - .152, zf + .05, 0, 0); solid.box(lw, .013, .014, trim, x, .07 + gh - .102, zf + .05, 0, 0);
    for (const s of [-1, 1]) solid.box(.036, gh, .032, trim, x + s * (pw / 2 - .018), .07, zf + .048, 0, .004); solid.box(pw, .045, .032, trim, x, .07, zf + .048, 0, .004); solid.box(pw, .045, .032, trim, x, .07 + gh - .2, zf + .048, 0, .004); solid.box(pw, .034, .032, trim, x, .07 + gh - .034, zf + .048, 0, .004);
  }
  for (const s of [-1, 1]) for (const q of [-.032, .032]) solid.box(.012, .1, .02, black, hx + s * gwid / 4 + q, .33, zf + .07, 0, .003);
  for (const s of [-1, 1]) solid.box(.15, .17, .05, stone, hx + s * (w / 2 - .075), .0, zf + .02, 0, .01);
  /* black barn lights and downspouts */
  const barn = [-.42, .42].map((x) => { solid.box(.022, .022, .09, black, hx + x, 1.04, zf + .05, 0, 0); solid.add(new T.CylinderGeometry(.022, .058, .06, 12), black, hx + x, 1.0, zf + .1); return [hx + x, .96, zf + .12]; });
  for (const s of [-1, 1]) { solid.box(.03, eave - .12, .03, black, hx + s * (w / 2 - .02), .08, zf + .035, 0, .008); solid.box(.026, .5, .026, black, hx + s * .69, eave + .06, zf - .1, 0, .008); }
  /* right side: the upstairs room that reaches over the front door, on a dark timber post */
  const px = hx + w / 2 + .23, p0 = zf - .32, p1 = zb + .3, pl = p0 - p1; solid.box(.46, .62, pl, wall, px, .98, (p0 + p1) / 2, 0, .01);
  plank([.02, .3], [.56, 0], pl + .14, hx + w / 2 - .02, 1.6, (p0 + p1) / 2, 0); solid.box(.04, .05, pl + .16, black, hx + w / 2 + .55, 1.56, (p0 + p1) / 2, 0, .008); prism([[0, 0], [.46, 0], [0, .27]], pl - .02, wall, hx + w / 2, 1.59, (p0 + p1) / 2);
  for (let i = 0; i < 4; i++) solid.box(.018, .6, .016, batten, hx + w / 2 + .06 + i * .117, .99, p0 + .004, 0, 0); for (let z = p1 + .1; z < p0; z += .125) solid.box(.016, .6, .018, batten, hx + w / 2 + .464, .99, z, 0, 0);
  solid.box(.085, .98, .085, '#5f666d', hx + w / 2 + .4, .02, p0 - .05, 0, .01); solid.box(.12, .07, .12, '#5f666d', hx + w / 2 + .4, .92, p0 - .05, 0, .01);
  { const dz = zf - 1.42; solid.box(.46, .98, -p1 + dz, wall, px, .02, (dz + p1) / 2, 0, .01); solid.box(.3, .72, .04, trim, px - .01, .05, dz + .01, 0, .006); solid.box(.23, .58, .04, '#5b4231', px - .01, .05, dz + .025, 0, .008); pane(.17, .1, px - .01, .55, dz + .05, 0, 2, glass); pane(.23, .06, px - .01, .7, dz + .036, 0, 2, glass); for (const s of [-1, 1]) { solid.cyl(.036, .026, .13, '#454a52', px - .01 + s * .185, .045, dz + .1, 10); solid.ball(.05, '#4a8750', px - .01 + s * .185, .2, dz + .1, .8, 1); } }
  for (const z of [.35, -.45]) sash(.26, .34, hx + w / 2 + .465, 1.3, (p0 + p1) / 2 + z, PI / 2); sash(.26, .34, hx + w / 2 + .465, .56, p1 + .4, PI / 2); sash(.22, .3, hx + w / 2 + .01, 2.02, zc, PI / 2);
  solid.box(.3, .75, .34, wall, hx - .62, 1.95, zb + .55, 0, .01); solid.box(.37, .07, .41, shingle, hx - .62, 2.68, zb + .55, 0, .012);
  /* hedges, mailbox, hydrant, fence, bench */
  const hedge = (x, z, r = .2) => { const g = smooth(new T.IcosahedronGeometry(r, 2)); g.scale(1, .85, 1); solid.add(g, ['#3f7a48', '#4a8750', '#36703f'][Math.floor(R() * 3)], x, r * .6, z); };
  for (const [x, z, q] of [[.86, .98, .16], [.62, 1.2, .14], [.72, .55, .18], [.68, .05, .17], [.72, -.45, .18], [3.22, .98, .15], [3.75, -.55, .15], [3.78, -1.0, .16], [3.78, -1.45, .15]]) hedge(x, z, q);
  for (let i = 0; i < 190; i++) { const g = new T.IcosahedronGeometry(.018 + R() * .018, 0); g.scale(1.4, .6, 1); solid.add(g, ['#7a4a34', '#6a3f2e', '#8d5a3c'][i % 3], .2 + R() * .72, .012, .35 + R() * 1.55, R() * 3); }
  solid.m = null;
  solid.box(.05, .42, .05, '#6b5442', 4.25, 0, 2.0); solid.box(.16, .14, .28, '#2f5d8a', 4.25, .4, 2.0, 0, .06); solid.box(.02, .1, .05, '#e2492b', 4.35, .5, 2.05);
  solid.cyl(.07, .08, .24, '#d8402f', -.25, .08, 2.55, 10); solid.ball(.075, '#d8402f', -.25, .34, 2.55); solid.cyl(.03, .03, .22, '#d8402f', -.25, .2, 2.55, 8);
  for (let i = 0; i < 17; i++) solid.box(.105, .42 + (i % 2) * .012, .03, i % 3 ? '#c99f6c' : '#bd925f', 3.98 + i * .098, 0, -1.72, 0, .008); for (let i = 0; i < 13; i++) solid.box(.03, .42 + (i % 2) * .012, .105, i % 3 ? '#c99f6c' : '#bd925f', 5.6, 0, -1.66 + i * .113, 0, .008); for (const x of [4.0, 4.8, 5.6]) solid.box(.06, .5, .06, '#b0854f', x, 0, -1.72, 0, .01);

  /* park pond with a dock and a gazebo */
  { const px = -3.55, pz2 = .25; for (let i = 0; i < 26; i++) { const a = i / 26 * PI * 2, rr = 1 + Math.sin(a * 3) * .07; const g = new T.IcosahedronGeometry(.13 + R() * .06, 1); g.scale(1.15, .6, 1); solid.add(g, ['#c7c2b8', '#aeb0ae', '#d8d2c6'][i % 3], px + Math.cos(a) * 1.55 * rr, .04, pz2 + Math.sin(a) * 1.18 * rr, R() * 3); }
    for (let i = 0; i < 6; i++) solid.box(.13, .05, .46, '#b98252', px + .75 + i * .15, .14, pz2 + .15, 0, .01); for (const x of [.75, 1.45]) for (const z of [-.05, .35]) solid.cyl(.028, .028, .3, '#8a5d3a', px + x, -.05, pz2 + z, 6);
    const gx = -4.75, gz = 1.65; solid.cyl(.46, .5, .12, '#e9e2d3', gx, 0, gz, 8); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2 + PI / 8; solid.cyl(.025, .025, .62, '#ffffff', gx + Math.cos(a) * .38, .1, gz + Math.sin(a) * .38, 6); } solid.add(new T.ConeGeometry(.6, .4, 8), '#3f7f86', gx, .92, gz, PI / 8); solid.ball(.05, '#f0bd4f', gx, 1.14, gz); }
  /* bench */
  solid.box(.62, .04, .2, '#b98252', -2.7, .2, 1.95); solid.box(.62, .18, .03, '#b98252', -2.7, .28, 1.85); for (const x of [-.24, .24]) solid.box(.04, .2, .18, '#4b4f58', -2.7 + x, 0, 1.95);

  /* street lamps and a signal */
  const lamps = []; const lamp = (x, z, dir) => { solid.cyl(.03, .045, 1.25, '#3b4252', x, .05, z, 8); solid.box(.04, .04, .34, '#3b4252', x, 1.28, z + dir * .15, 0, .01); solid.cyl(.05, .09, .08, '#3b4252', x, 1.2, z + dir * .3, 10); lamps.push([x, 1.17, z + dir * .3]); };
  lamp(-4.6, 2.2, 1); lamp(.55, 4.95, -1); lamp(5.35, 2.2, 1); lamp(-4.9, 4.95, -1);

  /* trees */
  const pine = (x, z, h = 1.7) => { sway.cyl(.05, .07, h * .3, '#7a5238', x, 0, z, 7); for (let i = 0; i < 4; i++) { const g = new T.ConeGeometry(h * (.31 - i * .062), h * .36, 11); sway.add(g, ['#2f6b4a', '#35754f', '#3b8056', '#43895c'][i], x, h * (.34 + i * .185), z, i * .5); } };
  const limb = (bag, a, b, r0, r1) => { const v = b.clone().sub(a), L = v.length(), g = new T.CylinderGeometry(r1, r0, L, 6); g.translate(0, L / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize())); bag.add(g, '#7d5a43', a.x, a.y, a.z); };
  const oak = (x, z, h, k) => {
    const base = new T.Vector3(x, 0, z), top = new T.Vector3(x + (R() - .5) * .08, h * .5, z + (R() - .5) * .08); limb(sway, base, top, .085 * h, .05 * h);
    for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2 + R(), e = new T.Vector3(top.x + Math.cos(a) * h * .24, h * (.72 + R() * .16), top.z + Math.sin(a) * h * .24); limb(bare, top, e, .034 * h, .016 * h); for (let j = 0; j < 3; j++) { const b = a + (j - 1) * .7; limb(bare, e, new T.Vector3(e.x + Math.cos(b) * h * .13, e.y + h * (.1 + R() * .1), e.z + Math.sin(b) * h * .13), .014 * h, .006 * h); } }
    for (const [dx, dy, dz, r] of [[0, .82, 0, .3], [.2, .7, .1, .22], [-.2, .72, -.06, .23], [.05, .7, -.22, .21], [-.04, .68, .22, .21], [.08, 1.0, .04, .19]]) { const g = smooth(new T.IcosahedronGeometry(r * h, 2)); g.scale(1, .88, 1); leaf[k].add(g, R() < .5 ? '#ffffff' : '#ececec', x + dx * h, dy * h, z + dz * h); }
  };
  [[5.25, -4.3, 2.0], [4.75, -3.45, 1.6], [5.35, -2.3, 1.9], [4.55, -2.55, 2.1], [-5.4, -1.15, 1.35], [-.75, -2.95, 1.5], [.1, -3.05, 1.25]].forEach((a) => pine(...a));
  const xt = [-1.05, .95], fir = new Bag(); { const keep = sway.g.length; pine(xt[0], xt[1], 2.05); fir.g.push(...sway.g.splice(keep)); }
  [[-5.35, 2.6, .1, 0], [4.75, .75, 1.05, 0], [-.12, .22, 1.5, 2], [-2.15, 5.3, 1.35, 0], [2.4, 5.3, 1.4, 1], [4.4, 5.25, 1.3, 2], [-5.3, -1.6 + .75, .1, 1]].filter((a) => a[2] > .5).forEach((a) => oak(...a)); oak(-5.25, 2.95 - 2.25 - 1.05, 1.35, 1);
  for (let i = 0; i < 26; i++) { const x = (R() - .5) * 11, z = 5.05 + R() * .6; if (Math.abs(x + 2.1) > .3 && Math.abs(x - 2.4) > .3) hedge(x, z, .05 + R() * .05); }

  /* meshes */
  const std = (o) => new T.MeshStandardMaterial({ vertexColors: true, roughness: .86, ...o });
  root.add(solid.mesh(look(std(), { snow: 1 }))); root.add(road.mesh(look(std({ roughness: .8 }), { snow: .72, shine: 1 }), false));
  const grassMat = look(std(), { snow: 1 }); root.add(grass.mesh(grassMat, false));
  root.add(sway.mesh(look(std({ roughness: .9 }), { sway: 1, snow: .95 })));
  const bareM = bare.mesh(look(std(), { sway: 1, snow: .6 })); root.add(bareM);
  const leafM = leaf.map((b) => { const m = b.mesh(look(std({ roughness: .95 }), { sway: 1, snow: .9 })); root.add(m); return m; });
  const wm = new T.Mesh(mergeGeometries(win), look(std({ roughness: .22, metalness: .1 }), { windows: 1 })); wm.receiveShadow = true; root.add(wm);

  const crownM = crown.mesh(look(new T.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .1, emissive: '#ffab3d', emissiveIntensity: 0 }), { snow: .8 })); root.add(crownM);
  const whiteM = glow2.mesh(look(new T.MeshStandardMaterial({ vertexColors: true, roughness: .5, emissive: '#eef4ff', emissiveIntensity: 0 }), { snow: .5 })); root.add(whiteM);
  /* flowers for spring and summer: by the porch, the pond and the far sidewalk */
  { const fc = ['#ff8fb3', '#ffd95a', '#ffffff', '#c79bff', '#ff7a6b']; let i = 0; const f = (x, z) => { bloom.ball(.034 + R() * .016, fc[i++ % 5], x, .07 + R() * .05, z, 1, 1); };
    for (let k = 0; k < 16; k++) f(.3 + R() * .8, 1.5 + R() * .4); for (let k = 0; k < 14; k++) f(3.7 + R() * .9, 1.55 + R() * .35); for (let k = 0; k < 26; k++) { const a = R() * PI * 2; f(-3.55 + Math.cos(a) * 1.86, .25 + Math.sin(a) * 1.46); } for (let k = 0; k < 40; k++) f((R() - .5) * 11, 5.02 + R() * .62); }
  const bloomM = bloom.mesh(look(std(), {}), false); root.add(bloomM);

  /* pond water */
  const ws = new T.Shape(); for (let i = 0; i <= 40; i++) { const a = i / 40 * PI * 2, rr = 1 + Math.sin(a * 3) * .07, x = Math.cos(a) * 1.55 * rr, y = -Math.sin(a) * 1.18 * rr; i ? ws.lineTo(x, y) : ws.moveTo(x, y); }
  const water = new T.Mesh(new T.ShapeGeometry(ws, 24), new T.MeshStandardMaterial({ color: '#4bb3d6', roughness: .16, metalness: .05 })); water.rotation.x = -PI / 2; water.position.set(-3.55, .045, .25); water.receiveShadow = true; root.add(water);

  /* blue and white Hanukkah lights: along the roof lines of the house and around the gazebo */
  const strings = new T.Group(), pts = [];
  for (let i = 0; i <= 15; i++) for (const q of [-1, 1]) { const f = i / 15; if (f < 1 || q > 0) pts.push([hx + q * (gw / 2 + .07) * (1 - f), eave - .02 + sh2 - .09 + f * (pk - sh2 + .1), zf + .08]); }
  for (let i = 0; i <= 4; i++) for (const q of [-1, 1]) pts.push([hx + q * (.74 + i * .1), eave - .08, zf + .16]);
  for (let i = 0; i <= 9; i++) for (const q of [-1, 1]) { const f = i / 9; if (f < 1 || q > 0) pts.push([hx + w / 2 + .1, eave - .02 + f * (ridge - eave), zc + q * (D / 2 + .08) * (1 - f)]); }
  for (let i = 0; i <= 14; i++) pts.push([hx + w / 2 + .58, 1.57, p1 + (p0 - p1) * i / 14]);
  pts.forEach((p, i) => { pts[i] = HP(p); });
  for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2; pts.push([-4.75 + Math.cos(a) * .58, .74 - Math.abs(Math.sin(a * 4)) * .035, 1.65 + Math.sin(a) * .58]); }
  const cs = ['#2468ff', '#ffffff'].map(col), pos = new Float32Array(pts.length * 3), cc = new Float32Array(pts.length * 3), ps = new Float32Array(pts.length);
  pts.forEach((p, i) => { pos.set(p, i * 3); cs[i % 2].toArray(cc, i * 3); ps[i] = i * 1.7; });
  const xg = new T.BufferGeometry(); xg.setAttribute('position', new T.BufferAttribute(pos, 3)); xg.setAttribute('color', new T.BufferAttribute(cc, 3)); xg.setAttribute('ph', new T.BufferAttribute(ps, 1));
  const xm = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uNight: U.uNight, uPx: { value: 1 } }, vertexShader: `attribute float ph; attribute vec3 color; varying vec3 c; varying float t; uniform float uTime; uniform float uNight; uniform float uPx; void main(){ c = color; t = .72 + .28 * sin(uTime * 2.2 + ph); vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = uPx * mix(.17, .4, uNight) / -m.z; }`,
    fragmentShader: `varying vec3 c; varying float t; uniform float uNight; void main(){ float d = length(gl_PointCoord - .5) * 2.; float core = smoothstep(mix(.8, .36, uNight), mix(.6, .2, uNight), d), halo = pow(max(0., 1. - d), 2.) * .75 * uNight; vec3 k = mix(c, vec3(1.), core * .35); gl_FragColor = vec4(k * (core + halo) * t, core * t + halo * t * .35); }`, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor });
  strings.add(new T.Points(xg, xm));
  const firM = fir.mesh(look(std({ roughness: .9 }), { sway: 1, snow: .95 })); root.add(firM);
  /* the menorah, turned toward the street corner; candles fill from the right */
  const gold = new Bag(), flames = [], MK = 1.62, mg = new T.Group(); mg.position.set(xt[0], 0, xt[1]); mg.rotation.y = PI / 4; mg.scale.setScalar(MK); strings.add(mg);
  gold.box(.46, .05, .24, '#d9a93f', 0, 0, 0, 0, .015); gold.box(.32, .05, .17, '#e8bd55', 0, .05, 0, 0, .015); gold.cyl(.05, .075, .06, '#d9a93f', 0, .1, 0, 14); gold.cyl(.021, .027, .66, '#e8bd55', 0, .14, 0, 12); gold.ball(.042, '#f0ca68', 0, .32, 0, 1, 2); gold.ball(.036, '#f0ca68', 0, .5, 0, 1, 2);
  for (let i = 1; i <= 4; i++) { const g = new T.TorusGeometry(i * .098, .0185, 8, 32, PI); g.rotateZ(PI); gold.add(g, '#e8bd55', 0, .68, 0); }
  const wax = new Bag(); for (const i of [0, 4, 3, 2, 1, -1, -2, -3, -4]) { const y = i ? .68 : .79; gold.cyl(.029, .016, .05, '#f0ca68', i * .098, y, 0, 12); wax.cyl(.0125, .0125, .1, i % 2 ? '#ffffff' : '#3f7bff', i * .098, y + .045, 0, 10); const f = new T.Mesh(new T.SphereGeometry(.021, 12, 10), new T.MeshBasicMaterial({ color: '#ffd984' })); f.position.set(i * .098, y + .185, 0); f.userData.y = y + .145; flames.push(f); mg.add(f); }
  const goldM = gold.mesh(look(new T.MeshStandardMaterial({ vertexColors: true, roughness: .34, metalness: .25, emissive: '#c77a1e', emissiveIntensity: 0 }), { snow: .55 })); mg.add(goldM, wax.mesh(look(std(), { snow: 0 })));
  /* a glowing Star of David in the front gable */
  const starM = new T.MeshStandardMaterial({ color: '#2f6bff', roughness: .4, emissive: '#3f7dff', emissiveIntensity: 0 });
  for (const [x, y, z, q] of [[hx, eave + .84, zf + .055, .17]]) for (const up of [0, PI]) { const t = new T.Mesh(new T.TorusGeometry(q, .02, 6, 3), starM); t.position.set(x, y, z); t.rotation.z = PI / 2 + up; t.updateMatrix(); t.applyMatrix4(HM); strings.add(t); }
  /* a dreidel spinning on the lawn, nun gimel hei shin */
  const dr = new T.Group(), dm = std({ vertexColors: false, color: '#2f6bff', roughness: .4 }), dm2 = std({ vertexColors: false, color: '#f4f7ff', roughness: .5 }), put = (geo, mat, y) => { const q = new T.Mesh(geo, mat); q.position.y = y; q.castShadow = true; dr.add(q); return q; };
  put(new RoundedBoxGeometry(.34, .3, .34, 3, .035), dm, .37); { const g = new T.ConeGeometry(.23, .22, 4); g.rotateX(PI); g.rotateY(PI / 4); put(g, dm, .115); } put(new T.CylinderGeometry(.028, .028, .2, 10), dm2, .62); put(new T.SphereGeometry(.042, 12, 10), dm2, .73);
  ['\u05E0', '\u05D2', '\u05D4', '\u05E9'].forEach((ch, i) => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.font = 'bold 116px "Arial Hebrew", "New Peninim MT", Arial, "Noto Sans Hebrew", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const m = x.measureText(ch), up = m.actualBoundingBoxAscent, dn = m.actualBoundingBoxDescent; x.fillText(ch, 64, 64 + (up - dn) / 2); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const q = new T.Mesh(new T.PlaneGeometry(.25, .25), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .6, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .12 })), a = -i * PI / 2; q.position.set(Math.sin(a) * .1725, .37, Math.cos(a) * .1725); q.rotation.y = a; dr.add(q); });
  const spinner = new T.Group(); spinner.add(dr); spinner.position.set(-1.92, .02, 1.66); spinner.scale.setScalar(1.12); strings.add(spinner);
 root.add(strings);
  return { whiteM, crownM, bloomM, root, grassMat, bareM, leafM, water, lamps, lights: strings, xm, firM, flames, goldM, starM, dr, spinner, xt, chimney: HP([hx - .62, 2.82, zb + .55]), zS, porch: HP([hx, .95, zf + .34]), barn: barn.map(HP), entry: HP([px, .86, zf - 1.15]) };
}

/* ---------- things that move ---------- */
function movers(B) {
  const g = new T.Group(), std = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: .5, ...o });
  const car = (body) => {
    const c = new T.Group(), m = (geo, mat, x, y, z) => { const q = new T.Mesh(geo, mat); q.position.set(x, y, z); q.castShadow = true; c.add(q); return q; };
    m(new RoundedBoxGeometry(.92, .22, .42, 3, .08), std(body, { roughness: .35 }), 0, .2, 0); m(new RoundedBoxGeometry(.5, .2, .37, 3, .08), std('#26364d', { roughness: .15 }), -.04, .37, 0); m(new RoundedBoxGeometry(.4, .05, .35, 2, .02), std(body, { roughness: .35 }), -.04, .47, 0);
    const w = new T.CylinderGeometry(.085, .085, .06, 14).rotateX(PI / 2), wm = std('#23262d'); c.w = [[-.28, .2], [.28, .2], [-.28, -.2], [.28, -.2]].map(([x, z]) => m(w, wm, x, .1, z));
    c.hl = new T.MeshBasicMaterial({ color: '#fff3c8' }); c.tl = new T.MeshBasicMaterial({ color: '#ff3b30' }); for (const z of [-.13, .13]) { m(new T.SphereGeometry(.035, 8, 6), c.hl, .455, .21, z); m(new T.SphereGeometry(.03, 8, 6), c.tl, -.455, .21, z); }
    const beam = new T.Mesh(new T.PlaneGeometry(1.5, .75), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { a: U.uNight }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float a; void main(){ float s = 1. - u.x, w = smoothstep(.5 * (.35 + u.x * .65), 0., abs(u.y - .5)); gl_FragColor = vec4(vec3(1., .88, .6), w * s * s * a * .55); }' })); beam.rotation.x = -PI / 2; beam.position.set(1.2, .06, 0); c.add(beam);
    g.add(c); return c;
  };
  const cars = [car('#e5533d'), car('#f2b632')];
  const parked = car('#3f7fbf'); parked.position.set(4.75, .03, .62); parked.rotation.y = -PI / 2; parked.hl.color.set('#e9eef2'); parked.tl.color.set('#a8322b'); parked.children.at(-1).visible = false;
  parked.visible = false;
  /* someone out for a walk, with an umbrella when it rains */
  const who = new T.Group(), part = (geo, c, x, y, z) => { const q = new T.Mesh(geo, std(c, { roughness: .8 })); q.position.set(x, y, z); q.castShadow = true; who.add(q); return q; };
  part(new T.CapsuleGeometry(.085, .16, 4, 10), '#3c6db0', 0, .3, 0); part(new T.SphereGeometry(.082, 14, 12), '#c98f66', 0, .52, 0); part(new T.SphereGeometry(.086, 14, 8, 0, PI * 2, 0, PI * .5), '#3a2a22', 0, .53, 0);
  const legs = [part(new T.CapsuleGeometry(.032, .12, 3, 6), '#2b3345', .0, .11, .04), part(new T.CapsuleGeometry(.032, .12, 3, 6), '#2b3345', .0, .11, -.04)];
  const um = new T.Group(); const top = new T.Mesh(new T.ConeGeometry(.3, .16, 8, 1, true), std('#e0453a', { side: T.DoubleSide, roughness: .6 })); top.position.y = .82; top.castShadow = true; const st = new T.Mesh(new T.CylinderGeometry(.01, .01, .5, 5), std('#dddddd')); st.position.y = .62; um.add(top, st); um.position.x = .06; who.add(um);
  const dog = new T.Group(); const dp = (geo, c, x, y, z) => { const q = new T.Mesh(geo, std(c, { roughness: .9 })); q.position.set(x, y, z); q.castShadow = true; dog.add(q); }; dp(new RoundedBoxGeometry(.2, .1, .09, 2, .04), '#d9a566', 0, .13, 0); dp(new RoundedBoxGeometry(.1, .09, .085, 2, .035), '#d9a566', .13, .2, 0); for (const x of [-.07, .07]) for (const z of [-.028, .028]) dp(new T.CylinderGeometry(.014, .014, .09, 5), '#b98648', x, .045, z); dp(new T.CylinderGeometry(.01, .014, .1, 5).rotateZ(.8), '#d9a566', -.13, .2, 0); dog.position.set(.42, 0, .1); who.add(dog);
  g.add(who);
  /* ducks */
  const ducks = [0, 1].map((i) => { const k = new T.Group(); const b = new T.Mesh(new T.SphereGeometry(.09, 12, 8), std(i ? '#8b6a4a' : '#ffffff')); b.scale.set(1.35, .75, .9); const h = new T.Mesh(new T.SphereGeometry(.05, 10, 8), std(i ? '#2f7a55' : '#ffffff')); h.position.set(.1, .09, 0); const bk = new T.Mesh(new T.ConeGeometry(.018, .06, 6).rotateZ(-PI / 2), std('#f29b38')); bk.position.set(.165, .085, 0); k.add(b, h, bk); g.add(k); return k; });
  /* chimney smoke */
  const smoke = Array.from({ length: 6 }, () => { const q = new T.Mesh(new T.IcosahedronGeometry(.12, 2), new T.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: .5, roughness: 1, depthWrite: false })); g.add(q); return q; });
  return { g, cars, who, um, legs, ducks, smoke };
}

function clouds() {
  const g = new T.Group(), mat = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: .16 });
  const puff = (seed, s) => { const R = rng(seed), b = []; const n = 7; for (let i = 0; i < n; i++) { const t = i / (n - 1) - .5, r = (.42 - Math.abs(t) * .42 + R() * .1) * s, q = new T.IcosahedronGeometry(r, 3); q.translate(t * 2 * s, r * .5 + R() * .08 * s, (R() - .5) * .45 * s); b.push(q); } const m = new T.Mesh(mergeGeometries(b), mat); m.castShadow = true; return m; };
  const list = [[-3.4, 7.1, 1.5, 1.15, 31], [4.6, 6.5, -4.1, 1.05, 77], [-5.6, 6.9, .4, .8, 12], [3.7, 7.8, -4.0, .8, 55], [-1.4, 6.9, 4.3, .95, 91], [-5.2, 6.3, -1.4, .9, 8], [-4.6, 7.2, 4.2, 1.05, 40]].map(([x, y, z, s, k], i) => { const m = puff(k * 97 + 5, s); m.position.set(x, y, z); m.userData = { x, y, z, i, v: 0 }; g.add(m); return m; });
  return { g, mat, list };
}

function weather() {
  const g = new T.Group(), R = rng(5150), N = 900, A = 5.8, HT = 7.2;
  const lp = new Float32Array(N * 12), le = new Float32Array(N * 4), ld2 = new Float32Array(N * 4), ls = new Float32Array(N * 4), ix = [];
  for (let i = 0; i < N; i++) { const x = (R() * 2 - 1) * A, y = R() * HT, z = (R() * 2 - 1) * A, sd = R(); for (let k = 0; k < 4; k++) { lp.set([x, y, z], i * 12 + k * 3); le[i * 4 + k] = k >> 1; ld2[i * 4 + k] = k % 2 * 2 - 1; ls[i * 4 + k] = sd; } ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); }
  const lg = new T.BufferGeometry(); lg.setIndex(ix); for (const [n, v, k] of [['position', lp, 3], ['e', le, 1], ['side', ld2, 1], ['s', ls, 1]]) lg.setAttribute(n, new T.BufferAttribute(v, k));
  const rm = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uTime: U.uTime, a: { value: 0 }, w: U.uWind, c: { value: col('#e8f4ff') } }, vertexShader: `attribute float e; attribute float side; attribute float s; uniform float uTime; uniform float a; uniform float w; varying float o; void main(){ vec3 p = position; float sp = 9. + s * 4.; p.y = mod(p.y - uTime * sp, ${HT.toFixed(1)}); float L = .32 + s * .24; p.y += e * L; p.x -= e * L * w * .35; o = step(s, a * .8) * smoothstep(${HT.toFixed(1)}, 5.6, p.y) * mix(.8, .1, e); vec4 m = modelViewMatrix * vec4(p, 1.); m.x += side * .0135; gl_Position = projectionMatrix * m; }`, fragmentShader: 'uniform vec3 c; varying float o; void main(){ if (o < .01) discard; gl_FragColor = vec4(c, o); }' });
  const rain = new T.Mesh(lg, rm); rain.frustumCulled = false; g.add(rain);
  const M = 520, sp = new Float32Array(M * 3), ss = new Float32Array(M); for (let i = 0; i < M; i++) { sp.set([(R() * 2 - 1) * A, R() * HT, (R() * 2 - 1) * A], i * 3); ss[i] = R(); }
  const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3)); sg.setAttribute('s', new T.BufferAttribute(ss, 1));
  const sm = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, a: { value: 0 }, w: U.uWind, uPx: { value: 1 }, c: { value: col('#ffffff') } }, vertexShader: `attribute float s; uniform float uTime; uniform float a; uniform float w; uniform float uPx; varying float o; void main(){ vec3 p = position; p.y = mod(p.y - uTime * (.55 + s * .5), ${HT.toFixed(1)}); p.x += sin(uTime * .8 + s * 40.) * .25; p.z += cos(uTime * .6 + s * 23.) * .2; o = step(s, a) * smoothstep(${HT.toFixed(1)}, 6.2, p.y) * .95; vec4 m = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; gl_PointSize = uPx * (.07 + s * .09) / -m.z; }`, fragmentShader: 'uniform vec3 c; varying float o; void main(){ float d = length(gl_PointCoord - .5) * 2.; float k = o * smoothstep(1., .55, d); if (k < .01) discard; gl_FragColor = vec4(c, k); }' });
  const snow = new T.Points(sg, sm); snow.frustumCulled = false; g.add(snow);
  /* leaves or petals */
  const L = 60, lm = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .9 }), leaves = new T.InstancedMesh(new T.CircleGeometry(.055, 5), lm, L), ld = Array.from({ length: L }, () => [(R() * 2 - 1) * 5.4, R() * 3.2, (R() * 2 - 1) * 5.4, R() * 6, .25 + R() * .3]); leaves.frustumCulled = false; g.add(leaves);
  /* fireflies */
  const F = 34, fp = new Float32Array(F * 3), fs = new Float32Array(F); for (let i = 0; i < F; i++) { fp.set([(R() * 2 - 1) * 5.2, .25 + R() * 1.1, -1.5 + R() * 7], i * 3); fs[i] = R(); }
  const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(fp, 3)); fg.setAttribute('s', new T.BufferAttribute(fs, 1));
  const fm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: U.uTime, a: { value: 0 }, uPx: { value: 1 } }, vertexShader: 'attribute float s; uniform float uTime; uniform float a; uniform float uPx; varying float o; void main(){ vec3 p = position; p.x += sin(uTime * .5 + s * 60.) * .5; p.y += sin(uTime * .7 + s * 30.) * .2; p.z += cos(uTime * .4 + s * 90.) * .5; o = a * pow(max(0., sin(uTime * 1.1 + s * 50.)), 2.); vec4 m = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; gl_PointSize = uPx * .42 / -m.z; }', fragmentShader: 'varying float o; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.85, 1., .35), min(1., o * (pow(max(0., 1. - d), 3.) + smoothstep(.25, .1, d)))); }' });
  const flies = new T.Points(fg, fm); flies.frustumCulled = false; g.add(flies);
  /* a bolt from the big cloud */
  const bs = new T.Shape(); [[0, 0], [.28, 0], [.08, -.75], [.36, -.75], [-.3, -2.3], [-.02, -1.05], [-.3, -1.05]].forEach(([x, y], i) => i ? bs.lineTo(x, y) : bs.moveTo(x, y)); const bolt = new T.Mesh(new T.ShapeGeometry(bs), new T.MeshBasicMaterial({ color: '#fff2b0', transparent: true, side: T.DoubleSide })); bolt.position.set(3.1, 6.6, -1); bolt.rotation.y = PI / 4; g.add(bolt);
  return { g, rain, rm, snow, sm, leaves, lm, ld, flies, fm, bolt };
}
const glowTex = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); };

const LEAF = { winter: null, spring: ['#f6b3cb', '#a8d077', '#fbd3e0'], summer: ['#4f9d4c', '#66b054', '#3f8d4a'], fall: ['#e8792b', '#d2452d', '#f0b338'] };
const TURF = { winter: '#a7ab6a', spring: '#86c85a', summer: '#6bb84c', fall: '#a9b454' };

export function createWorld(canvas) {
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.setClearColor(0, 0);
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 5, 90), stage = new T.Group(); sc.add(stage);
  const B = buildWorld(), M = movers(B), C = clouds(), X = weather(); stage.add(B.root, M.g, C.g, X.g);
  const hemi = new T.HemisphereLight('#dff0ff', '#c79f7a', 1.5), sun = new T.DirectionalLight('#fff1d6', 3.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; sun.shadow.radius = 5; sc.add(hemi, sun, sun.target);
  const warm = [new T.PointLight('#ffb35c', 0, 5.5, 1.7), new T.PointLight('#ffc27a', 0, 4.6, 1.7), new T.PointLight('#ffc27a', 0, 4.6, 1.7), new T.PointLight('#ff9a6a', 0, 7, 1.6)]; warm[0].position.set(B.porch[0], .85, B.porch[2] + .25); warm[1].position.set(...B.lamps[0]); warm[2].position.set(...B.lamps[1]); warm[3].position.set(-3.55, 1.7, -3.2); warm.forEach((l) => stage.add(l)); const flame = new T.PointLight('#ffb04f', 0, 4.4, 1.7); flame.position.set(-.85, 1.65, 1.2); stage.add(flame);
  const gt = glowTex(), halos = [...B.lamps.map((p) => [p, 1.0, '#ffd08a']), [B.entry, .75, '#ffb560'], [[-4.4, 5.6, -4.4], 1.9, '#ffcf6a'], [[-4.75, .85, 1.65], 1.5, '#8db4ff'], ...B.barn.map((p) => [p, .55, '#ffc070']), [[2.05, 3.8, -4.6], 1.2, '#dfe9ff'], [[3.38, 3.8, -4.5], 1.2, '#dfe9ff'], [[-4.91, 4.68, -2.42], 1.25, '#ffd890'], [[-4.19, 4.68, -2.42], 1.25, '#ffd890'], [[-1.1, 5.5, -4.45], 1.1, '#ffcf6a'], [[.5, 5.35, -4.72], 1.3, '#a9c8ff'], [[-2.55, .95, -2.62], 2.1, '#ff7a66'], [[-1.05, 1.42, .95], 2.5, '#ffbf5e'], [[2, 2.86, .5], .95, '#5f92ff']].map(([p, s, c]) => { const q = new T.Sprite(new T.SpriteMaterial({ map: gt, color: c, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 })); q.position.set(...p); q.scale.setScalar(s); stage.add(q); return q; });
  const pool = new T.MeshBasicMaterial({ map: gt, color: '#ffb45e', transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); for (const [x, , z] of B.lamps) { const q = new T.Mesh(new T.PlaneGeometry(2.5, 2.5), pool); q.rotation.x = -PI / 2; q.position.set(x, .1, z); stage.add(q); }
  const shade = new T.Mesh(new T.PlaneGeometry(17, 17), new T.MeshBasicMaterial({ map: gt, color: '#1a2340', transparent: true, opacity: .3, depthWrite: false })); shade.rotation.x = -PI / 2; shade.position.y = -3.6; shade.renderOrder = -1; sc.add(shade);

  const now = { sun: .5, up: 1, night: 0, cloud: .2, gloom: 0, rain: 0, snow: 0, settled: 0, fog: 0, storm: 0, wind: .3, wet: 0 }, want = { ...now };
  let seas = '', xm = false, warmDay = false, yaw = .0, vy = 0, intro = 1, time = 0, last = 0, raf = 0, on = false, quiet = 0, W0 = 390, H0 = 700, top = .3, bot = .3, frames = 0, held = false, goal = null, slow = 0, still0 = 0, flash = 0, nextFlash = 3;
  const still = matchMedia('(prefers-reduced-motion: reduce)'); let motion = !still.matches; still.addEventListener?.('change', () => { motion = !still.matches; wake(); });
  const q = new T.Object3D();

  let candles = 8, K = 1, topTo = null, botTo = 0, Z = 1, TX = 0, TY = 0, base = 0;
  function frameCam() { if (Z === 1) { TX = W0 / 2; TY = H0 / 2; }
    cam.aspect = W0 / H0; const el = .5, room = clamp(1 - top - bot, .3, 1) * H0; /* fit the block, about 17.4 wide and 14.6 tall on screen, into the free band */
    const s = K > 1 ? Math.min(W0 / 17.3 * K, room / 14.1) : Math.min(W0 / 17.3, room / 14.4), dist = H0 / s / (2 * Math.tan(cam.fov * PI / 360));
    cam.position.set(Math.sin(PI / 4) * Math.cos(el), Math.sin(el), Math.cos(PI / 4) * Math.cos(el)).multiplyScalar(dist); cam.lookAt(0, 0, 0); cam.near = Math.max(1, dist - 25); cam.far = dist + 40;
    const mid = (top + (1 - top - bot) * .5 - .5) * H0; base = -mid - 1.75 * s; cam.setViewOffset(W0 * Z, H0 * Z, TX * Z - W0 / 2, (TY + base) * Z - H0 / 2, W0, H0); cam.updateProjectionMatrix();
    const px = Z * r.getPixelRatio() * H0 / (2 * Math.tan(cam.fov * PI / 360)); B.xm.uniforms.uPx.value = X.sm.uniforms.uPx.value = X.fm.uniforms.uPx.value = px;
  }
  function applySeason() {
    const L = LEAF[seas]; B.leafM.forEach((m, i) => { m.visible = !!L; if (L) m.material.color.set(L[i]); }); B.bareM.visible = !L; B.bloomM.visible = seas === 'spring' || seas === 'summer'; B.grassMat.color.set(TURF[seas]); B.lights.visible = xm; B.firM.visible = !xm;
    X.leaves.visible = seas === 'fall' || seas === 'spring'; if (L) for (let i = 0; i < 60; i++) X.leaves.setColorAt(i, col(seas === 'fall' ? L[i % 3] : i % 2 ? '#fbd3e0' : '#f6b3cb')); if (X.leaves.instanceColor) X.leaves.instanceColor.needsUpdate = true;
  }
  const c1 = new T.Color(), mix3 = (a, b, t) => c1.set(a).lerp(new T.Color(b), t).clone();
  function step(dt, jump) {
    if (topTo != null && (Math.abs(topTo - top) > .0004 || Math.abs(botTo - bot) > .0004)) { const e = jump || !motion ? 1 : 1 - Math.exp(-dt * 5); top = lerp(top, topTo, e); bot = lerp(bot, botTo, e); frameCam(); }
    const k = jump ? 1 : 1 - Math.exp(-dt * 5); for (const n in want) now[n] = lerp(now[n], want[n], n === 'sun' ? (Math.abs(want.sun - now.sun) > .3 ? 1 : k * 1.4 > 1 ? 1 : k * 1.4) : n === 'settled' || n === 'wet' ? (jump ? 1 : 1 - Math.exp(-dt * 1.6)) : k);
    const n = now.night, g = now.gloom, s = clamp(now.sun, 0, 1), low = 1 - Math.sin(s * PI);
    /* the sun swings from one side of the block to the other; the moon takes the night */
    const a = lerp(-.55, 2.15, s), e = lerp(.42, 1.12, Math.sin(s * PI)); if (n < .55) sun.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e) * .9 + .1).multiplyScalar(22); else sun.position.set(-7, 17, 11);
    const day = mix3('#fff0d2', '#ff9d5c', clamp(low * 1.25 - .25) * (1 - g)); sun.color.copy(day).lerp(new T.Color('#c9d6e4'), g * .8).lerp(new T.Color('#a3b6ff'), n);
    sun.intensity = lerp(lerp(3.4, 1.0, g), lerp(.85, .4, g), n) * clamp(Math.abs(n - .55) * 4.5);
    hemi.color.copy(mix3('#d9ecff', '#ffd2b8', clamp(low * 1.2 - .3) * (1 - g))).lerp(new T.Color('#aebdcc'), g * .7).lerp(new T.Color('#8593d6'), n); hemi.groundColor.set('#d2b08c').lerp(new T.Color('#8b93a0'), g * .7).lerp(new T.Color('#57507f'), n); hemi.intensity = lerp(lerp(1.8, 2.05, g), 1.45, n); B.crownM.material.emissiveIntensity = clamp(n * 1.1) * .62; B.whiteM.material.emissiveIntensity = (clamp(n * 1.1) * .62) * 1.25;
    U.uNight.value = clamp(n * 1.05 + g * .25); U.uHome.value = clamp(n * 1.2 + g * .55 + clamp(low * 2 - 1.2)); U.uSnow.value = clamp(now.settled * 1.15); U.uWet.value = now.wet; U.uWind.value = now.wind;
    const lv = [5.2, 4.2, 4.2, 5]; warm.forEach((l, i) => l.intensity = lv[i] * clamp(n * 1.2 + g * .2)); halos.forEach((h, i) => { h.material.opacity = clamp(n * 1.1 + g * .15) * [.75, .75, .75, .75, .6, .4, .55, .8, .8, .6, .6, .75, .75, .55, .4, .38, .62, .34][i]; }); halos[6].visible = xm; halos[16].visible = xm && candles >= 0; halos[16].material.opacity *= .35 + candles * .08; halos[17].visible = xm; flame.visible = xm; flame.intensity = xm ? clamp(n * 1.2 + g * .3) * (1.5 + candles * .32) * (motion ? 1 + Math.sin(time * 7.3) * .035 + Math.sin(time * 11.9) * .025 : 1) : 0; if (xm) { B.starM.emissiveIntensity = clamp(n * 1.1 + g * .25) * 1.35; B.goldM.material.emissiveIntensity = clamp(n) * .32; B.flames.forEach((f, i) => { f.visible = i <= candles && (i > 0 || candles > 0); const k = 1 + (motion ? Math.sin(time * 9 + i * 2.1) * .1 + Math.sin(time * 14.3 + i) * .06 : 0); f.scale.set(.95, 1.95 * k, .95); f.position.y = f.userData.y + .04 * k; f.position.x = (i ? [4, 3, 2, 1, -1, -2, -3, -4][i - 1] : 0) * .098 + (motion ? Math.sin(time * 3.1 + i * 1.7) * .0025 : 0); }); B.dr.rotation.y = motion ? time * 2.6 : .78; B.spinner.rotation.set(motion ? Math.sin(time * 1.25) * .07 : 0, 0, motion ? Math.cos(time * 1.25) * .07 : 0); } pool.opacity = clamp(n * 1.1 + g * .1) * .34;
    B.water.material.color.copy(mix3('#4bb8da', '#7d97a8', g * .7)).lerp(new T.Color('#1d3f7a'), n * .85).lerp(new T.Color('#dcecf5'), U.uSnow.value * .75);
    C.mat.color.copy(mix3('#ffffff', '#8f9bab', g * .85)).lerp(new T.Color('#8d94bd'), n * .8); C.mat.emissive.copy(C.mat.color); C.mat.emissiveIntensity = lerp(.2, .17, n);
    C.list.forEach((m) => { const d = m.userData, t = clamp(now.cloud * 8.2 - d.i * 1.05); d.v = jump ? t : lerp(d.v, t, k * .7); m.visible = d.v > .02; m.scale.setScalar(Math.max(.001, d.v)); m.position.x = d.x + Math.sin(time * .07 + d.i * 2) * .55; m.position.y = d.y + Math.sin(time * .35 + d.i) * .06; });
    X.rm.uniforms.a.value = now.rain; X.rain.visible = now.rain > .02; X.rm.uniforms.c.value.copy(mix3('#f4faff', '#9fc0ff', n)); X.sm.uniforms.a.value = clamp(now.snow); X.snow.visible = now.snow > .02;
    X.fm.uniforms.a.value = seas === 'summer' && warmDay && now.rain < .1 ? clamp(n * 1.4 - .4) : 0; X.flies.visible = X.fm.uniforms.a.value > .02;
    if (X.leaves.visible) { X.ld.forEach((o, i) => { const f = (o[1] - time * o[4]) % 3.2, y = f < 0 ? f + 3.2 : f; q.position.set(o[0] + Math.sin(time * .9 + o[3]) * .4, y + .05, o[2] + Math.cos(time * .7 + o[3]) * .3); q.rotation.set(time * 1.3 + o[3], o[3], time + o[3]); q.scale.setScalar(clamp(y * 3, 0, 1) * (1 - now.rain)); q.updateMatrix(); X.leaves.setMatrixAt(i, q.matrix); }); X.leaves.instanceMatrix.needsUpdate = true; }
    /* one soft flash now and then, never a strobe */
    X.bolt.visible = false; if (now.storm > .5) { if (motion) { nextFlash -= dt; if (nextFlash < 0) { flash = 1; nextFlash = 6 + (time * 7.3 % 5); } flash = Math.max(0, flash - dt * 1.7); X.bolt.visible = flash > .25; X.bolt.material.opacity = clamp(flash * 1.4); hemi.intensity += flash * 1.6; } else X.bolt.visible = true; }
    sc.fog = now.fog > .02 ? (sc.fog || new T.Fog('#dfe6ea')) : null; if (sc.fog) { const D = cam.position.length(); sc.fog.color.copy(mix3('#dfe6ea', '#3d4a72', n)); sc.fog.near = D - 9 / now.fog; sc.fog.far = D + 9 / now.fog + 3; }
    shade.material.opacity = lerp(.34, .5, n);
    /* traffic, a walker, ducks, smoke */
    M.cars.forEach((c, i) => { const v = i ? -1 : 1, sp = i ? .85 : 1.05, L = 14, x = ((time * sp + i * 6.2 + 6.7) % L) - 7, X0 = x * v, e2 = clamp((5.9 - Math.abs(x)) * 1.6); c.position.set(X0, .03, B.zS + v * .43); c.rotation.y = v > 0 ? 0 : PI; c.scale.setScalar(Math.max(.001, e2)); c.visible = e2 > .02; c.w.forEach((w) => w.rotation.z = -time * sp * 11); });
    { const L = 13, x = (time * .32 + 5.2) % L - 6.5, e2 = clamp((5.8 - Math.abs(x)) * 2); M.who.position.set(-x, .09, B.zS + 1.1); M.who.rotation.y = PI; M.who.scale.setScalar(Math.max(.001, e2)); const w = Math.sin(time * 6) * .5 * (motion ? 1 : 0); M.legs[0].rotation.z = w; M.legs[1].rotation.z = -w; const u = clamp(now.rain * 4 + now.snow * 2); M.um.scale.setScalar(Math.max(.001, u)); M.um.visible = u > .02; }
    M.ducks.forEach((d, i) => { const t = time * .16 + i * 2.6; d.position.set(-3.65 + Math.cos(t) * .8, .09 + Math.sin(time * 1.6 + i) * .008, .2 + Math.sin(t) * .55); d.rotation.y = -t - PI / 2; d.visible = now.settled < .5; });
    M.smoke.forEach((m, i) => { const f = (time * .16 + i / 6) % 1; m.position.set(B.chimney[0] + f * f * now.wind * 1.6, B.chimney[1] + f * 1.5, B.chimney[2]); m.scale.setScalar(.35 + f * 1.5); m.material.opacity = .5 * (1 - f) * clamp(f * 8); m.material.color.copy(C.mat.color); m.visible = seas !== 'summer'; });
    if (!held) { if (goal != null) yaw = lerp(yaw, goal, 1 - Math.exp(-dt * 1.5)); yaw += vy * dt; vy *= Math.exp(-dt * 2.4); if (Math.abs(vy) < .02) vy = 0; } if (intro > 0) intro = motion && !jump ? Math.max(0, intro - dt / 1.5) : 0;
    const ie = intro * intro * intro; stage.rotation.y = yaw - ie * .9; stage.scale.setScalar(1 - ie * .22); stage.position.y = (motion ? Math.sin(time * .8) * .09 : 0) - ie * 1.4;
  }
  function draw() { r.render(sc, cam); frames++; }
  /* it rests: full speed while something changes, gentler in steady weather, and stops after a while */
  function loop(t) {
    raf = requestAnimationFrame(loop); const dt = Math.min(.1, (t - last) / 1000 || .016); const busy = held || vy || intro > 0 || quiet < 2; if (!busy && dt < 1 / 32) return; last = t; quiet += dt;
    /* if the phone can't keep up, draw fewer pixels */
    if (busy && frames > 20) { slow = lerp(slow, dt, .06); if (slow > .03 && r.getPixelRatio() > 1 && ++still0 > 50) { r.setPixelRatio(Math.max(1, r.getPixelRatio() * .75)); r.setSize(W0, H0, false); frameCam(); still0 = 0; slow = .016; } }
    if (motion) time += dt * clamp((60 - quiet) / 2.5); U.uTime.value = time; step(dt); draw(); if (quiet > 60 || (!motion && quiet > 2)) { cancelAnimationFrame(raf); raf = 0; }
  }
  function wake() { quiet = 0; if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake(); });
  canvas.addEventListener('webglcontextrestored', wake);
  applySeason.call(null, seas = 'winter');
  return {
    set(p, jump) { const { season, lights, candles: cn, warm: wd, ...rest } = p; if (cn != null && cn !== candles) { candles = cn; wake(); } for (const n in rest) if (n in want) want[n] = rest[n]; warmDay = !!wd; if (season && (season !== seas || lights !== xm)) { seas = season; xm = !!lights; applySeason(); } if (jump) step(.016, true); else if (Object.keys(rest).some((n) => n in want && Math.abs(want[n] - now[n]) > .02)) wake(); },
    intro() { step(.016, true); intro = 1; r.compile(sc, cam); wake(); }, wake, aim(y) { if (goal != null && y == null) goal = 0; else goal = y; if (y == null) setTimeout(() => { goal = null; }, 2500); wake(); },
    resize(w, h, t, b, k = 1) { if (!w || !h) return; K = k;
      /* only the free band changed (a longer sentence, an alert): ease to the new size instead of jumping */
      if (w === W0 && h === H0 && topTo != null) { if (Math.abs(topTo - t / h) + Math.abs(botTo - b / h) > .0005) { topTo = t / h; botTo = b / h; wake(); } return; }
      topTo = t / h; botTo = b / h; W0 = w; H0 = h; top = t / h; bot = b / h; r.setSize(w, h, false); frameCam(); wake(); },
    start() { on = true; wake(); }, stop() { on = false; cancelAnimationFrame(raf); raf = 0; },
    hold(v) { held = v; if (v) { vy = 0; goal = null; } wake(); }, drag(dx) { yaw += dx * .0095; wake(); }, fling(v) { vy = clamp(v * .0095, -7, 7); wake(); }, face() { const t = PI * 2; yaw = ((yaw + PI) % t + t) % t - PI; vy = -yaw * 2.4; wake(); }, turn(a) { vy = a * 2.4; wake(); },
    film(z, p) { Z = 1; frameCam(); if (p && z > 1.0001) { const v = new T.Vector3(p[0], p[1], p[2]).applyMatrix4(stage.matrixWorld).project(cam), k = (z - 1) / (p[3] - 1); const hx = (v.x + 1) / 2 * W0, hy = (1 - v.y) / 2 * H0, e = Math.min(1, k); TX = W0 / 2 + (hx - W0 / 2) * e; TY = H0 / 2 + (hy - H0 / 2) * e; Z = z; frameCam(); } },
    info: () => ({ frames, resting: !raf, calls: r.info.render.calls, tris: r.info.render.triangles, yaw }), pose(t, y = 0) { time = t; U.uTime.value = t; yaw = y; vy = 0; intro = 0; step(.016, true); intro = 0; stage.rotation.y = y; stage.scale.setScalar(1); draw(); }
  };
}

/* A small floating block of Atlanta: a house on a tree lined street, a neighborhood green, a subway below, and Atlanta landmarks behind it.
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
      varying vec3 vUp; varying float vLit; ${o.self ? 'varying vec3 vP;' : ''} uniform float uTime; uniform float uWind; ${o.windows ? 'attribute float lit;' : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      vUp = normalize(mat3(modelMatrix) * objectNormal); ${o.self ? 'vP = position;' : ''} vLit = ${o.windows ? 'lit' : '0.'};`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${o.sway ? `float sw = max(0., position.y - .35) * uWind * .05; transformed.x += sin(uTime * 1.7 + position.x * .9 + position.z) * sw; transformed.z += cos(uTime * 1.3 + position.z * .8) * sw * .7;` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vUp; varying float vLit; ${o.self ? 'varying vec3 vP;' : ''} uniform float uSnow; uniform float uWet; uniform float uNight; uniform float uHome;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float up = smoothstep(.3, .72, normalize(vUp).y);
      ${o.windows ? '' : `diffuseColor.rgb *= 1. - .3 * uWet * up;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .96, 1.), up * uSnow * ${(o.snow ?? 1).toFixed(2)});`}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .28, uWet * up * ${o.shine ? '1.' : '.45'});`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${o.self ? `float lamp = ${o.pools ? `.5 + .5 * pow(.5 + .5 * cos((abs(vP.x) > abs(vP.z) ? vP.z : vP.x) * 6.2832 / 1.4), 1.5)` : '1.'};
      totalEmissiveRadiance += vColor.rgb * ${o.pools ? 'vec3(1., .82, .58)' : 'vec3(1., .92, .82)'} * lamp * mix(${o.self[0].toFixed(2)}, ${o.self[1].toFixed(2)}, uNight);` : ''}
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

function buildWorld(opt) {
  const root = new T.Group(), solid = new Bag(), road = new Bag(), grass = new Bag(), win = [], sway = new Bag(), bare = new Bag(), crown = new Bag(), glow2 = new Bag(), bloom = new Bag(), leaf = [new Bag(), new Bag(), new Bag()], R = rng(20261224);
  const S = 6;

  /* the block: turf, soil and rock */
  const N0 = -4.3, N1 = 3.0, NZ = 4.97; /* the open station cut in the front edge */
  const slab = (s, r, cutout) => { const p = new T.Shape(), h = s; p.moveTo(-h + r, -h); if (cutout) { p.lineTo(N0 - .1, -h); p.lineTo(N0 - .1, -NZ + .11); p.lineTo(N1 + .1, -NZ + .11); p.lineTo(N1 + .1, -h); } p.lineTo(h - r, -h); p.quadraticCurveTo(h, -h, h, -h + r); p.lineTo(h, h - r); p.quadraticCurveTo(h, h, h - r, h); p.lineTo(-h + r, h); p.quadraticCurveTo(-h, h, -h, h - r); p.lineTo(-h, -h + r); p.quadraticCurveTo(-h, -h, -h + r, -h); return p; };
  const plate = (bag, s, r, y, h, c, bev = .06, cutout = false) => { const g = new T.ExtrudeGeometry(slab(s - bev, r, cutout), { depth: h - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 14 }); g.rotateX(-PI / 2); bag.add(g, c, 0, y - h + bev, 0); };
  const st = opt.station, tun = new Bag(), stn = new Bag(), dry = new Bag(), Q = rng(777), TOP = -.6, FLOOR = -1.4;
  plate(grass, S, .75, 0, .3, '#ffffff', .09, st);
  plate(solid, S - .05, .75, -.27, .28, '#9a6240', .05, st); plate(solid, S - .02, .75, -.52, .1, '#d5d0c5', .02, st); plate(solid, S - .02, .75, FLOOR, .1, '#9a9488', .02); plate(solid, S - .08, .75, FLOOR - .08, .42, '#8a5437'); plate(solid, S - .16, .8, FLOOR - .48, .32, '#643b2a', .1);
  for (let i = 0; i < 46; i++) { const e = Math.floor(R() * 4), t = (R() - .5) * 10.4, yr = R(), y = i % 3 ? FLOOR - .17 - yr * .28 : -.38 - yr * .08, q = i % 3 ? S - .08 : S - .05, x = e < 2 ? t : (e === 2 ? q : -q), z = e < 2 ? (e ? q : -q) : t; const g = new T.IcosahedronGeometry((.07 + R() * .1) * (i % 3 ? 1 : .55), 1); g.scale(1.3, .8, 1); if (!(st && !(i % 3) && z > 5 && x > N0 - .15 && x < N1 + .15)) solid.add(g, ['#c9a17c', '#b98c68', '#a97a5a', '#d8b996'][i % 4], x, y, z, R() * 3); }

  /* the subway: a tunnel that runs round inside the block, cut open along its edge */
  const std = (o) => new T.MeshStandardMaterial({ vertexColors: true, roughness: .86, ...o });
  const TQ = 5.64, TR0 = 1.5, glowT = new Bag(), sgn = new Bag(), boards = [], neon = [], neonM = []; let bulbM, wheel; const cloths = [];
  { const rr = (h, q) => { const p = new T.Path(), a = h - q; p.moveTo(-a, -h); p.lineTo(a, -h); p.absarc(a, -a, q, -PI / 2, 0); p.lineTo(h, a); p.absarc(a, a, q, 0, PI / 2); p.lineTo(-a, h); p.absarc(-a, a, q, PI / 2, PI); p.lineTo(-h, -a); p.absarc(-a, -a, q, PI, PI * 1.5); return p; };
    const ring = (bag, h, q, th, y, ht, c) => { const p = new T.Shape(rr(h, q).getPoints(10)); p.holes.push(new T.Path(rr(h - th, Math.max(.05, q - th)).getPoints(10))); const g = new T.ExtrudeGeometry(p, { depth: ht, bevelEnabled: false }); g.rotateX(-PI / 2); bag.add(g, c, 0, y, 0); };
    /* core wall, floor bed, rails, third rail */
    ring(tun, 4.955, .85, .3, FLOOR, TOP - FLOOR, '#c9bfae'); ring(tun, 4.975, .87, .3, FLOOR + .5, .07, '#e58a35'); ring(tun, 5.93, .72, .95, FLOOR - .02, .03, '#4d4842');
    for (const [o, q] of [[-.13, .03], [.13, .03]]) ring(tun, TQ + o + q / 2, TR0 + o + q / 2, q, FLOOR + .035, .04, '#dfe3e6'); ring(tun, TQ + .23, TR0 + .23, .025, FLOOR + .03, .05, '#c79a3a');
    const at = (u, fn) => { for (let k = 0; k < 4; k++) fn(u, k); }, spin = (x, z, k) => { for (let i = 0; i < k; i++) [x, z] = [z, -x]; return [x, z]; };
    const a = TQ - TR0; for (let i = 0; i < 38; i++) at(-a + (i + .5) * 2 * a / 38, (u, k) => { const [x, z] = spin(u, TQ, k); tun.box(k % 2 ? .4 : .09, .03, k % 2 ? .09 : .4, '#7d6650', x, FLOOR + .008, z, 0, 0); }); for (let i = 0; i < 10; i++) at((i + .5) / 10 * PI / 2, (t, k) => { const [x, z] = spin(a + Math.sin(t) * TR0, a + Math.cos(t) * TR0, k); tun.box(.09, .03, .4, '#7d6650', x, FLOOR + .008, z, t + k * PI / 2, 0); });
    /* ceiling lights and slim columns on the open edge */
    for (let i = -4; i <= 4; i++) at(i * 1.4, (u, k) => { if (Math.abs(u) > 5.2 || (st && !k && u > N0 - .1 && u < N1 + .1)) return; const [x, z] = spin(u, 5.72, k); glowT.box(k % 2 ? .07 : .5, .025, k % 2 ? .5 : .07, '#fff1d2', x, TOP - .045, z, 0, .008); });
    for (let i = -2; i <= 2; i++) at(i * 2.36 + (st ? 0 : 0), (u, k) => { if (st && !k && u > N0 && u < N1) return; const [x, z] = spin(u, 5.91, k); tun.box(.1, TOP - FLOOR + .02, .1, '#ddd7ca', x, FLOOR - .01, z, 0, .02); tun.box(.17, .06, .17, '#ddd7ca', x, TOP - .06, z, 0, .015); });
  }
  if (st) { /* an open air station: brick platform, orange signs, a stair up to the sidewalk */
    const L = N1 - N0, cx = (N0 + N1) / 2, PY = -1.13, zw = NZ, ze = 5.385, sg = '#b9bec3';
    stn.box(L, -FLOOR + .01, .12, '#d3cdc0', cx, FLOOR, zw - .035, 0, 0); for (let x = N0 + .3; x < N1; x += .55) stn.box(.045, -PY - .02, .03, '#aea799', x, PY, zw + .035, 0, .006); stn.box(L, .1, .035, '#8d3f2b', cx, -.86, zw + .032, 0, 0); stn.box(L, .02, .04, '#e58a35', cx, -.77, zw + .032, 0, 0); stn.box(L, .07, .1, '#ded9cd', cx, -.055, zw + .02, 0, .012);
    stn.box(L, PY - FLOOR - .02, ze - zw, '#b8b1a4', cx, FLOOR, (zw + ze) / 2, 0, 0); { const pc = ['#a9563f', '#b4614a', '#9c4d39', '#ab5c45']; for (let x = N0 + .06; x < N1; x += .12) for (let j = 0; j < 3; j++) stn.box(.112, .02, .1, pc[Math.floor(Q() * 4)], x, PY - .02, zw + .1 + j * .108 - .02, 0, 0); } stn.box(L, .026, .065, '#f3f0e6', cx, PY - .022, ze - .035, 0, 0); stn.box(L, .012, .02, '#f0b93a', cx, PY + .001, ze - .075, 0, 0);
    /* portals at both ends */
    for (const [x, e] of [[N0, 1], [N1, -1]]) { stn.box(.16, -TOP + .03, S - NZ - .03, '#cfc9bc', x - e * .04, TOP - .02, (NZ + S) / 2 - .015, 0, .012); stn.box(.03, .05, S - NZ - .05, '#e58a35', x + e * .045, -.32, (NZ + S) / 2 - .02, 0, 0); tun.box(.03, TOP - FLOOR, .42, '#3b3733', x - e * .5, FLOOR, 5.18, 0, 0); }
    /* railing along the sidewalk */
    for (let x = -2.75; x <= N1 + .01; x += .41) dry.box(.02, .28, .02, '#4c525c', x, 0, zw - .015, 0, 0); dry.box(N1 + 2.77, .025, .03, '#4c525c', (N1 - 2.75) / 2, .27, zw - .015, 0, .008); dry.box(N1 + 2.77, .014, .014, '#7b828d', (N1 - 2.75) / 2, .15, zw - .015, 0, 0);
    /* stair and its glass vault */
    const s0 = N0 + .12, n = 11, sw = .115; for (let i = 0; i < n; i++) stn.box(sw + .01, .03 + (n - i) * -PY / (n + 1) - 0, .27, i % 2 ? '#cfcabd' : '#c4beb1', s0 + i * sw, PY, zw + .19, 0, .006);
    { const g = new T.BoxGeometry(1.62, .022, .022); g.rotateZ(-Math.atan2(-PY, n * sw)); dry.add(g, sg, s0 + n * sw / 2, PY / 2 + .3, zw + .335); }
    for (let i = 0; i < 5; i++) { const g = new T.TorusGeometry(.2, .012, 6, 16, PI); g.rotateY(PI / 2); dry.add(g, '#e8ecef', s0 - .02 + i * .27, .3, zw + .17); for (const q of [-.2, .2]) dry.cyl(.012, .012, .32, '#e8ecef', s0 - .02 + i * .27, 0, zw + .17 + q, 6); } { const g = new T.CylinderGeometry(.2, .2, 1.08, 20, 1, true, 0, PI); g.rotateZ(PI / 2); g.translate(s0 + .52, .3, zw + .17); const gm = new T.MeshStandardMaterial({ color: '#cfe9f7', roughness: .1, transparent: true, opacity: .34, side: T.DoubleSide, depthWrite: false, emissive: '#ffd9a0', emissiveIntensity: 0 }); gm.userData = { d: 0, n: .3 }; neonM.push(gm); neon.push(new T.Mesh(g, gm)); } dry.box(1.08, .016, .016, '#e8ecef', s0 + .52, .492, zw + .17, 0, 0);
    /* signs, benches, lamps */
    for (const x of [-1.62, 1.42]) { for (const q of [-.68, .68]) stn.cyl(.022, .022, .66, sg, x + q, PY, zw + .19, 10); stn.box(1.4, .035, .05, sg, x, PY + .645, zw + .19, 0, .014); stn.box(1.32, .235, .045, '#d8641f', x, PY + .405, zw + .19, 0, .01); boards.push([x, PY + .5225, zw + .216]); }
    for (const x of [-.35, 2.55]) { stn.box(.4, .04, .13, '#55504e', x, PY + .09, zw + .15, 0, .01); stn.box(.12, .09, .08, '#a9563f', x, PY, zw + .15, 0, .006); }
    for (const x of [-2.55, -.72, .55, 2.85]) { stn.cyl(.012, .016, .62, '#4a4f57', x, PY, zw + .1, 7); glowT.box(.16, .025, .06, '#fff1d2', x, PY + .62, zw + .13, 0, .008); }
    /* people waiting */
    [[-2.2, '#3c6db0', '#c98f66'], [-1.3, '#e0b23c', '#8a5a3c'], [-1.13, '#7d4fa0', '#e0b08c'], [.1, '#2f7a55', '#c98f66'], [.95, '#d8483c', '#6e4630'], [2.1, '#eceff2', '#e0b08c'], [2.26, '#39424f', '#8a5a3c']].forEach(([x, c, k], i) => { const z = zw + .23 + (i % 3) * .035; for (const q of [-.018, .018]) stn.cyl(.014, .014, .13, '#2b3345', x + q, PY, z, 6); stn.add(new T.CapsuleGeometry(.04, .085, 3, 8), c, x, PY + .19, z); stn.ball(.036, k, x, PY + .305, z, 1, 1); stn.add(new T.SphereGeometry(.038, 8, 6, 0, PI * 2, 0, PI * .5), ['#2b1d16', '#5a3a24', '#191512'][i % 3], x, PY + .31, z); });
  }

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
    const g = new T.ExtrudeGeometry(sh, { depth: .035, bevelEnabled: false }); g.rotateX(-PI / 2); road.add(g, '#43454b', 0, 0, 0);
    const tone = ['#63656c', '#6e7077', '#595b62', '#777980'], W0 = .074, ca = Math.SQRT1_2; for (let a = -40; a < 40; a++) for (let b = -40; b < 40; b++) { const k = (((a - b) % 4) + 4) % 4; if (k !== 0 && k !== 3) continue; const u = (a + (k ? .5 : 1)) * W0, v = (b + (k ? 1 : .5)) * W0, x = hx + .1 + (u - v) * ca, z = 1.35 + (u + v) * ca; if (z < zf - .03 || z > 2.02) continue; const [l, r2] = L(z); if (x < l + .045 || x > r2 - .045) continue; road.box(k ? W0 - .009 : W0 * 2 - .009, .012, k ? W0 * 2 - .009 : W0 - .009, tone[Math.floor(Q() * 4)], x, .034, z, -PI / 4, 0); } for (let z = zf + .08; z < 2.0; z += .152) { const [l, r2] = L(z), [l2, r3] = L(z + .01); road.box(.07, .015, .142, tone[Math.floor(Q() * 4)], l + .035, .034, z, Math.atan2(l2 - l, .01), 0); road.box(.07, .015, .142, tone[Math.floor(Q() * 4)], r2 - .035, .034, z, Math.atan2(r3 - r2, .01), 0); }
    /* walk along the right side to the front door */
    road.box(.5, .035, 1.5, '#43454b', hx + w / 2 + .27, 0, zf - .62, 0, 0); for (let z = zf - 1.32; z < zf + .1; z += .1) for (let i = 0; i < 3; i++) road.box(.146, .012, .086, tone[Math.floor(R() * 4)], hx + w / 2 + .11 + i * .158, .034, z, 0, 0);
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
  if (!opt.old) { // Mercedes-Benz Stadium: faceted silver bowl under a pinwheel roof of eight petals
    const x = -2.55, z = -2.62, q = 1.0; oct(solid, .88, .95, .3, '#4f6a7d', x, 0, z); oct(solid, .95, q, .34, '#aab5be', x, .28, z); oct(solid, q, .3, .14, '#8d99a4', x, .6, z);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4, P = (t, rr, y) => new T.Vector3(Math.sin(t) * rr, y, Math.cos(t) * rr), A = P(a, q + .02, .63), Bq = P(a + PI / 4, q + .02, .74), C2 = P(a + PI * .62, .17, .93), g = new T.BufferGeometry(), dn = new T.Vector3(0, -.05, 0), t = [A, Bq, C2], u = t.map((v) => v.clone().add(dn)), f = [t[0], t[1], t[2], u[0], u[2], u[1]]; for (let k = 0; k < 3; k++) { const l = (k + 1) % 3; f.push(t[k], u[k], u[l], t[k], u[l], t[l]); } g.setFromPoints(f); g.computeVertexNormals(); solid.add(g, i % 2 ? '#e9eff2' : '#b9c6cf', x, 0, z); }
    for (let i = 0; i < 8; i++) { const a = i * PI / 4, ap = .95 * Math.cos(PI / 8); for (const u of [-1, 0, 1]) pane(.19, .16, x + Math.sin(a) * (ap - .025) + Math.cos(a) * u * .22, .15, z + Math.cos(a) * (ap - .025) - Math.sin(a) * u * .22, a, R() * .8, '#9dbdd0'); } oct(glow2, .15, .15, .02, '#ffffff', x, .92, z);
    solid.box(2.3, .03, 2.3, '#c9c4b8', x, -.005, z, 0, .3);
  }

  solid.m = HM;
  /* the house: a white modern farmhouse with a steep front gable */
  const wall = '#fdfcf9', batten = '#e9e7e1', trim = '#ffffff', shingle = '#565660', black = '#26282e', stone = '#e4ded1', glass = '#6f8da3';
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
  for (let i = 0; i < 4; i++) { const pw = gwid / 4, x = hx - gwid / 2 + pw * (i + .5), lw = pw - .07; pane(lw, .115, x, .07 + gh - .095, zf + .048, 0, 2, glass); for (const q of [-1, 1]) solid.box(.013, gh - .23, .014, '#eceae5', x + q * pw / 6, .11, zf + .046, 0, 0); for (let j = 1; j < 2; j++) solid.box(.013, .115, .014, trim, x - lw / 2 + lw * j / 2, .07 + gh - .152, zf + .05, 0, 0); solid.box(lw, .013, .014, trim, x, .07 + gh - .102, zf + .05, 0, 0);
    for (const s of [-1, 1]) solid.box(.036, gh, .032, trim, x + s * (pw / 2 - .018), .07, zf + .048, 0, .004); solid.box(pw, .045, .032, trim, x, .07, zf + .048, 0, .004); solid.box(pw, .045, .032, trim, x, .07 + gh - .2, zf + .048, 0, .004); solid.box(pw, .034, .032, trim, x, .07 + gh - .034, zf + .048, 0, .004);
  }
  for (const q of [-.034, .034]) { solid.box(.011, .115, .02, black, hx + q, .33, zf + .07, 0, .003); for (const y of [.325, .435]) solid.box(.018, .018, .014, black, hx + q, y, zf + .066, 0, .004); }
  for (const s of [-1, 1]) { solid.box(.15, .19, .05, '#cfc8ba', hx + s * (w / 2 - .075), .0, zf + .02, 0, .004); for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) solid.box(.068, .026, .056, ['#efeadf', '#e6e0d3', '#f3efe6'][(i + j) % 3], hx + s * (w / 2 - .075) + (j - .5) * .073 + (i % 2 ? .004 : -.004), .003 + i * .0312, zf + .02, 0, .004); }
  /* black barn lights and downspouts */
  const barn = [-.5, .5].map((x) => { solid.box(.022, .022, .09, black, hx + x, 1.04, zf + .05, 0, 0); solid.add(new T.CylinderGeometry(.022, .058, .06, 12), black, hx + x, 1.0, zf + .1); return [hx + x, .96, zf + .12]; });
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
  /* cloth that hangs from one edge and moves with the wind */
  const cloth = (nu, nv, at, mat, place) => { const g = new T.PlaneGeometry(1, 1, nu, nv), P = g.attributes.position, uv = g.attributes.uv, v3 = new T.Vector3(), m = new T.Mesh(g, mat); m.castShadow = true; m.frustumCulled = false; if (place) m.applyMatrix4(place); neon.push(m); cloths.push((t, w) => { for (let i = 0; i < P.count; i++) { at(uv.getX(i), uv.getY(i), t, w, v3); P.setXYZ(i, v3.x, v3.y, v3.z); } P.needsUpdate = true; g.computeVertexNormals(); }); return m; };
  /* the flag on the front of the garage */
  { const A = new T.Vector3(hx - .925, .905, zf + .03), d = new T.Vector3(-.3, .68, .67).normalize(), LP = .8, pole = new T.CylinderGeometry(.0085, .0095, LP, 8); pole.translate(0, LP / 2, 0); pole.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d)); solid.add(pole, '#c9ccd0', A.x, A.y, A.z); solid.ball(.02, '#e8bd55', A.x + d.x * LP, A.y + d.y * LP, A.z + d.z * LP, 1, 2); solid.box(.04, .06, .03, '#4a4f57', A.x, A.y - .035, zf + .014, 0, .006); { const g = new T.CylinderGeometry(.016, .016, .07, 10); g.translate(0, .03, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d)); solid.add(g, '#4a4f57', A.x, A.y, A.z); }
    const k = document.createElement('canvas'); k.width = 760; k.height = 400; const x = k.getContext('2d'), sh = 400 / 13; for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? '#fbfaf6' : '#b81f35'; x.fillRect(0, i * sh, 760, sh + 1); } x.fillStyle = '#27376b'; x.fillRect(0, 0, 304, sh * 7);
    x.fillStyle = '#ffffff'; const star = (cx, cy, r2) => { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, q = i % 2 ? r2 * .4 : r2; x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.fill(); }; for (let r2 = 0; r2 < 9; r2++) for (let c = 0; c < (r2 % 2 ? 5 : 6); c++) star(304 / 12 * (1 + c * 2 + (r2 % 2)), sh * 7 / 10 * (r2 + 1), 13);
    const t = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const fm = new T.MeshStandardMaterial({ map: t, side: T.DoubleSide, roughness: .85, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .03 }); fm.userData = { d: .04, n: .42 }; neonM.push(fm);
    const n = new T.Vector3().crossVectors(d, new T.Vector3(0, -1, 0)).normalize(), f = new T.Vector3(); cloth(20, 12, (u, v, tm, w, o) => { const s = .385 + v * .39, drift = .22 + w * .75; f.set(-.55 * drift, -1, .32 * drift).normalize(); const L = u * .64, wob = Math.sin(v * 7.5 + u * 2.6 - tm * (1.3 + w * 3)) * .032 * Math.pow(u, .7) + Math.sin(u * 7 - tm * (1.8 + w * 4) + v * 2) * (.006 + w * .03) * u; o.copy(A).addScaledVector(d, s - u * .05 * (1 - v)).addScaledVector(f, L).addScaledVector(n, wob); o.z = Math.max(o.z, zf + .05); }, fm, HM);
  }
  solid.m = null;
  solid.box(.05, .42, .05, '#6b5442', 4.25, 0, 2.0); solid.box(.16, .14, .28, '#2f5d8a', 4.25, .4, 2.0, 0, .06); solid.box(.02, .1, .05, '#e2492b', 4.35, .5, 2.05);
  solid.cyl(.07, .08, .24, '#d8402f', -.25, .0, 1.9, 10); solid.ball(.075, '#d8402f', -.25, .26, 1.9); solid.cyl(.03, .03, .22, '#d8402f', -.25, .12, 1.9, 8);
  if (!opt.full) {  for (let i = 0; i < 17; i++) solid.box(.105, .42 + (i % 2) * .012, .03, i % 3 ? '#c99f6c' : '#bd925f', 3.98 + i * .098, 0, -1.72, 0, .008); for (let i = 0; i < 13; i++) solid.box(.03, .42 + (i % 2) * .012, .105, i % 3 ? '#c99f6c' : '#bd925f', 5.6, 0, -1.66 + i * .113, 0, .008); for (const x of [4.0, 4.8, 5.6]) solid.box(.06, .5, .06, '#b0854f', x, 0, -1.72, 0, .01); }

  /* the green: a big shade oak in a round of brick, string lights, winding paths, benches and cherry trees */
  const GC = [-3.95, .42], red = '#d3281f', cream = '#fbf6ea', props = {}, GB = [];
  const nm = (c, d, n, o = {}) => { const m = new T.MeshStandardMaterial({ color: c, emissive: c, roughness: .4, emissiveIntensity: d, ...o }); m.userData = { d, n }; neonM.push(m); return m; };
  const nRed = nm('#ff3528', .25, 1.7), nWarm = nm('#ffe2a6', .3, 1.25), nBlue = nm('#49c6ff', .25, 1.3), nLight = nm('#fff0cf', .75, 1.1);
  const nb = { red: new Bag(), warm: new Bag(), blue: new Bag() };
  { const [gx, gz] = GC, wood = '#a8754a', woodD = '#8d5f3a', iron = '#39404b';
    /* paths, laid as curved strips with a paler edge */
    const strip = (P, w, y, h, c, bag) => { const cv = new T.CatmullRomCurve3(P.map(([a, b]) => new T.Vector3(a, 0, b))), n = 40, l = [], r2 = []; for (let i = 0; i <= n; i++) { const p = cv.getPoint(i / n), t = cv.getTangent(i / n); l.push([p.x + t.z * w / 2, p.z - t.x * w / 2]); r2.push([p.x - t.z * w / 2, p.z + t.x * w / 2]); } const s = new T.Shape(); [...l, ...r2.reverse()].forEach(([a, b], i) => i ? s.lineTo(a, -b) : s.moveTo(a, -b)); const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.rotateX(-PI / 2); bag.add(g, c, 0, y, 0); return cv; };
    const walks = [[[-3.02, 2.1], [-3.12, 1.62], [-3.5, 1.2], [-3.8, .9]], [[-3.3, .42], [-2.72, .12], [-2.1, .22], [-1.72, .72], [-1.52, 1.4], [-1.5, 2.1]], [[-4.5, .1], [-4.95, -.42], [-5.4, -.62], [-5.9, -.62]]];
    walks.forEach((P) => { strip(P, .37, -.004, .018, '#b9ad99', solid); const cv = strip(P, .3, .002, .02, '#ddd3c0', road), n = Math.round(cv.getLength() / .15); for (let i = 1; i < n; i++) { const p = cv.getPoint(i / n), t = cv.getTangent(i / n); road.box(.3, .003, .009, '#c3b8a4', p.x, .0215, p.z, Math.atan2(t.x, t.z), 0); } });
    /* the round: rings of brick about a bed at the foot of the oak */
    road.cyl(.9, .92, .034, '#b9ad99', gx, -.004, gz, 56); road.cyl(.84, .84, .012, '#9a8f7d', gx, .028, gz, 56); const br = ['#c98b6b', '#bf7f60', '#d49a79', '#c58566'];
    for (const [rr, w2] of [[.785, .078], [.697, .078], [.609, .078], [.521, .078], [.433, .078]]) { const n = Math.round(rr * PI * 2 / .152); for (let i = 0; i < n; i++) { const a = (i + (rr * 100 % 2 > 1 ? .5 : 0)) / n * PI * 2; road.box(rr * PI * 2 / n - .012, .014, w2, br[Math.floor(Q() * 4)], gx + Math.sin(a) * rr, .034, gz + Math.cos(a) * rr, a, 0); } }
    solid.cyl(.35, .37, .07, '#cdbfa8', gx, .03, gz, 32); solid.cyl(.315, .315, .012, '#5b4031', gx, .095, gz, 28); for (let i = 0; i < 26; i++) { const a = Q() * PI * 2, d = .17 + Q() * .13; dry.ball(.022 + Q() * .014, ['#6d4a35', '#7d5740', '#59402f'][i % 3], gx + Math.sin(a) * d, .105, gz + Math.cos(a) * d, .6, 1); }
    /* a bench that goes all the way round it */
    for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; for (const [q, l] of [[.415, .158], [.459, .175], [.503, .192]]) solid.box(l, .016, .036, i % 2 ? wood : '#b17d50', gx + Math.sin(a) * q, .158, gz + Math.cos(a) * q, a, .004); if (i % 2) solid.box(.018, .13, .1, iron, gx + Math.sin(a) * .46, .03, gz + Math.cos(a) * .46, a, 0); }
    /* posts and string lights */
    const PN = 6, PR = 1.1, PH = 1.32, post = Array.from({ length: PN }, (_, i) => { const a = (i + .16) / PN * PI * 2; return [gx + Math.sin(a) * PR, gz + Math.cos(a) * PR]; });
    post.forEach(([x, z]) => { solid.cyl(.05, .06, .09, '#4a505b', x, 0, z, 10); solid.cyl(.014, .021, PH, iron, x, .05, z, 8); solid.ball(.03, '#4a505b', x, PH + .06, z, 1, 1); });
    const sag = (A, Bq, drop, n, skip = 0) => { const at = (t) => [lerp(A[0], Bq[0], t), lerp(A[1], Bq[1], t) - Math.sin(t * PI) * drop, lerp(A[2], Bq[2], t)], v = []; for (let i = 0; i <= 10; i++) v.push(new T.Vector3(...at(i / 10))); dry.add(new T.TubeGeometry(new T.CatmullRomCurve3(v), 14, .0045, 3), '#2b2f38'); for (let i = 0; i < n; i++) { const p = at((i + .5) / n); if (skip && i < skip) continue; p[1] -= .024; GB.push(p); dry.cyl(.006, .006, .018, '#2b2f38', p[0], p[1] + .012, p[2], 5); } };
    post.forEach(([x, z], i) => { const [x2, z2] = post[(i + 1) % PN]; sag([x, PH + .04, z], [x2, PH + .04, z2], .17, 8); sag([gx + (x - gx) * .1, 1.46, gz + (z - gz) * .1], [x, PH + .04, z], .2, 7, 2); });
    /* two park benches by the paths */
    const bench = (x, z, a) => { const m = new T.Matrix4().makeRotationY(a).setPosition(x, .012, z); solid.m = m; for (let i = 0; i < 3; i++) solid.box(.5, .016, .042, i % 2 ? wood : '#b17d50', 0, .135, -.04 + i * .05, 0, .004); for (let i = 0; i < 2; i++) solid.box(.5, .046, .014, i % 2 ? wood : '#b17d50', 0, .185 + i * .062, -.088 - i * .012, 0, .004, -.18); for (const s of [-.21, .21]) { solid.box(.018, .14, .018, iron, s, 0, .06, 0, 0); solid.box(.018, .31, .018, iron, s, 0, -.09, 0, 0); solid.box(.018, .014, .17, iron, s, .125, -.012, 0, 0); solid.box(.018, .012, .15, iron, s, .205, -.01, 0, 0); } solid.m = null; };
    bench(-2.62, .62, PI * .12 + PI * .04); bench(-2.62, 1.72, -PI * .42);
    /* clipped shrubs hold the edge between the paths */
    for (let i = 0; i < 40; i++) { const a = i / 40 * PI * 2, x = gx + Math.sin(a) * 1.0, z = gz + Math.cos(a) * 1.0; if (walks.some((P) => { const cv = new T.CatmullRomCurve3(P.map(([p, q]) => new T.Vector3(p, 0, q))); for (let k = 0; k <= 30; k++) { const p = cv.getPoint(k / 30); if (Math.hypot(p.x - x, p.z - z) < .27) return true; } return false; }) || post.some(([p, q]) => Math.hypot(p - x, q - z) < .13)) continue; solid.ball(.072 + Q() * .014, ['#3f7a48', '#4a8750', '#457f4c'][i % 3], x, .055, z, .85, 1); }
    /* what the season leaves on the lawn: a picnic, pumpkins, or a snowman when it really snows */
    const prop = (name, fn) => { const b = new Bag(); fn(b); const m = new T.Mesh(mergeGeometries(b.g), std({ roughness: .8 })); m.castShadow = m.receiveShadow = true; m.visible = false; props[name] = m; neon.push(m); };
    prop('picnic', (b) => { const m = new T.Matrix4().makeRotationY(.5).setPosition(-2.12, .012, 1.12); b.m = m; b.box(.62, .008, .5, '#fffaf0', 0, 0, 0, 0, 0); for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2) b.box(.1, .003, .098, '#d9403a', -.258 + i * .103, .008, -.2 + j * .1, 0, 0); b.box(.17, .1, .12, '#c08a4e', -.16, .01, -.1, .2, .02); b.box(.178, .014, .128, '#a87440', -.16, .105, -.1, .2, .004); { const g = new T.TorusGeometry(.062, .007, 5, 14, PI); b.add(g, '#a87440', -.16, .112, -.1, .2); } for (const [x, z] of [[.12, .08], [.02, .15]]) { b.cyl(.052, .044, .008, '#ffffff', x, .011, z, 16); b.ball(.017, '#e2502f', x + .01, .028, z, .8, 1); } b.cyl(.02, .024, .085, '#3d7f56', .2, .01, -.12, 10); b.cyl(.008, .012, .04, '#3d7f56', .2, .09, -.12, 8); for (const x of [.09, .15]) b.cyl(.013, .01, .045, '#eaf3f8', x, .011, -.05, 8); });
    prop('pumpkins', (b) => { const pk = (x, z, s2) => { for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; b.ball(.052 * s2, i % 2 ? '#e67a22' : '#ee8a31', x + Math.sin(a) * .035 * s2, .055 * s2, z + Math.cos(a) * .035 * s2, 1.06, 1); } b.cyl(.007 * s2, .012 * s2, .04 * s2, '#5f7a3a', x, .1 * s2, z, 6); }; b.box(.34, .17, .2, '#dcb65c', -2.12, .0, 1.02, .4, .015); for (const s2 of [-.08, .08]) b.box(.014, .176, .206, '#a9793a', -2.12 + s2 * Math.cos(.4), 0, 1.02 - s2 * Math.sin(.4), .4, 0); pk(-2.36, 1.2, 1.35); pk(-2.12, 1.26, 1); pk(-1.9, 1.12, .8); pk(-2.16, 1.0, .9); b.g.slice(-9).forEach((g) => g.translate(0, .17, 0)); });
    prop('snowman', (b) => { const x = -4.72, z = 1.72, a = PI / 4; b.ball(.17, '#ffffff', x, .13, z, .92, 3); b.ball(.125, '#fbfdff', x, .35, z, .95, 3); b.ball(.092, '#ffffff', x, .53, z, 1, 3); const F = (u, v, w, r2, c) => b.ball(r2, c, x + Math.sin(a) * w + Math.cos(a) * u, v, z + Math.cos(a) * w - Math.sin(a) * u, 1, 1); F(-.032, .555, .084, .011, '#20242c'); F(.032, .555, .084, .011, '#20242c'); for (let i = 0; i < 3; i++) F(0, .31 + i * .05, .122 - Math.abs(i - 1) * .004, .0125, '#20242c'); for (let i = -2; i <= 2; i++) F(i * .015, .503 + Math.abs(i) * .005, .088 - Math.abs(i) * .002, .0065, '#20242c'); { const g = new T.ConeGeometry(.014, .085, 8); g.rotateX(PI / 2); b.add(g, '#f08a2c', x + Math.sin(a) * .125, .53, z + Math.cos(a) * .125, a); } const t = new T.TorusGeometry(.082, .021, 8, 24); t.rotateX(PI / 2); b.add(t, '#3f6bff', x, .45, z); b.box(.04, .12, .018, '#3f6bff', x + Math.sin(a) * .1 + .05, .33, z + Math.cos(a) * .1 - .05, a, .004); b.box(.042, .022, .02, '#ffffff', x + Math.sin(a) * .1 + .05, .35, z + Math.cos(a) * .1 - .05, a, .003); b.cyl(.1, .1, .012, '#20242c', x, .6, z, 20); b.cyl(.064, .064, .1, '#20242c', x, .605, z, 20); b.cyl(.0655, .0655, .02, '#3f6bff', x, .615, z, 20); for (const s2 of [-1, 1]) { const g = new T.CylinderGeometry(.006, .009, .22, 5); g.rotateZ(s2 * -1.05); b.add(g, '#6b4a34', x + Math.cos(a) * s2 * .2, .41, z - Math.sin(a) * s2 * .2, a); } });
    const flat = (pts, d, c, z, bag = sgn, bev = .012) => { const p = new T.Shape(); pts.forEach(([a, b], i) => i ? p.lineTo(a, b) : p.moveTo(a, b)); const g = new T.ExtrudeGeometry(p, { depth: d, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 2 }); bag.add(g, c, 0, 0, z); };
    const outline = (pts, bag, z, r2 = .013) => { const v = pts.map(([a, b]) => new T.Vector3(a, b, z)); for (let i = 0; i < v.length; i++) { const A = v[i], D2 = v[(i + 1) % v.length].clone().sub(A), g = new T.CylinderGeometry(r2, r2, D2.length(), 8); g.translate(0, D2.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), D2.normalize())); bag.add(g, cream, A.x, A.y, A.z); bag.add(new T.SphereGeometry(r2, 8, 6), cream, A.x, A.y, A.z); } };
    const edge = [];
    const words = (txt, c, w2, h2, m, x, y, z, rz, em) => { const k = document.createElement('canvas'); k.width = 512; k.height = Math.round(512 * h2 / w2); const g = k.getContext('2d'); g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; let f = 200; const fam = '"Futura-CondensedExtraBold", "AvenirNextCondensed-Heavy", "Arial Narrow", "Liberation Sans Narrow", Impact, sans-serif'; g.font = `800 ${f}px ${fam}`; const M2 = g.measureText(txt), up = M2.actualBoundingBoxAscent, sx = 490 / M2.width, sy = k.height * .9 / up; g.translate(256, k.height * .95); g.scale(sx, sy); g.fillText(txt, 0, 0); const t = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const mt = new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .5, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: em[0], depthWrite: false }); mt.userData = { d: em[0], n: em[1] }; neonM.push(mt); const q2 = new T.Mesh(new T.PlaneGeometry(w2, h2), mt); q2.position.set(x, y, z); q2.rotation.z = rz; q2.updateMatrix(); if (m) q2.applyMatrix4(m); neon.push(q2); };
    boards.forEach(([x, y, z]) => { words('BROOKHAVEN', '#ffffff', 1.16, .108, null, x, y + .042, z, 0, [.25, .8]); words('STATION', '#ffe9d6', .4, .062, null, x, y - .07, z, 0, [.25, .7]); });
    const xb = [];
    if (opt.full) {
      const at4 = (x, z, a) => new T.Matrix4().makeRotationY(a).setPosition(x, 0, z), all = [sgn, solid, dry, nb.red, nb.warm, nb.blue, crown], inM = (m, fn) => { const k = all.map((b) => b.m); all.forEach((b) => { b.m = m; }); fn(); all.forEach((b, i) => { b.m = k[i]; }); };
      if (opt.old) { /* city hall: pale stone piers, a glass top floor, one round end under an open lattice dome */
        const cx = 5.26, w = .92, za = -.62, zc2 = 1.02, rr = w / 2, st2 = '#ece4d5', gl = '#7f97a8', fl = .235;
        const plan = (e) => { const p = new T.Shape(); p.moveTo(cx - rr - e, -za + e); p.lineTo(cx + rr + e, -za + e); p.lineTo(cx + rr + e, -zc2); p.absarc(cx, -zc2, rr + e, 0, -PI, true); p.lineTo(cx - rr - e, -za + e); return p; }, slab2 = (bag, e, y, h, c) => { const g = new T.ExtrudeGeometry(plan(e), { depth: h, bevelEnabled: false, curveSegments: 20 }); g.rotateX(-PI / 2); bag.add(g, c, 0, y, 0); };
        slab2(solid, .2, 0, .03, '#d4cec1'); slab2(solid, -.03, .02, fl * 3 + .02, '#4a5866'); slab2(solid, .03, .02, .05, '#cfc6b6'); slab2(stn, .045, fl * 3 + .02, .06, st2); slab2(stn, .02, fl + .035, .035, st2);
        const rows = [.15, .38, .6], posts = []; for (let i = 0; i <= 8; i++) { const z = za + (zc2 - za) * i / 8; posts.push([cx + rr, z, PI / 2]); posts.push([cx - rr, z, -PI / 2]); } for (let i = 1; i < 8; i++) { const a = -PI / 2 + PI * i / 8; posts.push([cx + Math.sin(a) * rr, zc2 + Math.cos(a) * rr, a]); }
        posts.forEach(([x, z, a]) => stn.box(.052, fl * 3 + .04, .05, st2, x, .02, z, a, .008));
        const win2 = (x, z, a, ww) => { rows.forEach((y, j) => { pane(ww, j ? .15 : .17, x + Math.sin(a) * -.022, y, z + Math.cos(a) * -.022, a, Q() * .8, gl); solid.box(.01, .17, .012, '#f3eee3', x - Math.sin(a) * .018, y - .085, z - Math.cos(a) * .018, a, 0); }); };
        for (let i = 0; i < 8; i++) { const z = za + (zc2 - za) * (i + .5) / 8; win2(cx + rr, z, PI / 2, .15); win2(cx - rr, z, -PI / 2, .15); } for (let i = 0; i < 8; i++) { const a = -PI / 2 + PI * (i + .5) / 8; win2(cx + Math.sin(a) * rr * .985, zc2 + Math.cos(a) * rr * .985, a, .125); }
        /* tall glass entry on the long side */
        for (let j = 0; j < 2; j++) pane(.34, .62, cx + rr + .012 + j * .001, .38, .2, PI / 2, .05, '#a9c2cf'); for (const z of [.03, .115, .2, .285, .37]) solid.box(.014, .64, .012, '#5b6670', cx + rr + .016, .06, z, 0, 0); solid.box(.13, .025, .44, '#5b6670', cx + rr + .06, .2, .2, 0, .008);
        /* set back glass floor and terrace */
        solid.box(.6, .16, .98, '#54626f', cx, .785, za + .55, 0, .01); for (let i = 0; i < 6; i++) { const z = za + .14 + i * .165; pane(.13, .115, cx + .306, .865, z, PI / 2, Q() * .5, gl); pane(.13, .115, cx - .306, .865, z, -PI / 2, Q() * .5, gl); } solid.box(.7, .035, 1.08, st2, cx, .945, za + .55, 0, .01);
        /* the dome */
        const dy = .83, dr2 = .41, V = (u, v) => new T.Vector3(cx + Math.sin(u) * Math.cos(v) * dr2, dy + Math.sin(v) * dr2 * 1.08, zc2 - .02 + Math.cos(u) * Math.cos(v) * dr2), rod = (a, b) => { const d = b.clone().sub(a), g = new T.CylinderGeometry(.0072, .0072, d.length(), 5); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); domeB.add(g, '#ffffff', a.x, a.y, a.z); }; const domeB = new Bag(), nU = 13, nV = 5;
        for (let j = 0; j < nV; j++) for (let i = 0; i < nU; i++) { const v0 = j / nV * PI / 2 * .96, v1 = (j + 1) / nV * PI / 2 * .96, o = j % 2 * .5, U0 = (i + o) / nU * PI * 2, Ua = (i + o + .5) / nU * PI * 2, Ub = (i + o - .5) / nU * PI * 2; rod(V(U0, v0), V(Ua, v1)); rod(V(U0, v0), V(Ub, v1)); rod(V(U0, v0), V(U0 + PI * 2 / nU, v0)); }
        solid.cyl(dr2 - .02, dr2 - .02, .02, '#5c6a77', cx, .825, zc2 - .02, 28); nb.warm.cyl(.13, .13, .02, cream, cx, .84, zc2 - .02, 20); domeB.cyl(dr2 + .035, dr2 + .035, .035, '#ffffff', cx, .8, zc2 - .02, 32); const dmM = nm('#fff1d8', .04, .7); dmM.color.set('#ffffff'); const dq = new T.Mesh(mergeGeometries(domeB.g), dmM); dq.castShadow = true; neon.push(dq);
        for (const [x, z] of [[4.55, 1.72], [5.92, 1.5]]) solid.ball(.09, '#4a8750', x, .08, z, .85, 1); solid.cyl(.008, .01, .75, '#e2e6ea', 4.62, 0, 1.5, 6); solid.box(.17, .1, .012, '#2f5fae', 4.71, .62, 1.5, 0, 0);
      }
      if (opt.old) { /* the movie palace: banded brick, a turret, an onion dome, a blade sign and a marquee */
        const x0b = -3.02, x1b = -1.22, zb2 = -3.12, zf2 = -1.72, cx = (x0b + x1b) / 2, cz = (zb2 + zf2) / 2, w = x1b - x0b, d = zf2 - zb2, A = '#d9a669', B2 = '#f0d9ac', n = 13, hh = .1;
        solid.box(w + .3, .035, d + .75, '#c9c4b8', cx, 0, cz + .16, 0, .02); for (let i = 0; i < n; i++) stn.box(w, hh, d, i % 2 ? A : B2, cx, .02 + i * hh, cz, 0, 0); const top = .02 + n * hh;
        for (let x = x0b + .05; x < x1b; x += .15) { stn.box(.085, .1, .07, B2, x, top, zf2 - .035, 0, .006); stn.box(.085, .1, .07, B2, x, top, zb2 + .035, 0, .006); } for (let z = zb2 + .18; z < zf2 - .1; z += .15) for (const x of [x0b + .035, x1b - .035]) stn.box(.07, .1, .085, B2, x, top, z, 0, .006); solid.box(w - .14, .02, d - .14, '#b98a57', cx, top - .005, cz, 0, 0);
        /* stage house behind */
        for (let i = 0; i < 5; i++) stn.box(.95, .09, .62, i % 2 ? A : B2, cx + .3, top + i * .09, zb2 + .36, 0, 0);
        const archW = (x, y, z, a, s2, lit) => { const p = new T.Shape(); p.moveTo(-.07 * s2, 0); p.lineTo(.07 * s2, 0); p.lineTo(.07 * s2, .16 * s2); p.quadraticCurveTo(.085 * s2, .26 * s2, 0, .33 * s2); p.quadraticCurveTo(-.085 * s2, .26 * s2, -.07 * s2, .16 * s2); const g = new T.ShapeGeometry(p, 6), fr = g.clone(); fr.scale(1.35, 1.14, 1); fr.translate(0, -.012, 0); solid.add(fr, '#a5673a', x + Math.sin(a) * .006, y, z + Math.cos(a) * .006, a); archB.add(g, '#ffcf83', x + Math.sin(a) * .014, y, z + Math.cos(a) * .014, a); }, archB = nb.warm;
        for (let i = 0; i < 5; i++) archW(x0b + .3 + i * .28, .86, zf2, 0, .82); for (let i = 0; i < 4; i++) archW(x1b, .3, zb2 + .3 + i * .28, PI / 2, 1.05); for (let i = 0; i < 4; i++) archW(x1b, .88, zb2 + .3 + i * .28, PI / 2, .7);
        /* onion shape */
        const onion = (x, y, z, r2, c, cap2 = '#f0bd4f') => { const p = [[0, 0], [.72, 0], [.78, .1], [.98, .3], [1.0, .52], [.86, .8], [.55, 1.08], [.26, 1.32], [.1, 1.58], [.02, 1.85]].map(([a, b]) => new T.Vector2(a * r2, b * r2)), g = new T.LatheGeometry(new T.SplineCurve(p).getPoints(26), 24); g.computeVertexNormals(); solid.add(g, c, x, y, z); crown.ball(r2 * .1, cap2, x, y + r2 * 1.9, z, 1, 1); crown.cyl(r2 * .02, r2 * .035, r2 * .4, cap2, x, y + r2 * 1.9, z, 6); };
        /* turret on the front corner */
        { const tx = x1b - .17, tz = zf2 - .17; for (let i = 0; i < 7; i++) oct(stn, .2, .2, .1, i % 2 ? A : B2, tx, top - .06 + i * .1, tz); const ty = top + .64; oct(stn, .2, .27, .07, B2, tx, ty, tz); oct(stn, .27, .27, .06, A, tx, ty + .07, tz); for (let i = 0; i < 8; i++) { const a = i * PI / 4; stn.box(.07, .07, .05, B2, tx + Math.sin(a) * .235, ty + .13, tz + Math.cos(a) * .235, a, .006); } oct(stn, .13, .13, .2, A, tx, ty + .12, tz); onion(tx, ty + .31, tz, .15, '#e6c48c'); for (const a of [0, PI / 2]) archW(tx + Math.sin(a) * .186, top + .14, tz + Math.cos(a) * .186, a, .62); }
        { const tx = x0b + .42, tz = zf2 - .5; oct(stn, .4, .4, .2, A, tx, top, tz); oct(stn, .43, .43, .05, B2, tx, top + .2, tz); onion(tx, top + .24, tz, .4, '#58a7a0'); }
        /* marquee and entry */
        const mx = cx - .12; nb.warm.box(.78, .3, .02, cream, mx, .05, zf2 + .008, 0, 0); for (let i = 0; i <= 4; i++) solid.box(.03, .32, .03, '#7a2a20', mx - .39 + i * .195, .04, zf2 + .02, 0, .005);
        solid.box(1.12, .24, .36, '#a51f1c', mx, .4, zf2 + .18, 0, .02); nb.warm.box(1.06, .02, .3, cream, mx, .385, zf2 + .18, 0, 0); for (const y of [.405, .625]) { nb.red.box(1.14, .016, .016, red, mx, y, zf2 + .366, 0, 0); nb.red.box(.016, .016, .36, red, mx + .565, y, zf2 + .18, 0, 0); }
        sgn.box(1.0, .15, .012, '#fff5dd', mx, .445, zf2 + .36, 0, 0); sgn.box(.012, .15, .29, '#fff5dd', mx + .56, .445, zf2 + .18, 0, 0); words('LIVE ON STAGE', '#7a1713', .92, .1, null, mx, .52, zf2 + .3685, 0, [.05, .4]);
        /* blade sign turned toward the corner */
        const bx = mx - .05, bz = zf2 + .19, m = at4(bx, bz, PI / 4); inM(m, () => { flat([[-.13, .74], [.13, .74], [.15, 1.72], [.09, 1.84], [0, 1.95], [-.09, 1.84], [-.15, 1.72]], .1, '#b3201d', -.05); flat([[-.09, .8], [.09, .8], [.1, 1.7], [-.1, 1.7]], .1, '#8c1512', -.042, sgn, .004); solid.box(.03, .14, .05, '#59413a', 0, .63, 0, 0, 0); });
        'SHOW'.split('').forEach((ch, i) => words(ch, '#fff3d2', ch === 'W' ? .15 : .12, .17, m, 0, 1.58 - i * .215, .068, 0, [.35, 1.4]));
        const edge = [[-.12, .76], [-.135, 1.72], [-.085, 1.82], [0, 1.92], [.085, 1.82], [.135, 1.72], [.12, .76]]; for (let i = 0; i < 6; i++) { const [a, b] = edge[i], [c, d2] = edge[i + 1], k = i === 0 || i === 5 ? 9 : 2; for (let j = 0; j < k; j++) { const v = new T.Vector3(lerp(a, c, j / k), lerp(b, d2, j / k), .075).applyMatrix4(m); xb.push([v.x, v.y, v.z]); } }
        for (let i = 0; i <= 14; i++) xb.push([mx - .54 + i * 1.08 / 14, .625, zf2 + .385]); for (let i = 1; i <= 4; i++) xb.push([mx + .585, .625, zf2 + .36 - i * .08]);
      }
      { /* the trail: a winding concrete path along an old rail line, with murals, young trees and lamps */
        const Z0 = -5.97, Z1 = 2.06, PX = trailX, hw = .43, conc = '#d6d1c5', n = 60;
        const strip = (a, b, y, h, c, bag) => { const p = new T.Shape(); for (let i = 0; i <= n; i++) { const z = Z0 + (Z1 - Z0) * i / n; i ? p.lineTo(PX(z) + a, -z) : p.moveTo(PX(z) + a, -z); } for (let i = n; i >= 0; i--) { const z = Z0 + (Z1 - Z0) * i / n; p.lineTo(PX(z) + b, -z); } const g = new T.ExtrudeGeometry(p, { depth: h, bevelEnabled: false }); g.rotateX(-PI / 2); bag.add(g, c, 0, y, 0); };
        strip(-hw - .09, hw + .09, -.005, .02, '#a39a88', road); strip(-hw, hw, 0, .04, conc, road); for (const e of [-1, 1]) strip(e * (hw - .035) - .012, e * (hw - .035) + .012, .04, .004, '#f7f5ee', road);
        const at5 = (z, o = 0) => { const s2 = (PX(z + .02) - PX(z - .02)) / .04, l = Math.hypot(s2, 1); return [PX(z) + o / l, z - o * s2 / l, Math.atan2(s2, 1)]; };
        for (let z = Z0 + .2; z < Z1 - .1; z += .4) { const [x, zz, a] = at5(z); road.box(hw * 2 - .02, .004, .01, '#b5afa2', x, .0395, zz, a, 0); } for (let z = Z0 + .35; z < Z1 - .15; z += .4) { const [x, zz, a] = at5(z); road.box(.026, .005, .19, '#f2b63a', x, .0405, zz, a, 0); }
        /* a painted bike and walker near each end */
        for (const [z, o] of [[1.45, .21], [-3.1, -.21]]) { const [x, zz, a] = at5(z, o); for (const q of [-.06, .06]) { const g = new T.TorusGeometry(.036, .008, 4, 18); g.rotateX(PI / 2); g.translate(0, 0, q); road.add(g, '#ffffff', x, .043, zz, a); } road.box(.012, .004, .1, '#ffffff', x, .042, zz, a, 0); road.box(.06, .004, .012, '#ffffff', x + .01, .042, zz + .04, a, 0); }
        /* the old rails, left in the grass */
        for (const o of [-.1, .1]) { const v = []; for (let i = 0; i <= 20; i++) { const z = -5.15 + 1.4 * i / 20; v.push(new T.Vector3(PX(z) + .68 + o * .9, .045, z)); } solid.add(new T.TubeGeometry(new T.CatmullRomCurve3(v), 40, .012, 5), '#8a5a3c'); } for (let z = -5.1; z < -3.72; z += .19) solid.box(.32, .03, .06, '#6b4c38', PX(z) + .68, 0, z, 0, .006);
        /* murals: painted on a canvas once, used on two retaining walls */
        const mural = (w2, h2, seed, title) => {
          const k = document.createElement('canvas'), s2 = 220; k.width = Math.round(w2 * s2 * 2); k.height = Math.round(h2 * s2 * 2); const x = k.getContext('2d'), W2 = k.width, H2 = k.height, q = rng(seed), pal = ['#ff7a4d', '#ffc83d', '#17a398', '#ef4f7a', '#3f5bd9', '#fff3dc', '#8fd6c9'];
          x.fillStyle = '#173a63'; x.fillRect(0, 0, W2, H2); const wave = (c, y, a, f, p) => { x.fillStyle = c; x.beginPath(); x.moveTo(0, H2); for (let i = 0; i <= 60; i++) x.lineTo(W2 * i / 60, y + Math.sin(i / 60 * f + p) * a); x.lineTo(W2, H2); x.fill(); };
          x.fillStyle = '#ffc83d'; x.beginPath(); x.arc(W2 * .86, H2 * .42, H2 * .3, 0, 7); x.fill(); x.fillStyle = '#ff9a4a'; x.beginPath(); x.arc(W2 * .86, H2 * .42, H2 * .2, 0, 7); x.fill();
          ['#17a398', '#ef4f7a', '#ff7a4d'].forEach((c, i) => wave(c, H2 * (.66 + i * .13), H2 * .1, 7 + i * 2, i * 1.7 + seed)); for (let i = 0; i < 16; i++) { x.fillStyle = pal[i % 7]; x.beginPath(); const r2 = H2 * (.025 + q() * .05); x.arc(q() * W2, q() * H2 * .5, r2, 0, 7); x.fill(); }
          /* a peach with leaves, and big petals */
          const peach = (cx, cy, r2) => { x.fillStyle = '#ff8f63'; x.beginPath(); x.arc(cx, cy, r2, 0, 7); x.fill(); x.fillStyle = '#ffb27a'; x.beginPath(); x.ellipse(cx - r2 * .3, cy - r2 * .1, r2 * .55, r2 * .75, .2, 0, 7); x.fill(); x.strokeStyle = '#d95a45'; x.lineWidth = r2 * .1; x.beginPath(); x.arc(cx + r2 * .9, cy, r2 * 1.05, 2.35, 3.95); x.stroke(); x.fillStyle = '#2fae74'; x.beginPath(); x.ellipse(cx + r2 * .42, cy - r2 * 1.02, r2 * .5, r2 * .2, -.45, 0, 7); x.fill(); }; peach(W2 * .12, H2 * .5, H2 * .29);
          if (title) { x.font = '900 200px "Avenir Next Condensed", "Arial Narrow", "Liberation Sans Narrow", Impact, sans-serif'; const m = x.measureText(title), tw = W2 * .52, th = H2 * .44; x.save(); x.translate(W2 * .24, H2 * .74); x.scale(tw / m.width, th / m.actualBoundingBoxAscent); x.lineJoin = 'round'; x.lineWidth = 26; x.strokeStyle = '#122b4d'; x.strokeText(title, 0, 0); x.fillStyle = '#fff6df'; x.fillText(title, 0, 0); x.restore(); }
          else for (let i = 0; i < 7; i++) { x.save(); x.translate(W2 * (.3 + i * .075), H2 * .52); x.rotate(i * .5); x.fillStyle = pal[(i + 3) % 7]; for (let j = 0; j < 5; j++) { x.rotate(PI * .4); x.beginPath(); x.ellipse(0, -H2 * .1, H2 * .055, H2 * .1, 0, 0, 7); x.fill(); } x.fillStyle = '#ffc83d'; x.beginPath(); x.arc(0, 0, H2 * .05, 0, 7); x.fill(); x.restore(); }
          const t = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const m = new T.MeshStandardMaterial({ map: t, roughness: .8, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .02 }); m.userData = { d: .02, n: .5 }; neonM.push(m); return m;
        };
        for (const [x, za, zb3, h, seed, title] of [[4.44, -.3, 1.62, .47, 3, 'BELTLINE'], [4.3, -5.55, -3.55, .6, 8, '']]) { const L = zb3 - za, zc3 = (za + zb3) / 2; solid.box(.09, h, L, '#cbc5b8', x, 0, zc3, 0, .01); solid.box(.13, .035, L + .04, '#b9b2a4', x, h, zc3, 0, .01); const q2 = new T.Mesh(new T.PlaneGeometry(L - .04, h - .03), mural(L, h, seed, title)); q2.position.set(x + .0465, h / 2, zc3); q2.rotation.y = PI / 2; q2.receiveShadow = true; neon.push(q2); }
        /* a small street bridge at the far end */
        for (const x of [4.2, 5.72]) solid.box(.2, .74, .5, '#bdb6a8', x, 0, -5.55, 0, .02); solid.box(1.76, .13, .56, '#a9a294', 4.96, .72, -5.55, 0, .02); for (const z of [-5.81, -5.29]) { solid.box(1.76, .03, .03, '#4a4f57', 4.96, 1.0, z, 0, .006); for (let i = 0; i <= 8; i++) solid.box(.02, .17, .02, '#4a4f57', 4.12 + i * .21, .84, z, 0, 0); }
        /* lamps, benches, a marker post */
        for (const [z, o] of trailLamps) { const [x, zz] = at5(z, o), s2 = Math.sign(-o); solid.cyl(.014, .02, .78, '#3a4049', x, 0, zz, 8); solid.box(.2, .016, .062, '#3a4049', x + s2 * .075, .81, zz, 0, .006); glowT.box(.16, .034, .05, '#fff1d2', x + s2 * .085, .776, zz, 0, .012); }
        for (const [z, o] of [[-1.25, .58], [-2.55, -.6]]) { const [x, zz, a] = at5(z, o); const s2 = Math.sign(o); solid.box(.1, .025, .42, '#b07a4a', x, .13, zz, a, .008); solid.box(.02, .1, .42, '#b07a4a', x + s2 * .05, .17, zz, a, .006); for (const q of [-.15, .15]) solid.box(.09, .13, .02, '#3a4049', x, 0, zz + q, a, 0); }
        solid.box(.1, .5, .05, '#22303f', 4.5, 0, 1.9, .5, .012); solid.box(.102, .1, .052, '#f2b63a', 4.5, .36, 1.9, .5, .008); solid.box(.07, .1, .054, '#dfe7ec', 4.5, .22, 1.9, .5, .004);
        /* a stacked sculpture */
        { const [x, zz] = at5(-3.38, .7); ['#ef4f7a', '#ffc83d', '#17a398'].forEach((c, i) => { const g = new T.TorusGeometry(.13 - i * .025, .028, 8, 26); g.rotateY(i * .9 + .5); solid.add(g, c, x + .02, .18 + i * .2, zz); }); solid.box(.2, .04, .2, '#bdb6a8', x + .02, 0, zz, 0, .01); }
        /* grasses and wildflowers along both edges */
        for (let i = 0; i < 90; i++) { const z = Z0 + .5 + Q() * (Z1 - Z0 - .9), o = (Q() < .5 ? -1 : 1) * (hw + .13 + Q() * .16), [x, zz] = at5(z, o); if (x > 5.86 || (x < 4.56 && z > -.4)) continue; const hh = .11 + Q() * .09, a0 = Q() * 6; for (let j = 0; j < 6; j++) { const g = new T.ConeGeometry(.0085, hh * (.8 + Q() * .4), 4); g.translate(0, hh * .45, 0); solid.add(g, ['#93ad55', '#b3ad62', '#76a052', '#c9b070'][(i + (j & 1)) % 4], x + Math.sin(a0 + j) * .012, .02, zz + Math.cos(a0 + j) * .012, a0 + j * 1.05, .1 + Q() * .42); } if (i % 2) bloom.ball(.022 + Q() * .012, ['#b58bff', '#ffd95a', '#ff8fb3', '#ffffff'][(i >> 1) % 4], x + .03, .12 + Q() * .05, zz, 1, 1); }
      }
      if (opt.old) { /* the blues bar: a whitewashed box with painted walls, an awning, a neon edge and a roof sign */
        const cx = 4.5, cz = 5.47, w = 1.7, d = .74, h = .56, zf2 = cz + d / 2, xr = cx + w / 2, wt = '#dcd8cd';
        road.box(w + .4, .05, d + .14, '#8c8a86', cx, -.012, cz + .02, 0, .03); stn.box(w, h, d, wt, cx, 0, cz, 0, .012); for (let i = 0; i < 6; i++) { solid.box(w + .004, .006, .004, '#bdb8ab', cx, .08 + i * .08, zf2, 0, 0); solid.box(.004, .006, d, '#bdb8ab', xr, .08 + i * .08, cz, 0, 0); } solid.box(w + .05, .05, d + .05, '#8f959b', cx, h, cz, 0, .012); solid.box(w - .1, .02, d - .1, '#6f757c', cx, h + .04, cz, 0, 0);
        const pw = cx + w / 2 - .98; stn.box(.44, .4, .012, '#c04f86', pw + .25, .03, zf2 + .002, 0, 0); solid.box(.46, .27, .012, '#24252b', pw + .72, .03, zf2 + .002, 0, 0); for (let i = 0; i < 9; i++) solid.box(.05, .04, .014, i % 2 ? '#e8b53a' : '#c04f86', pw + .06 + i * .1, .01, zf2 + .003, 0, 0);
        /* painted sunburst and note */
        for (let i = 0; i < 9; i++) { const a = -PI / 2 + (i + .5) / 9 * PI, g = new T.BoxGeometry(.018, .13, .012); g.translate(0, .15, 0); g.rotateZ(-a); solid.add(g, i % 2 ? '#ffd45c' : '#fff1cf', pw + .25, .13, zf2 + .006); } solid.add(new T.CylinderGeometry(.065, .065, .014, 18).rotateX(PI / 2), '#ffd45c', pw + .25, .14, zf2 + .008);
        words('LIVE BLUES', '#26406e', .44, .1, null, pw + .72, .385, zf2 + .008, 0, [0, .5]); words('TAVERN', '#f4ead2', .38, .15, null, pw + .72, .165, zf2 + .0125, 0, [.1, .7]);
        /* awning, door, barred windows with beer-light colors */
        const ax = cx - .48; { const p = new T.Shape(); p.moveTo(0, .52); p.lineTo(.2, .37); p.lineTo(.2, .32); p.lineTo(0, .34); const g = new T.ExtrudeGeometry(p, { depth: .7, bevelEnabled: false }); g.rotateY(-PI / 2); g.translate(.35, 0, 0); solid.add(g, '#1f5a47', ax, 0, zf2); } nb.warm.box(.6, .012, .03, cream, ax, .325, zf2 + .08, 0, 0);
        solid.box(.13, .3, .02, '#2c4a3f', ax - .02, .02, zf2 + .004, 0, .004); for (const [x, c, c2] of [[ax - .22, '#3fd0ff', '#ffb43d'], [ax + .2, '#ff5fa8', '#5affa0']]) { solid.box(.22, .2, .012, '#30353b', x, .1, zf2 + .002, 0, 0); pane(.19, .17, x, .2, zf2 + .0125, 0, .02, '#ffcf8a'); for (let i = 0; i < 6; i++) solid.box(.005, .2, .006, '#1d2024', x - .09 + i * .036, .1, zf2 + .018, 0, 0); (c === '#3fd0ff' ? nb.blue : nb.red).box(.09, .035, .008, c, x - .02, .19, zf2 + .016, 0, 0); }
        nb.blue.box(w + .06, .026, .026, '#49c6ff', cx, h + .012, zf2 + .03, 0, .008); nb.blue.box(.026, .026, d + .06, '#49c6ff', xr + .03, h + .012, cz, 0, .008);
        /* mural of a piano on the side wall */
        stn.box(.012, .34, .54, '#2d5a94', xr + .002, .06, cz, 0, 0); for (let i = 0; i < 9; i++) solid.box(.014, .12, .05, '#fbf6ea', xr + .004, .1, cz + .22 - i * .055, 0, 0); for (const i of [0, 1, 3, 4, 5, 7]) solid.box(.016, .07, .026, '#1d2024', xr + .005, .15, cz + .193 - i * .055, 0, 0); solid.box(.014, .05, .5, '#e8622a', xr + .004, .29, cz, 0, 0);
        /* neon guitar on the roof */
        const m = at4(cx - .1, cz - .02, PI / 4); inM(m, () => { for (const x of [-.24, .24]) solid.box(.025, .2, .025, '#3b4252', x, h, -.03, 0, 0); const sh = new T.Shape(), pt = [[-.36, .0], [-.3, .15], [-.15, .16], [-.06, .1], [.04, .125], [.12, .06], [.12, -.06], [.04, -.125], [-.06, -.1], [-.15, -.16], [-.3, -.15]].map(([a, b]) => new T.Vector2(a, b)), cv = new T.SplineCurve([...pt, pt[0]]).getPoints(48), tilt = .42, rot = (a, b) => [a * Math.cos(tilt) - b * Math.sin(tilt), a * Math.sin(tilt) + b * Math.cos(tilt) + h + .42];
          const body2 = cv.map((v) => rot(v.x, v.y)); flat(body2.slice(0, -1), .05, '#17376b', -.05, sgn, .006); flat([rot(.1, .028), rot(.5, .022), rot(.52, .045), rot(.64, .045), rot(.64, -.045), rot(.52, -.045), rot(.5, -.022), rot(.1, -.028)], .05, '#17376b', -.05, sgn, .006);
          outline(body2.slice(0, -1).filter((_, i) => i % 2 === 0), nb.blue, .022, .0105); outline([rot(-.02, .018), rot(.5, .016), rot(.52, .036), rot(.63, .036), rot(.63, -.036), rot(.52, -.036), rot(.5, -.016), rot(-.02, -.018)], nb.warm, .022, .008); outline(Array.from({ length: 12 }, (_, i) => rot(-.05 + Math.cos(i / 6 * PI) * .035, Math.sin(i / 6 * PI) * .035)), nb.red, .022, .009); });
        for (const [x, c, k] of [[xr + .13, '#d8483c', '#8a5a3c'], [xr + .13, '#3c6db0', '#e0b08c']].map((v, i) => [v[0] + 0 * i, v[1], v[2]])) { const z = cz + (c === '#d8483c' ? .12 : .26); solid.add(new T.CapsuleGeometry(.04, .1, 3, 8), '#2b3345', x, .09, z); solid.add(new T.CapsuleGeometry(.045, .08, 3, 8), c, x, .21, z); solid.ball(.038, k, x, .33, z, 1, 1); }
      }
      if (opt.old) { /* the big wheel */
        const g = new T.Group(), cy = 1.34, r2 = 1.06, W2 = new Bag(), LED = new Bag(), N2 = 18, wx = 4.86, wz = -3.05; g.position.set(wx, 0, wz); g.rotation.y = PI / 4;
        for (const s of [-.085, .085]) { for (const [q2, t] of [[r2, .017], [r2 * .8, .01]]) { const t2 = new T.TorusGeometry(q2, t, 6, 72); (q2 === r2 ? LED : W2).add(t2, '#ffffff', 0, 0, s); } for (let i = 0; i < N2; i++) { const a = i / N2 * PI * 2, k = new T.CylinderGeometry(.0075, .0095, r2, 5); k.translate(0, r2 / 2, 0); k.rotateZ(-a); (i % 2 ? W2 : LED).add(k, '#ffffff', 0, 0, s); } } for (let i = 0; i < N2; i++) { const a = i / N2 * PI * 2, k = new T.CylinderGeometry(.01, .01, .19, 5); k.rotateX(PI / 2); W2.add(k, '#ffffff', Math.sin(a) * r2, Math.cos(a) * r2, 0); } { const k = new T.CylinderGeometry(.1, .1, .26, 20); k.rotateX(PI / 2); LED.add(k, '#ffffff'); }
        const rotor = new T.Group(); rotor.position.y = cy; const ledM = nm('#a66bff', .0, 1.6); ledM.color.set('#ffffff'); const wmat = look(std({ roughness: .5 }), { snow: .4 }); const l2 = new T.Mesh(mergeGeometries(LED.g), ledM), f2 = new T.Mesh(mergeGeometries(W2.g), wmat); l2.castShadow = f2.castShadow = true; rotor.add(l2, f2); g.add(rotor);
        const cab = new Bag(); cab.box(.15, .1, .12, '#ffffff', 0, -.17, 0, 0, .035); cab.box(.156, .035, .126, '#3f6fd8', 0, -.165, 0, 0, .012); cab.box(.13, .05, .124, '#33465c', 0, -.115, 0, 0, .01); cab.box(.15, .02, .125, '#ffffff', 0, -.075, 0, 0, .008); cab.cyl(.006, .006, .08, '#dfe4e8', 0, -.07, 0, 5); const cabs = new T.InstancedMesh(mergeGeometries(cab.g), wmat, N2); cabs.castShadow = true; cabs.frustumCulled = false; g.add(cabs);
        const leg = new Bag(), bar2 = (a, b, r3) => { const A2 = new T.Vector3(...a), d2 = new T.Vector3(...b).sub(A2), k = new T.CylinderGeometry(r3, r3 * 1.2, d2.length(), 8); k.translate(0, d2.length() / 2, 0); k.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d2.normalize())); leg.add(k, '#eef1f4', ...a); }; for (const s of [-1, 1]) { for (const q2 of [-1, 1]) bar2([q2 * .6, .05, s * .36], [0, cy, s * .15], .026); bar2([-.36, .62, s * .275], [.36, .62, s * .275], .012); }
        leg.box(1.7, .07, .95, '#cfc9bc', 0, 0, 0, 0, .03); leg.box(.62, .16, .3, '#f4f6f8', 0, .06, .3, 0, .02); leg.box(.68, .03, .36, '#3f6fd8', 0, .22, .3, 0, .01); for (let i = 0; i < 6; i++) leg.box(.012, .13, .012, '#9aa3ad', -.75 + i * .3, .07, .45, 0, 0); leg.box(1.5, .012, .012, '#9aa3ad', 0, .19, .45, 0, 0);
        const lq = new T.Mesh(mergeGeometries(leg.g), wmat); lq.castShadow = lq.receiveShadow = true; g.add(lq); neon.push(g); const o2 = new T.Object3D(), hue = new T.Color();
        wheel = (time, motion) => { const a0 = time * .16; rotor.rotation.z = -a0; for (let i = 0; i < N2; i++) { const a = i / N2 * PI * 2 + a0; o2.position.set(Math.sin(a) * r2, cy + Math.cos(a) * r2, 0); o2.updateMatrix(); cabs.setMatrixAt(i, o2.matrix); } cabs.instanceMatrix.needsUpdate = true; hue.setHSL(.74 + .1 * Math.sin(time * .22), .95, .62); ledM.emissive.copy(hue); };
      }
    }
    /* the bulbs breathe gently, out of step */
    const bp = [], bh = []; GB.forEach((v, i) => { bp.push(...v); bh.push(i * 1.7); }); xb.forEach((v, i) => { bp.push(...v); bh.push(i * .3); });
    const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(bp, 3)); bg.setAttribute('ph', new T.Float32BufferAttribute(bh, 1));
    bulbM = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uNight: U.uNight, uPx: { value: 1 }, uLift: { value: 0 } }, vertexShader: 'attribute float ph; varying float t; uniform float uTime; uniform float uNight; uniform float uPx; uniform float uLift; void main(){ t = .84 + .16 * sin(uTime * 1.3 - ph * 2.); vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = uPx * (mix(.062, .15, uNight) + uLift * .16) / -m.z; }', fragmentShader: 'varying float t; uniform float uNight; void main(){ float d = length(gl_PointCoord - .5) * 2., core = smoothstep(mix(1., .42, uNight), mix(.75, .25, uNight), d), halo = pow(max(0., 1. - d), 2.) * uNight * .7; vec3 k = mix(vec3(1., .97, .88), vec3(1., .82, .45), uNight * .5); gl_FragColor = vec4(k * (core * mix(.95, .5 + t * .6, uNight) + halo * t), core + halo * t * .3); }', blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor });
    neon.push(new T.Points(bg, bulbM));
    const plain = (bag, m) => { if (!bag.g.length) return; const q2 = new T.Mesh(mergeGeometries(bag.g), m); neon.push(q2); }; plain(nb.red, nRed); plain(nb.warm, nWarm); plain(nb.blue, nBlue); plain(glowT, nLight);
  }
  /* street lamps and a signal */
  const lamps = []; const lamp = (x, z, dir) => { solid.cyl(.03, .045, 1.25, '#3b4252', x, .05, z, 8); solid.box(.04, .04, .34, '#3b4252', x, 1.28, z + dir * .15, 0, .01); solid.cyl(.05, .09, .08, '#3b4252', x, 1.2, z + dir * .3, 10); lamps.push([x, 1.17, z + dir * .3]); };
  lamp(-2.42, 2.07, 1); lamp(st ? 3.35 : .55, 4.95, -1); lamp(opt.full ? 3.98 : 5.35, 2.07, 1); lamp(-4.9, 4.95, -1);

  /* trees */
  const pine = (x, z, h = 1.7) => { sway.cyl(.05, .07, h * .3, '#7a5238', x, 0, z, 7); for (let i = 0; i < 4; i++) { const g = new T.ConeGeometry(h * (.31 - i * .062), h * .36, 11); sway.add(g, ['#2f6b4a', '#35754f', '#3b8056', '#43895c'][i], x, h * (.34 + i * .185), z, i * .5); } };
  const limb = (bag, a, b, r0, r1) => { const v = b.clone().sub(a), L = v.length(), g = new T.CylinderGeometry(r1, r0, L, 6); g.translate(0, L / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize())); bag.add(g, '#7d5a43', a.x, a.y, a.z); };
  const OB = [], oak = (x, z, h, k) => {
    const base = new T.Vector3(x, 0, z), top = new T.Vector3(x + (R() - .5) * .08, h * .5, z + (R() - .5) * .08); limb(sway, base, top, .085 * h, .05 * h);
    for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2 + R(), e = new T.Vector3(top.x + Math.cos(a) * h * .24, h * (.72 + R() * .16), top.z + Math.sin(a) * h * .24); if (h > 2.2) OB.push([top, e, 5, .06]); limb(bare, top, e, .034 * h, .016 * h); for (let j = 0; j < 3; j++) { const b = a + (j - 1) * .7; if (h > 2.2) OB.push([e, new T.Vector3(e.x + Math.cos(b) * h * .13, e.y + h * .15, e.z + Math.sin(b) * h * .13), 2, .03]); limb(bare, e, new T.Vector3(e.x + Math.cos(b) * h * .13, e.y + h * (.1 + R() * .1), e.z + Math.sin(b) * h * .13), .014 * h, .006 * h); } }
    for (const [dx, dy, dz, r] of [[0, .82, 0, .3], [.2, .7, .1, .22], [-.2, .72, -.06, .23], [.05, .7, -.22, .21], [-.04, .68, .22, .21], [.08, 1.0, .04, .19]]) { const g = smooth(new T.IcosahedronGeometry(r * h, 2)); g.scale(1, .88, 1); leaf[k].add(g, R() < .5 ? '#ffffff' : '#ececec', x + dx * h, dy * h, z + dz * h); }
  };
  [[5.25, -4.3, 2.0], [4.75, -3.45, 1.6], [5.35, -2.3, 1.9], [4.55, -2.55, 2.1], [-5.55, -1.5, 1.25], [-.75, -2.95, 1.5], [.1, -3.05, 1.25]].filter((a) => !opt.full || a[0] < 1).forEach((a) => pine(...a)); 
  const xt = [-1.05, .95], fir = new Bag(); { const keep = sway.g.length; pine(xt[0], xt[1], 2.05); fir.g.push(...sway.g.splice(keep)); }
  [[-5.35, 2.6, .1, 0], [4.75, .75, 1.05, 0], [-.12, .22, 1.5, 2], ...(st ? [[4.55, 5.3, 1.35, 2], [-5.35, 5.35, 1.0, 1]] : [[-2.15, 5.3, 1.35, 0], [2.4, 5.3, 1.4, 1], [4.4, 5.25, 1.3, 2]]), [-5.3, -1.6 + .75, .1, 1]].filter((a) => a[2] > .5 && !(opt.full && a[0] === 4.75)).forEach((a) => oak(...a)); if (opt.full) { oak(5.68, -2.42, .9, 1); oak(5.66, -1.72, .85, 0); oak(4.36, -2.0, .85, 2); oak(5.7, -.82, .7, 0); oak(4.3, -3.1, .75, 1); } { oak(GC[0], GC[1], 2.3, 1); oak(-5.42, 1.62, 1.2, 2); oak(-5.3, .22, 1.3, 0); oak(-4.72, -1.12, 1.4, 2); oak(-3.62, -1.16, 1.2, 0); oak(-2.62, -.72, 1.25, 2); } 
  for (let i = 0; i < 26; i++) { const x = (R() - .5) * 11, z = 5.05 + R() * .6; if (opt.old && x > 3.2) continue; if (st ? x < N0 - .15 || x > N1 + .15 : Math.abs(x + 2.1) > .3 && Math.abs(x - 2.4) > .3) hedge(x, z, .05 + R() * .05); }

  /* meshes */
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
    for (let k = 0; k < 16; k++) f(.3 + R() * .8, 1.5 + R() * .4); for (let k = 0; k < 14; k++) f(3.7 + R() * .9, 1.55 + R() * .35); for (let k = 0; k < 26; k++) { const a = R() * PI * 2; f(-5.3 + Math.cos(a) * .3, .95 + Math.sin(a) * .22); } for (let k = 0; k < 40; k++) { const x = (R() - .5) * 11; if (!st || x < N0 - .15 || x > N1 + .15) f(x, 5.02 + R() * .62); } }
  const bloomM = bloom.mesh(look(std(), {}), false); root.add(bloomM);

  /* blue and white Hanukkah lights: along the roof lines of the house and up the trunk of the big oak */
  const strings = new T.Group(), pts = [];
  for (let i = 0; i <= 15; i++) for (const q of [-1, 1]) { const f = i / 15; if (f < 1 || q > 0) pts.push([hx + q * (gw / 2 + .07) * (1 - f), eave - .02 + sh2 - .09 + f * (pk - sh2 + .1), zf + .08]); }
  for (let i = 0; i <= 4; i++) for (const q of [-1, 1]) pts.push([hx + q * (.74 + i * .1), eave - .08, zf + .16]);
  for (let i = 0; i <= 9; i++) for (const q of [-1, 1]) { const f = i / 9; if (f < 1 || q > 0) pts.push([hx + w / 2 + .1, eave - .02 + f * (ridge - eave), zc + q * (D / 2 + .08) * (1 - f)]); }
  for (let i = 0; i <= 14; i++) pts.push([hx + w / 2 + .58, 1.57, p1 + (p0 - p1) * i / 14]);
  pts.forEach((p, i) => { pts[i] = HP(p); });
  for (let i = 0; i < 24; i++) { const y = .18 + i / 23 * .94, a = i * 1.02, d = lerp(.212, .142, y / 1.15) + .012; pts.push([GC[0] + Math.sin(a) * d, y, GC[1] + Math.cos(a) * d]); } OB.forEach(([A, Bq, n, o]) => { for (let i = 0; i < n; i++) { const p = A.clone().lerp(Bq, (i + .8) / n); pts.push([p.x, p.y + o * (i % 2 ? .6 : 1), p.z + o * .6]); } });
  const cs = ['#2468ff', '#ffffff'].map(col), pos = new Float32Array(pts.length * 3), cc = new Float32Array(pts.length * 3), ps = new Float32Array(pts.length);
  pts.forEach((p, i) => { pos.set(p, i * 3); cs[i % 2].toArray(cc, i * 3); ps[i] = i * 1.7; });
  const xg = new T.BufferGeometry(); xg.setAttribute('position', new T.BufferAttribute(pos, 3)); xg.setAttribute('color', new T.BufferAttribute(cc, 3)); xg.setAttribute('ph', new T.BufferAttribute(ps, 1));
  const xm = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uNight: U.uNight, uPx: { value: 1 } }, vertexShader: `attribute float ph; attribute vec3 color; varying vec3 c; varying float t; uniform float uTime; uniform float uNight; uniform float uPx; void main(){ c = color; t = .72 + .28 * sin(uTime * 2.2 + ph); vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = uPx * mix(.17, .4, uNight) * (position.x < -2.5 ? mix(.5, .62, uNight) : 1.) / -m.z; }`,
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
  root.add(tun.mesh(look(std({ roughness: .8 }), { snow: 0, self: [.3, .95], pools: 1 }), true)); if (stn.g.length) root.add(stn.mesh(look(std(), { snow: .85, self: [.02, .55] }))); root.add(dry.mesh(look(std({ roughness: .45 }), { snow: 0, self: [0, .1] })));
  if (sgn.g.length) root.add(sgn.mesh(look(std({ roughness: .5 }), { snow: .8, self: [0, .75] }))); neon.forEach((q) => root.add(q));
  return { cloths, wheel, neonM, bulbM, whiteM, crownM, bloomM, root, grassMat, bareM, leafM, lamps, lights: strings, sign: [GC[0], 1.2, GC[1]], props, xm, firM, flames, goldM, starM, dr, spinner, xt, chimney: HP([hx - .62, 2.82, zb + .55]), zS, porch: HP([hx, .95, zf + .34]), barn: barn.map(HP), entry: HP([px, .86, zf - 1.15]) };
}

/* ---------- things that move ---------- */
/* ---------- the family car: a long, dark gray three row SUV with black trim ---------- */
function familyCar(neonM) {
  const g = new T.Group(), paint = new Bag(), blk = new Bag(), glass = new Bag(), P = '#828a92', D = '#5d636a', K = '#17191c';
  const side = (bag, pts, dp, c, bev, z = 0) => { const p = new T.Shape(); pts.forEach((q, i) => q.length === 4 ? p.quadraticCurveTo(...q) : i ? p.lineTo(...q) : p.moveTo(...q)); const q = new T.ExtrudeGeometry(p, { depth: dp, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, curveSegments: 8 }); q.translate(0, 0, -dp / 2); bag.add(q, c, 0, 0, z); };
  /* lower body with a long flat hood, then the cabin */
  side(paint, [[-.55, .095], [.55, .095], [.575, .13], [.575, .235], [.57, .285, .52, .292], [.24, .322], [-.53, .326], [-.578, .318, -.578, .27], [-.578, .13]], .42, P, .032);
  side(paint, [[.235, .31], [.075, .448], [.045, .464, .0, .466], [-.4, .463], [-.475, .455, -.5, .425], [-.555, .315]], .37, P, .024);
  side(blk, [[-.53, .07], [.53, .07], [.55, .105], [-.55, .105]], .445, K, .012);
  /* one dark sweep of side glass with thin pillars, dark trim round it */
  for (const s of [-1, 1]) { const w = [[.18, .336], [.062, .441], [-.4, .441], [-.452, .425], [-.5, .336]], sh = (k, dz, c, bag) => { const cx = -.17, cy = .388, p = new T.Shape(); w.forEach(([a, b], i) => { const X = cx + (a - cx) * k, Y = cy + (b - cy) * (k > 1 ? 1.13 : 1); i ? p.lineTo(X, Y) : p.moveTo(X, Y); }); const q = new T.ExtrudeGeometry(p, { depth: .006, bevelEnabled: false }); q.translate(0, 0, -.003); bag.add(q, c, 0, 0, s * dz); }; sh(1.018, .2085, '#2b2e33', blk); sh(1, .211, '#0f151b', glass); for (const x of [-.09, -.335]) blk.box(.016, .108, .008, K, x, .334, s * .212, 0, 0);
    /* doors, sill, handles, mirrors, rails */
    for (const x of [.12, -.1, -.33]) paint.box(.004, .2, .004, D, x, .115, s * .2425, 0, 0); paint.box(.62, .004, .004, D, -.12, .222, s * .2425, 0, 0); blk.box(.56, .022, .012, K, 0, .098, s * .241, 0, .004); for (const x of [-.045, -.275]) paint.box(.06, .01, .01, '#99a0a7', x, .29, s * .243, 0, .004);
    blk.box(.045, .034, .045, K, .165, .345, s * .262, 0, .012); blk.box(.52, .012, .014, K, -.2, .492, s * .165, 0, .005); for (const x of [.05, -.44]) blk.box(.03, .016, .012, K, x, .48, s * .165, 0, .003); }
  /* windshield and back glass */
  const quad = (a, b, h1, h2, out, c, bag) => { const v = (p, h) => new T.Vector3(p[0] + out[0], p[1] + out[1], h), A = v(a, -h1), B = v(a, h1), C = v(b, h2), D = v(b, -h2), n = B.clone().sub(A).cross(C.clone().sub(A)), f = n.x * out[0] + n.y * out[1] > 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C], q = new T.BufferGeometry().setFromPoints(f); q.computeVertexNormals(); bag.add(q, c); };
  quad([.236, .3095], [.082, .442], .196, .178, [.0172, .0195], K, blk); quad([.225, .319], [.09, .4355], .184, .168, [.0182, .0205], '#10171e', glass);
  quad([-.553, .319], [-.503, .419], .19, .168, [-.0225, .0112], '#10171e', glass); glass.box(.26, .006, .24, '#10171e', -.13, .489, 0, 0, .002); blk.box(.07, .012, .32, K, -.49, .474, 0, 0, .004);
  for (const s of [-.08, .06]) blk.box(.004, .09, .006, '#2c3036', .185, .323, s, 0, 0, 0, .86);
  /* wheels */
  for (const x of [.355, -.36]) for (const s of [-1, 1]) { const arch = new T.CylinderGeometry(.118, .118, .03, 26); arch.rotateX(PI / 2); blk.add(arch, K, x, .1, s * .232); const t = new T.CylinderGeometry(.098, .098, .07, 26); t.rotateX(PI / 2); blk.add(t, '#1d1f23', x, .098, s * .222); const r = new T.CylinderGeometry(.076, .076, .006, 24); r.rotateX(PI / 2); blk.add(r, '#2a2d32', x, .098, s * .2595); for (let i = 0; i < 5; i++) for (const q of [-.16, .16]) { const b = new T.BoxGeometry(.012, .066, .008); b.translate(0, .036, 0); b.rotateZ(i * PI * .4 + q); blk.add(b, '#4c5057', x, .098, s * .264); } const h = new T.CylinderGeometry(.013, .013, .012, 12); h.rotateX(PI / 2); blk.add(h, '#5b6067', x, .098, s * .264); }
  /* the face: slim lamps, body color bars over dark gaps, a wide dark intake with a satin lip; the back: one thin light right across */
  for (let i = 0; i < 5; i++) blk.box(.006, .007, .3 - Math.abs(i - 2.6) * .016, '#262a2f', .6055, .152 + i * .0185, 0, 0, 0); blk.box(.014, .045, .37, K, .6, .092, 0, 0, .005); blk.box(.018, .008, .4, '#a9afb5', .602, .084, 0, 0, .003); for (const s of [-1, 1]) { blk.box(.03, .05, .05, K, .588, .125, s * .2, 0, .008); blk.box(.03, .006, .062, '#a9afb5', .592, .118, s * .2, 0, .002); }
  blk.box(.02, .012, .3, K, .594, .2535, 0, 0, .004); blk.box(.006, .034, .08, '#eef0f2', .609, .103, 0, 0, .002); blk.box(.012, .06, .4, K, -.602, .092, 0, 0, .004); blk.box(.008, .04, .09, '#eef0f2', -.6105, .19, 0, 0, .002); for (const s of [-1, 1]) blk.box(.012, .018, .07, '#8e949a', -.606, .098, s * .14, 0, .004);
  const mt = (c, e, n) => { const m = new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, roughness: .3 }); m.userData = { d: e, n }; return m; }, hl = mt('#f3f7ff', .35, .55), tl = mt('#d81f22', .25, .7), am = mt('#ff9a1f', 0, 0); am.color.set('#c9b8a0');
  const part = (mat, list) => { const b = new Bag(); list.forEach((a) => b.box(...a)); const m = new T.Mesh(mergeGeometries(b.g), mat); g.add(m); }; part(hl, [-1, 1].flatMap((s) => [[.022, .015, .092, '#fff', .592, .25, s * .188, s * -.12, .005], [.075, .014, .014, '#fff', .555, .251, s * .24, s * .1, .004], [.02, .022, .012, '#fff', .597, .23, s * .222, 0, .003]])); part(tl, [[.014, .012, .44, '#fff', -.606, .272, 0, 0, .004], ...[-1, 1].map((s) => [.1, .024, .014, '#fff', -.555, .264, s * .243, 0, .005])]); part(am, [-1, 1].flatMap((s) => [[.012, .009, .05, '#fff', .603, .236, s * .185, 0, .003], [.016, .014, .05, '#fff', -.603, .24, s * .19, 0, .003], [.022, .008, .012, '#fff', .165, .372, s * .286, 0, .002]]));
  const mk = (b, m) => { const q = new T.Mesh(mergeGeometries(b.g), m); q.castShadow = q.receiveShadow = true; g.add(q); }; mk(paint, look(new T.MeshStandardMaterial({ vertexColors: true, roughness: .34, metalness: .18 }), { snow: .95, shine: 1 })); mk(blk, look(new T.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .1 }), { snow: .5 })); mk(glass, look(new T.MeshStandardMaterial({ vertexColors: true, roughness: .12, metalness: .3 }), { snow: .35 }));
  return { g, hl, tl, am };
}

/* a family out for a walk, dressed for the season: they hold hands and take turns with the stroller */
function theTwo() {
  const std = (c, o = {}) => new T.MeshStandardMaterial({ color: c, ...o }), g = new T.Group(), ppl = [], mat = std('#ffffff', { roughness: .85, vertexColors: true }), sleek = std('#ffffff', { roughness: .5, vertexColors: true }), mesh = (b, p, mt = mat) => { const m = new T.Mesh(mergeGeometries(b.g), mt); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; }, AL = .156, Y0 = new T.Vector3(0, -1, 0), v = new T.Vector3();
  const face = (b, r, skin, iris, x, y, dz, k = 1) => { for (const s of [-1, 1]) { const e = new T.SphereGeometry(.0098 * k, 10, 8); e.scale(.45, 1, .92); b.add(e, '#fbf8f3', x, y, s * dz); const i = new T.SphereGeometry(.0079 * k, 10, 8); i.scale(.42, 1, 1); b.add(i, iris, x + .0034 * k, y - .0004, s * dz * .97); const q = new T.SphereGeometry(.0046 * k, 8, 6); q.scale(.42, 1, 1); b.add(q, '#1a1512', x + .0061 * k, y - .0004, s * dz * .97); b.ball(.0016 * k, '#ffffff', x + .0082 * k, y + .003 * k, s * dz * .97 - .002 * k, 1, 1); } };
  /* clothes are turned on a lathe, then flattened front to back; patches lie on that surface for zips, pockets and seams */
  const turn = (b, pr, sx, c, seg = 22, y = 0, z = 0) => { const q = new T.LatheGeometry(pr.map(([r, h]) => new T.Vector2(Math.max(r, .0004), h)), seg); q.scale(sx, 1, 1); b.add(q, c, 0, y, z); };
  const at = (pr, y) => { for (let i = 1; i < pr.length; i++) if (y <= pr[i][1]) { const [r0, y0] = pr[i - 1], [r1, y1] = pr[i]; return lerp(r0, r1, clamp((y - y0) / Math.max(1e-5, y1 - y0))); } return pr[pr.length - 1][0]; };
  const patch = (b, pr, sx, y0, y1, c0, c1, d0, d1, off, c) => { const n = 14, m = 10, P = [], I = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const t = i / n, y = lerp(y0, y1, t), a = PI / 2 - lerp(c0, c1, t) - lerp(d0, d1, t) * (j / m * 2 - 1), R = at(pr, y) + off; P.push(R * Math.sin(a) * sx, y, R * Math.cos(a)); } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const k = i * (m + 1) + j; I.push(k, k + 1, k + m + 2, k, k + m + 2, k + m + 1); } const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); if (q.attributes.normal.getX(80) * Math.cos((c0 + c1) / 2) < 0) { q.setIndex(I.reverse()); q.computeVertexNormals(); } b.add(q, c); };
  /* his: heather gray joggers with cuffs, a navy zip up hoodie over a white tee */
  const NAVY = '#2b4168', RIB = '#22355a', JOG = '#9aa1aa', JOGD = '#7f868f', TEE = '#f4f3ef';
  const hisFit = (o) => {
    const pr = [[0, .203], [.058, .203], [.0635, .21], [.0655, .24], [.066, .3], [.0672, .342], [.0625, .366], [.045, .383], [.025, .392], [0, .395]], sx = .7, H = o.h;
    return { sx, pr, leg(q, s) { turn(q, [[0, -.19], [.0182, -.19], [.0192, -.183], [.0182, -.176], [.0235, -.168], [.0285, -.14], [.0315, -.09], [.0318, -.055], [.0285, -.028], [.0215, -.008], [0, 0]], 1, JOG, 16); turn(q, [[.0186, -.1905], [.0197, -.183], [.0186, -.1755]], 1, JOGD, 14); q.box(.004, .135, .0035, JOGD, 0, -.155, s * .0312, 0, .0015); q.cyl(.0145, .0145, .012, '#ffffff', 0, -.2, 0, 10); q.box(.068, .013, .04, '#ffffff', .012, -.2165, 0, 0, .006); q.box(.06, .021, .035, '#3a4760', .01, -.207, 0, 0, .01); q.box(.018, .012, .03, '#ffffff', .034, -.2045, 0, 0, .005); }, hips(q) { turn(q, [[0, .172], [.03, .172], [.05, .188], [.057, .206], [.057, .225], [0, .227]], sx, JOG); },
      fit(q, i) { turn(q, pr, sx, NAVY, 44); turn(q, [[.05, .1985], [.0635, .1985], [.0672, .203], [.0672, .2125], [.0655, .2165], [.06, .2165]], sx, RIB, 44);
        if (i === 2) { patch(q, pr, sx, .2, .386, 0, 0, .3, .62, .003, TEE); for (const s of [-1, 1]) { patch(q, pr, sx, .2, .384, s * .37, s * .72, .085, .13, .0056, '#34507d'); patch(q, pr, sx, .2, .38, s * .285, s * .6, .02, .03, .0066, '#d7dce2'); } }
        else if (i === 1) { patch(q, pr, sx, .3, .387, 0, 0, .02, .8, .003, TEE); for (const s of [-1, 1]) { patch(q, pr, sx, .3, .385, s * .05, s * .84, .05, .13, .0054, '#34507d'); patch(q, pr, sx, .3, .383, s * .02, s * .72, .02, .035, .0064, '#d7dce2'); } patch(q, pr, sx, .204, .301, 0, 0, .042, .042, .0032, '#d7dce2'); q.box(.005, .013, .0055, '#ffffff', .0505, .289, 0, 0, .001); }
        else { patch(q, pr, sx, .204, .378, 0, 0, .042, .055, .0032, '#d7dce2'); q.box(.005, .013, .0055, '#ffffff', .0475, .356, 0, 0, .001); }
        for (const s of [-1, 1]) { patch(q, pr, sx, .2175, .272, s * .8, s * .66, .4, .26, .0036, '#253a5f'); if (i < 2) { const x = .049, z = i ? .021 : .0145; q.box(.0034, .05, .0034, '#ffffff', x, .315, s * z, 0, .0014, 0, .1); q.box(.0046, .008, .0046, '#c9ced5', x - .001, .309, s * z, 0, .0015); } }
        { const t = new T.TorusGeometry(.0325, .0128, 9, 24); t.rotateX(PI / 2); t.scale(1, .95, 1.12); t.rotateZ(.22); q.add(t, NAVY, -.006, H - .001, 0); const hd = new T.SphereGeometry(.041, 16, 12); hd.scale(.72, .95, 1.12); q.add(hd, NAVY, -.037, H - .028, 0); const hi = new T.SphereGeometry(.03, 14, 8, 0, PI * 2, 0, 1.2); hi.scale(.8, .5, 1.1); q.add(hi, RIB, -.034, H - .003, 0); } },
      arm(t, i) { t.ball(.0232, NAVY, 0, -.004, 0, 1, 2); if (i === 2) { turn(t, [[0, -.082], [.0225, -.082], [.0245, -.075], [.022, -.066], [.0238, -.056], [.0225, -.045], [.0235, -.004]], 1, NAVY, 14); t.cyl(.0145, .0128, .078, o.skin, 0, -.152, 0, 10); } else { turn(t, [[0, -.143], [.0158, -.143], [.0168, -.136], [.0158, -.128], [.0212, -.121], [.0218, -.09], [.0222, -.05], [.0235, -.004]], 1, NAVY, 14); turn(t, [[.0162, -.1435], [.0173, -.136], [.0162, -.1275]], 1, RIB, 14); } t.ball(.0165, o.skin, 0, -.156, 0, 1.1, 2); }, sz: .0725, sy: H - .025 };
  };
  /* hers: a black set, high waisted leggings and a fitted zip top, with bright white sneakers */
  const BLK = '#1f2127', TOP = '#2b2d34', SEAM = '#626772', PUF = '#282a31';
  const herFit = (o) => {
    const pr = [[0, .198], [.044, .198], [.0545, .207], [.0565, .224], [.05, .25], [.0445, .272], [.0465, .294], [.0515, .316], [.0508, .333], [.0435, .347], [.0255, .357], [0, .361]], sx = .76, H = o.h, cut = (y0, y1, g2 = 0) => [[at(pr, y0) + g2, y0], ...pr.filter(([, y]) => y > y0 && y < y1).map(([a2, y]) => [a2 + g2, y]), [at(pr, y1) + g2, y1]];
    const bulge = (R, y0, y1, n, k) => { const v2 = [[0, y0], [R(0) - .004, y0]]; for (let i = 0; i < n; i++) for (let j = 1; j <= 6; j++) { const t = (i + j / 6) / n; v2.push([R(t) - .006 + Math.sin(j / 6 * PI) ** .6 * k, lerp(y0, y1, t)]); } v2.push([0, y1]); return v2; };
    return { sx, pr, sleek: true, leg(q, s) { turn(q, [[0, -.182], [.0138, -.182], [.0158, -.165], [.0195, -.135], [.0188, -.108], [.0205, -.085], [.0258, -.045], [.0282, -.006], [.0265, .008], [0, .012]], 1, BLK, 14); q.box(.005, .125, .0028, SEAM, -.002, -.15, s * .0232, 0, .001, s * -.055); q.cyl(.0142, .014, .02, '#ffffff', 0, -.2, 0, 12); q.box(.066, .016, .038, '#ffffff', .011, -.217, 0, 0, .007); q.box(.058, .021, .033, '#f3f4f6', .009, -.205, 0, 0, .01); q.box(.016, .005, .0345, '#c9cdd4', -.012, -.196, 0, 0, .002); }, hips(q) { turn(q, cut(.198, .268), sx, BLK); turn(q, [[0, .18], [.032, .182], [.044, .198]], sx, BLK); turn(q, cut(.258, .272, .0016), sx, '#2f3138'); },
      fit(q, i) {
        if (i === 0) { turn(q, bulge((t) => lerp(.0585, .0615, Math.sin(t * PI * .55)) * (t > .84 ? 1 - (t - .84) * 1.9 : 1), .24, .352, 5, .0105), sx + .06, PUF, 26); turn(q, bulge(() => .0335, .343, .375, 2, .009), .95, PUF, 22); q.box(.004, .125, .0035, '#8a8f99', .0515, .243, 0, 0, .001); q.box(.006, .013, .006, '#d9dce2', .053, .345, 0, 0, .001); return; }
        if (i === 1) { turn(q, [...cut(.264, .357, .0014), [0, .361]], sx, TOP); turn(q, [[.0232, .35], [.0236, .371], [.021, .372]], .98, TOP, 18); patch(q, pr, sx, .264, .345, 0, 0, .045, .06, .0032, '#9aa0aa'); q.box(.004, .02, .0032, '#9aa0aa', .0228, .35, 0, 0, .001); q.box(.0045, .012, .005, '#e3e6ea', .0385, .33, 0, 0, .001); for (const s of [-1, 1]) { patch(q, pr, sx, .266, .335, s * .75, s * .95, .028, .028, .0026, SEAM); patch(q, pr, sx, .266, .33, PI + s * .6, PI + s * .85, .028, .028, .0026, SEAM); } return; }
        turn(q, [...cut(.3, .357, 0), [0, .361]], sx, o.skin); turn(q, cut(.264, .323, .0014), sx, TOP); turn(q, cut(.264, .27, .0028), sx, '#34363e'); for (const s of [-1, 1]) { patch(q, pr, sx, .318, .352, s * .62, s * .98, .3, .26, .0018, TOP); patch(q, pr, sx, .318, .352, PI - s * .5, PI - s * .9, .3, .26, .0018, TOP); patch(q, pr, sx, .266, .32, s * .75, s * .75, .026, .026, .0026, SEAM); } },
      arm(t, i) { if (i === 0) { turn(t, bulge((k) => lerp(.0195, .0225, k), -.138, .004, 6, .0085), 1, PUF, 16); t.ball(.0215, PUF, 0, -.002, 0, 1, 2); t.cyl(.0148, .0148, .008, '#2f3138', 0, -.146, 0, 12); } else if (i === 1) { t.ball(.0182, TOP, 0, -.004, 0, 1, 2); turn(t, [[0, -.146], [.0135, -.146], [.0142, -.11], [.0165, -.06], [.0182, -.004]], 1, TOP, 14); turn(t, [[.0141, -.1465], [.0143, -.139]], 1, SEAM, 14); } else { t.ball(.0165, o.skin, 0, -.004, 0, 1, 2); t.cyl(.0165, .0122, .148, o.skin, 0, -.152, 0, 12); } t.ball(.0155, o.skin, 0, -.156, 0, 1.1, 2); }, sz: .0585, sy: H - .027 };
  };
  const person = (o) => {
    const p = new T.Group(), H = o.h, head = new T.Group(), hb = new Bag(), nb2 = new Bag(), fr = new Bag(); p.position.z = o.z; p.scale.setScalar(o.k); head.position.y = H; p.add(head);
    hb.ball(.052, o.skin, 0, .066, 0, 1.08); hb.ball(.0085, o.skin, .053, .06, 0); face(hb, .052, o.skin, o.eyes, .0468, .076, .0205); for (const s of [-1, 1]) { hb.box(.005, .0035, .0175, o.brow, .048, .0905, s * .021, s * -.1, 0); hb.ball(.0105, o.cheek, .0385, .053, s * .028, .75, 1); } { const m = new T.TorusGeometry(.0125, .0022, 5, 10, PI * .8); m.rotateZ(PI + PI * .1); m.rotateY(PI / 2); hb.add(m, '#b4574f', .0492, .049, 0); }
    if (o.long) { hb.ball(.053, o.hair, -.0105, .07, 0, 1.0); hb.box(.058, .145, .108, o.hair, -.033, -.066, 0, 0, .027); for (const s of [-1, 1]) hb.box(.046, .115, .022, o.hair, -.006, -.035, s * .0485, s * .12, .0105); fr.box(.026, .016, .084, o.hair, .034, .101, 0, 0, .007); fr.ball(.0585, o.hair, -.011, .084, 0, 1, 2); } else { hb.ball(.053, o.hair, -.011, .077, 0, .88); fr.box(.034, .02, .08, o.hair, .029, .104, 0, 0, .009); fr.ball(.056, o.hair, -.011, .087, 0, .9, 2); for (const s of [-1, 1]) hb.box(.018, .03, .008, o.hair, .008, .06, s * .0505, 0, .003); }
    nb2.cyl(.02, .02, .03, o.skin, 0, H - .004, 0, 8); mesh(hb, head); mesh(nb2, p); const bangs = mesh(fr, head);
    const hat = new Bag(); { const c = new T.SphereGeometry(.0585, 22, 12, 0, PI * 2, 0, 1.5); c.scale(1.09, 1.08, 1.05); c.rotateZ(.24); hat.add(c, o.scarf, -.0065, .079, 0); const t = new T.TorusGeometry(.0575, .0082, 7, 26); t.rotateX(PI / 2); t.scale(1.09, 1, 1.05); t.rotateZ(.24); hat.add(t, o.brim || o.scarf, -.0072, .084, 0); hat.ball(.0165, o.pom || '#ffffff', -.018, .15, 0); } const cap = mesh(hat, head);
    const O = o.wear(o), mt = O.sleek ? sleek : mat; { const q = new Bag(); O.hips(q); mesh(q, p, mt); } const legs = [-1, 1].map((s) => { const l = new T.Group(), q = new Bag(); O.leg(q, s); l.position.set(0, .225, s * (O.sleek ? .0262 : .0315)); mesh(q, l, mt); p.add(l); return l; });
    const fits = [0, 1, 2].map((i) => { const f = new T.Group(), q = new Bag(); O.fit(q, i); mesh(q, f, mt); const arms = [-1, 1].map((s) => { const a = new T.Group(), t = new Bag(); O.arm(t, i); a.position.set(0, O.sy, s * O.sz); mesh(t, a, mt); f.add(a); return a; }); p.add(f); return { f, arms }; });
    g.add(p); ppl.push({ p, head, cap, bangs, legs, fits, ...o });
  };
  person({ h: .395, w: .135, z: -.15, k: 1.045, out: -1, skin: '#eebf9d', cheek: '#ecb093', hair: '#4a3022', brow: '#3e281c', eyes: '#6f4522', scarf: '#8e96a1', wear: hisFit });
  person({ h: .362, w: .118, z: .155, k: .895, out: 1, long: true, skin: '#f2c8a8', cheek: '#f3b8a3', hair: '#59392a', brow: '#4a2f22', eyes: '#5d9168', scarf: '#22242a', brim: '#30333b', pom: '#3a3d46', wear: herFit });
  /* reach a hand to a point, bending the arm a little if it is near */
const qa = new T.Quaternion(), qb = new T.Quaternion(), eu = new T.Euler();
  const reach = (q, i, arm, [x, y, z], w = 1, rx = 0, rz = 0) => { const a = q.fits[i].arms[arm]; qb.setFromEuler(eu.set(rx, 0, rz)); if (w <= 0) { a.quaternion.copy(qb); a.scale.set(1, 1, 1); return; } v.set(x, y - q.p.position.y, z - q.z).divideScalar(q.k).sub(a.position); const d = v.length(); qa.setFromUnitVectors(Y0, v.normalize()); a.quaternion.copy(qb).slerp(qa, w); a.scale.set(1, lerp(1, clamp(d / AL, .72, 1.12), w), 1); };
  const mix3 = (a, b2, t) => [lerp(a[0], b2[0], t), lerp(a[1], b2[1], t), lerp(a[2], b2[2], t)], ez = (a, b2, x) => { const t = clamp((x - a) / (b2 - a)); return t * t * (3 - 2 * t); };
  /* the stroller */
  const car = new T.Group(), wheels = [], HX = .135, HY = .292; car.position.set(HX + .165, .005, -.165); g.add(car);
  const sb = new Bag(), rod2 = (A, B2, r, c) => { const p = new T.Vector3(...A), d = new T.Vector3(...B2).sub(p), q = new T.CylinderGeometry(r, r, d.length(), 7); q.translate(0, d.length() / 2, 0); q.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); sb.add(q, c, p.x, p.y, p.z); }, metal = '#aeb4bb', shell = '#38415a', shellD = '#2a3146', blush = '#f2b3c0';
  for (const s of [-1, 1]) { rod2([-.1, .04, s * .066], [.075, .15, s * .058], .005, metal); rod2([.1, .036, s * .06], [-.05, .15, s * .062], .005, metal); rod2([-.05, .15, s * .062], [-.165, HY, s * .055], .0055, metal); } const bar = new T.CapsuleGeometry(.0085, .1, 4, 8); bar.rotateX(PI / 2); sb.add(bar, '#5b4636', -.165, HY, 0); sb.box(.15, .035, .1, shellD, -.01, .055, 0, 0, .012);
  { const p = new T.Shape(); p.moveTo(-.085, .16); p.lineTo(-.075, .235); p.quadraticCurveTo(-.07, .25, -.055, .245); p.lineTo(-.02, .165); p.lineTo(.075, .165); p.quadraticCurveTo(.108, .17, .105, .145); p.quadraticCurveTo(.09, .11, .05, .108); p.lineTo(-.045, .112); p.quadraticCurveTo(-.08, .12, -.085, .16); const q = new T.ExtrudeGeometry(p, { depth: .096, bevelEnabled: true, bevelSize: .008, bevelThickness: .012, bevelSegments: 3, curveSegments: 8 }); q.translate(0, 0, -.048); sb.add(q, shell); }
  { const p = new T.Shape(); p.moveTo(-.058, .238); p.lineTo(-.018, .172); p.lineTo(.07, .171); p.lineTo(.07, .16); p.lineTo(-.03, .158); p.lineTo(-.068, .23); const q = new T.ExtrudeGeometry(p, { depth: .084, bevelEnabled: false }); q.translate(0, 0, -.042); sb.add(q, '#fdf3ee', .004, .004, 0); } mesh(sb, car);
  for (const [x, r] of [[-.1, .04], [.1, .034]]) for (const s of [-1, 1]) { const w = new T.Group(), q = new Bag(), t = new T.TorusGeometry(r - .008, .0085, 8, 20); q.add(t, '#22262e'); for (let i = 0; i < 3; i++) q.box(.006, (r - .008) * 2, .006, metal, 0, -(r - .008), 0, 0, 0, 0, i * PI / 3); q.g.slice(1).forEach(() => {}); w.position.set(x, r, s * .068); mesh(q, w); car.add(w); wheels.push([w, r]); }
  /* the canopy folds forward in rain, snow and summer sun */
  const can = new T.Group(), cb = new Bag(); for (let i = 0; i < 5; i++) { const q = new T.SphereGeometry(.1, 4, 18, PI * (1.36 + i * .125), PI * .126, 0, PI); q.rotateX(PI / 2); q.scale(1, .98, .6); cb.add(q, i % 2 ? shell : '#46547a'); } { const t = new T.TorusGeometry(.1, .0035, 5, 22, PI); t.scale(1, 1, 1); t.rotateY(PI / 2); t.scale(1, .98, .6); t.rotateZ(-PI * .14); cb.add(t, '#c9cfd6'); } const canM = new T.Mesh(mergeGeometries(cb.g), std('#ffffff', { roughness: .8, vertexColors: true, side: T.DoubleSide })); canM.castShadow = true; can.add(canM); can.position.set(-.048, .196, 0); car.add(can);
  /* the baby, snug under a blanket, with a bow, or a bear hat when it's cold */
  const baby = new T.Group(), bh = new T.Group(), b1 = new Bag(), skinB = '#f5cdb2'; baby.position.set(-.03, .2, 0); baby.rotation.z = .42; car.add(baby); bh.position.set(0, .032, 0); baby.add(bh);
  b1.ball(.0375, skinB, 0, .02, 0, .98, 3); b1.ball(.006, '#f0bda0', .0375, .015, 0, 1, 1); face(b1, .037, skinB, '#6b5138', .0325, .024, .0155, .86); for (const s of [-1, 1]) { b1.ball(.0092, '#f7b9a6', .0278, .0095, s * .0198, .85, 1); b1.ball(.008, skinB, -.002, .018, s * .037, 1, 1); } { const m = new T.TorusGeometry(.0085, .0019, 5, 10, PI * .85); m.rotateZ(PI + PI * .075); m.rotateY(PI / 2); b1.add(m, '#c4574f', .0355, .0075, 0); } mesh(b1, bh);
  const bow = new Bag(); { const c = new T.SphereGeometry(.0385, 18, 10, 0, PI * 2, 0, .85); c.rotateZ(.25); bow.add(c, '#6a4632', -.002, .021, 0); const t = new T.TorusGeometry(.0312, .0027, 6, 26); t.rotateX(PI / 2); bow.add(t, '#ffffff', 0, .0425, 0); for (const s of [-1, 1]) { const l = new T.SphereGeometry(.0125, 10, 8); l.scale(.6, .85, 1.15); bow.add(l, '#f27fa0', .0245, .05, s * .0125, 0, s * .4); } bow.ball(.0055, '#e2607f', .029, .0495, 0, 1, 1); } const bowM = mesh(bow, bh);
  const bear = new Bag(); { const c = new T.SphereGeometry(.0425, 18, 12, 0, PI * 2, 0, 1.35); c.rotateZ(.3); bear.add(c, '#f7ede1', -.003, .022, 0); const t = new T.TorusGeometry(.0415, .005, 6, 26); t.rotateX(PI / 2); t.rotateZ(.3); bear.add(t, '#ffffff', -.0055, .031, 0); for (const s of [-1, 1]) { bear.ball(.0135, '#f7ede1', -.004, .058, s * .027, 1, 2); bear.ball(.0085, blush, .0045, .059, s * .0275, 1, 1); } } const bearM = mesh(bear, bh);
  const arms = [-1, 1].map((s) => { const a = new T.Group(), q = new Bag(), t = new T.CapsuleGeometry(.0095, .026, 4, 8); t.translate(0, -.02, 0); q.add(t, '#ffe3e8'); q.ball(.0092, skinB, 0, -.043, 0, 1, 1); a.position.set(.006, .012, s * .031); mesh(q, a); baby.add(a); return a; }); const bod = new Bag(); bod.box(.045, .05, .058, '#ffe3e8', 0, -.03, 0, 0, .02); mesh(bod, baby);
  const bl = new Bag(); bl.box(.112, .036, .088, blush, .034, .158, 0, 0, .017); bl.box(.022, .04, .09, '#fff6f2', -.012, .158, 0, 0, .009); for (let i = 0; i < 6; i++) bl.ball(.0052, '#ffffff', .012 + (i % 3) * .028, .1945 - (i % 3) * .0008, (i < 3 ? -1 : 1) * .02, .5, 1); mesh(bl, car);
  /* one umbrella for the two of them, a clear cover for the stroller, and hearts when you tap */
  const um = new T.Group(), top = new T.Mesh(new T.ConeGeometry(.35, .15, 10, 1, true), std('#3d5fc4', { side: T.DoubleSide, roughness: .6 })), st = new T.Mesh(new T.CylinderGeometry(.007, .007, .54, 6), std('#e3e3e3')); top.position.y = .82; st.position.y = .55; top.castShadow = true; um.add(top, st); um.position.set(.05, 0, .03); g.add(um);
  const clear = new T.Mesh(new T.SphereGeometry(.13, 18, 12, 0, PI * 2, 0, 1.75), new T.MeshStandardMaterial({ color: '#dfeaf5', transparent: true, opacity: .2, roughness: .1, depthWrite: false })); clear.scale.set(1.0, .88, .62); clear.position.set(.005, .188, 0); car.add(clear);
  const hs = new T.Shape(); hs.moveTo(0, -.05); hs.bezierCurveTo(-.09, .012, -.05, .075, 0, .035); hs.bezierCurveTo(.05, .075, .09, .012, 0, -.05); const hg = new T.ExtrudeGeometry(hs, { depth: .016, bevelEnabled: true, bevelSize: .007, bevelThickness: .007, bevelSegments: 2, curveSegments: 10 }), hearts = [0, 1, 2, 3, 4, 5].map((i) => { const m = new T.Mesh(hg, new T.MeshStandardMaterial({ color: i % 2 ? '#ff7d95' : '#ff3f5f', emissive: '#ff2f55', emissiveIntensity: .45, roughness: .4 })); m.visible = false; g.add(m); return m; });
  let seasn = ''; const L = 26;
  return { g, step(time, now, seas, warm, motion, love, face2) {
    const k = seas === 'winter' ? 0 : seas === 'summer' ? 2 : 1; if (k !== seasn) { seasn = k; ppl.forEach((q) => { q.fits.forEach((f, i) => f.f.visible = i === k); q.cap.visible = k === 0; q.bangs.visible = k !== 0; }); bearM.visible = k === 0; bowM.visible = k !== 0; }
    /* out along the front of the house one way, then home the other, stopping when you tap */
    if (motion && love <= 0) this.t += Math.min(.1, Math.max(0, time - this.last)) * .25; this.last = time; const u = ((this.t + 8.05) % L + L) % L, back = u >= 13, x = (back ? u - 13 : u) - 6.5, X = back ? -x : x, e = clamp((5.7 - Math.abs(x)) * 2.4), sc2 = 1.06;
    g.position.set(X, .086, 2.405); g.scale.setScalar(Math.max(.001, e * sc2)); g.visible = e > .02; g.rotation.y = back ? PI : 0; const still = love > 0 ? clamp((1 - love) * 6) * clamp(love * 5) : 0;
    const c = Math.sin(this.t * 25), w = c * .46 * (1 - still), wetU = clamp(now.rain * 4 + now.snow * 2); um.scale.setScalar(Math.max(.001, wetU)); um.visible = clear.visible = wetU > .02; clear.material.opacity = .22 * wetU; const shade2 = Math.max(wetU, k === 2 && now.night < .5 ? .55 : 0); can.rotation.z = lerp(.42, -.3, shade2);
    wheels.forEach(([m, r]) => { m.rotation.z = -this.t / (r * sc2); });
    ppl.forEach((q, i) => {
      const s = i ? w : -w; q.legs[0].rotation.z = s; q.legs[1].rotation.z = -s; q.p.position.y = Math.abs(Math.cos(this.t * 25)) * .008 + Math.abs(Math.sin(love * PI * 4)) * still * .035;
      /* now and then they glance at each other or down at the stroller */
      const gl = Math.max(0, Math.sin(time * .5 + i * 2.2)) ** 6, dn = Math.max(0, Math.sin(time * .37 + 1 + i * 1.3)) ** 8; q.head.rotation.y = (i ? 1 : -1) * Math.max(gl * .7 * (1 - still), still * (.35 + .3 * Math.sin(love * 9))); q.head.rotation.z = -Math.max(dn * .22, still * .16);
    });
    /* whose turn it is to push, with a proper hand over: there is always a hand on the bar */
    const cyc = (this.t + 4.16) / 6.5, n0 = Math.floor(cyc), side = (n) => (((n + this.turn) % 2) + 2) % 2, P = lerp(side(n0), side(n0 + 1), ez(.84, 1, cyc - n0)), Z = lerp(-.165, .168, P); car.position.z = Z;
    const [him, her] = ppl, swing = Math.sin(this.t * 12.5) * .02 * (1 - still), rain2 = ez(.2, .5, wetU), bar2 = (dz) => [HX, HY + .006, Z + dz], hold = [.012 + swing, .236, .012], umb = [.05, lerp(.37, .41, P), .03], sw = w * .7, wave = still * .95;
    const hisIn = ez(.0, .12, P) * (1 - ez(.55, .8, P)), herIn = ez(.2, .45, P) * (1 - ez(.88, 1, P));
    reach(him, k, 0, bar2(-.035), 1 - ez(.12, .42, P), .06, sw + wave); reach(her, k, 1, bar2(.035), ez(.58, .88, P), -.06, sw + wave);
    reach(him, k, 1, mix3(mix3(hold, bar2(-.012), hisIn), mix3(bar2(.03), umb, P), rain2)); reach(her, k, 0, mix3(mix3(hold, bar2(.012), herIn), mix3(umb, bar2(-.03), P), rain2));
    baby.position.y = .2 + Math.sin(time * 1.4) * .0012 + Math.abs(Math.sin(love * PI * 6)) * still * .008; bh.rotation.y = Math.sin(time * .6) * .28; bh.rotation.x = Math.sin(time * .43) * .07; arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.set(s * -(.5 + still * 1.5 + Math.sin(time * 2.3 + i) * .1), 0, .75 + still * (1.1 + Math.sin(time * 13 + i * 2) * .45)); });
    hearts.forEach((m, i) => { const p = clamp((1 - love) * 1.55 - i * .1); m.visible = love > 0 && p > 0 && p < 1; if (!m.visible) return; const fromBaby = i % 2; m.position.set((fromBaby ? .27 : .02) + Math.sin(p * 5 + i) * .045, (fromBaby ? .33 : .58) + p * .6, fromBaby ? Z : (i - 2) * .05); m.scale.setScalar((fromBaby ? .95 : 1.25) * clamp(p * 6) * clamp((1 - p) * 4)); m.rotation.y = -g.rotation.y - face2 + Math.sin(p * 6 + i) * .3; });
  }, t: 0, last: 0, turn: 0 };
}

/* ---------- celebrations: fireworks over the skyline, balloons and a banner on the house, confetti, a peach on New Year's Eve ---------- */
const FESTS = {
  love: { b: ['#f58fb0', '#fbd3de', '#ffffff', '#e8b84c', '#e4577f'], f: ['#ff3d7a', '#ff86b0', '#ffb93d'], bg: '#fff7f3', ink: '#c23a63' },
  party: { b: ['#ff6b57', '#ffc83d', '#35b6a6', '#5b7cf0', '#f277b0'], f: ['#ff6b57', '#ffd24a', '#4fd6c3', '#7d98ff'], bg: '#fffaf0', ink: '#3458c9' },
  gold: { b: ['#e8b84c', '#f4dc98', '#ffffff', '#cfd6e0', '#2c3350'], f: ['#ffb52e', '#ffe08a', '#8fb0ff', '#ff6f5a', '#c58bff'], bg: '#18204a', ink: '#ffd98a' },
  july: { b: ['#d8302f', '#ffffff', '#2d57c4'], f: ['#ff2d28', '#ffffff', '#3f6bff'], bg: '#ffffff', ink: '#c5282a' }
};
function fireworks() {
  const N = 12, P = 170, L = 3, M = N * P * L, pos = new Float32Array(M * 3), hrt = new Float32Array(M * 2), inf = new Float32Array(M * 4), Q = rng(4242); let k = 0;
  for (let b = 0; b < N; b++) for (let i = 0; i < P; i++) {
    const u = 1 - 2 * (i + .5) / P, a = i * 2.39996 + Q() * .3, s = Math.sqrt(1 - u * u), t = i / P * PI * 2, hx = 16 * Math.sin(t) ** 3 / 17, hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17, r1 = Q(), r2 = Q(), fill = i % 4 === 0 ? .55 : 1;
    for (let l = 0; l < L; l++, k++) { pos.set([Math.cos(a) * s, u, Math.sin(a) * s], k * 3); hrt.set([hx * fill, hy * fill], k * 2); inf.set([b, l / L, r1, r2], k * 4); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('hrt', new T.BufferAttribute(hrt, 2)); g.setAttribute('inf', new T.BufferAttribute(inf, 4));
  const V = (n) => Array.from({ length: n }, () => new T.Vector4(0, 0, 0, -99)), C3 = () => Array.from({ length: N }, () => new T.Color()), u = { uT: { value: 0 }, uPx: { value: 1 }, uA: { value: 1 }, uB: { value: V(N) }, uK: { value: V(N) }, uC: { value: C3() }, uD: { value: C3() } };
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, vertexShader: `
    attribute vec2 hrt; attribute vec4 inf; uniform float uT; uniform float uPx; uniform vec4 uB[${N}]; uniform vec4 uK[${N}]; uniform vec3 uC[${N}]; uniform vec3 uD[${N}]; varying vec3 c; varying float soft;
    void main(){ soft = 0.;
      int b = int(inf.x + .5); vec4 B = uB[b], K = uK[b]; float t = uT - B.w - inf.y * .075, size = 0.; vec3 p = B.xyz; vec2 off = vec2(0.); c = vec3(0.);
      if (t > 0. && t < 1.) { /* the climb: a thin gold thread */
        if (inf.z < .1) { float e = 1. - (1. - t) * (1. - t), s = inf.w * .16; p = vec3(B.x, mix(B.y * .25, B.y, max(0., e - s)), B.z) + vec3(sin(inf.w * 40. + t * 9.), 0., cos(inf.z * 90.)) * .02; size = .05 * (1. - s * 5.); c = vec3(1., .78, .45) * (1. - s * 5.5) * .8; }
      } else if (t >= 1.) {
        float q = t - 1., life = K.y * (.75 + inf.z * .4), f = clamp(q / life, 0., 1.), go = 1. - exp(-2.7 * q);
        if (K.x > 2.5) { off = hrt * K.z * 1.15 * go; off.y -= .12 * q * q; }
        else { vec3 d = K.x > 1.5 ? normalize(vec3(position.x, position.y * .12, position.z)) : position; p += d * K.z * (.82 + inf.w * .2) * go; p.y -= (K.x > .5 && K.x < 1.5 ? .5 : .2) * q * q; }
        float tw = f > .45 ? .55 + .45 * sin(uT * 26. + inf.w * 60.) : 1.; size = mix(.19, .085, f) * (1. - inf.y * .6); float a = (1. - f * f) * (1. - inf.y * .8) * tw * step(f, .999);
        c = mix(mix(vec3(1., .98, .92), uC[b], smoothstep(0., .16, q)), uD[b], smoothstep(.35, .9, f)) * a;
        if (inf.z > .985 && inf.y < .1) { p = B.xyz; off = vec2(0.); size = K.z * 3.6; soft = 1.; c = mix(vec3(1., .96, .88), uC[b], .7) * exp(-3. * q) * smoothstep(0., .08, q) * .13; }
      }
      vec4 v = modelViewMatrix * vec4(p, 1.); v.xy += off; gl_Position = projectionMatrix * v; gl_PointSize = uPx * size / -v.z; if (size <= 0.) gl_Position = vec4(2., 2., 2., 1.);
    }`, fragmentShader: 'varying vec3 c; varying float soft; uniform float uA; void main(){ float d = length(gl_PointCoord - .5) * 2., a = smoothstep(1., .1, d); gl_FragColor = vec4(c * (a * a * 1.15 + smoothstep(.35, .1, d) * .4 * (1. - soft)) * uA, 0.); }' });
  const pts = new T.Points(g, m); pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 5;
  const spots = [[-6.4, 4.6, .4], [-3.0, 6.1, -5.6], [.2, 5.6, -5.8], [3.4, 5.6, -5.4], [5.9, 4.5, -3.2], [-6.0, 5.4, -3.6], [-1.6, 6.5, -6.0], [5.2, 5.6, -5.0], [6.4, 3.8, -.8]]; let next = .2, slot = 0, spot = 3, lit = 0; const glow = new T.Color('#ffd9a0'), boomed = new Uint8Array(N).fill(1);
  return { pts, u, glow, get lit() { return lit; }, step(time, dt, level, pal, hearts, night, boom) {
    u.uT.value = time; u.uA.value = clamp(night * 1.6 - .4); let live = false; lit = Math.max(0, lit - dt * 1.5);
    if (level > .02 && night > .35) { next -= dt; if (next <= 0) {
      const many = level > .8 && Q() < .35 ? 3 : level > .4 && Q() < .3 ? 2 : 1; for (let i = 0; i < many; i++) { spot = (spot + 2 + Math.floor(Q() * 5)) % spots.length; const s = spots[spot], F = pal.f, c = Math.floor(Q() * F.length), r0 = Q(), kind = hearts && r0 < .6 ? 3 : r0 < .7 ? 0 : r0 < .88 ? 1 : 2; u.uB.value[slot].set(s[0] + (Q() - .5) * 1.4, s[1] + (Q() - .5) * 1.2, s[2] + (Q() - .5), time + i * .22); u.uK.value[slot].set(kind, kind === 1 ? 2.5 : 1.75, (kind === 3 ? 1.05 : 1.15) + Q() * .5, 0); u.uC.value[slot].set(kind === 1 ? '#ffd58a' : F[c]); u.uD.value[slot].set(kind === 1 ? '#ff9a4a' : F[(c + 1 + Math.floor(Q() * (F.length - 1))) % F.length]); boomed[slot] = 0; slot = (slot + 1) % N; }
      next = lerp(3.4, .5, clamp(level)) * (.6 + Q() * .8); } }
    for (let i = 0; i < N; i++) { const t = time - u.uB.value[i].w; if (t < 3.8) live = true; if (!boomed[i] && t > 1) { boomed[i] = 1; lit = 1; glow.copy(u.uC.value[i]); boom?.(); } } pts.visible = live && night > .3; return live;
  } };
}
function celebrate() {
  const g = new T.Group(), made = {}; let cur = '', words = '', ban = null, arch = null; const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .28 }), glint = (c) => new T.Color(c);
  const balloons = (pal, love) => {
    const o = new T.Group(), b = new Bag(), Q = rng(909), ball = (x, y, z, r, c) => { const q = new T.SphereGeometry(r, 14, 10); q.scale(1, 1.1, 1); b.add(q, c, x, y, z); };
    /* a garland round the garage door */
    const line = [], steps = []; for (let i = 0; i <= 400; i++) { const t = PI * i / 400, p = 2 / 4.2, cx = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** p; line.push([2 - cx * 1.09, .06 + Math.sin(t) ** p * 1.12]); }
    let run = 0; const gap = .118; steps.push(line[0]); for (let i = 1; i < line.length; i++) { const [x0, y0] = line[i - 1], [x1, y1] = line[i], L = Math.hypot(x1 - x0, y1 - y0); let at = 0; while (run + L - at >= gap) { at += gap - run; run = 0; steps.push([lerp(x0, x1, at / L), lerp(y0, y1, at / L)]); } run += L - at; }
    steps.forEach(([x, y], i) => { for (let j = 0; j < 4; j++) { const t = j / 4 * PI * 2 + i * .8, r = .06 + Q() * .038, w = .066; ball(x + Math.cos(t) * w, y + Math.sin(t) * w, .57 + Math.sin(t + 1 + i) * .06, r, pal.b[Math.floor(Q() * pal.b.length)]); } });
    const am = b.mesh(mat); o.add(am);
    /* a bunch tied to the mailbox */
    const k = new Bag(), t0 = new T.Vector3(0, 0, 0), sp = new T.SphereGeometry(.105, 18, 14); sp.scale(1, 1.14, 1); const heart = () => { const s = new T.Shape(); s.moveTo(0, -.13); s.bezierCurveTo(-.21, .02, -.12, .17, 0, .08); s.bezierCurveTo(.12, .17, .21, .02, 0, -.13); const q = new T.ExtrudeGeometry(s, { depth: .05, bevelEnabled: true, bevelSize: .032, bevelThickness: .045, bevelSegments: 6, curveSegments: 14 }); q.translate(0, 0, -.025); return q; };
    [[0, .78, 0], [.13, .62, .06], [-.13, .64, .04], [.03, .6, -.13], [.1, .8, -.1], [-.1, .84, -.06]].forEach(([x, y, z], i) => { const c = pal.b[i % pal.b.length]; if (love && i % 2 === 0) k.add(heart(), i ? '#e4577f' : '#d9345f', x, y, z, PI / 4); else k.add(sp, c, x, y, z); const v = new T.Vector3(x, y - .11, z), q = new T.CylinderGeometry(.0025, .0025, v.length(), 3); q.translate(0, v.length() / 2, 0); q.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize())); k.add(q, '#ffffff', 0, 0, 0); });
    const bm = k.mesh(mat); bm.position.set(4.25, .54, 2.0); o.add(bm); o.userData.bunch = bm; return o;
  };
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 176; const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const bw = 1.62, bh = .28, pg = new T.PlaneGeometry(bw, bh, 28, 1), bmat = new T.MeshStandardMaterial({ map: tex, side: T.DoubleSide, roughness: .75, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0 }); ban = new T.Mesh(pg, bmat); ban.castShadow = true; ban.position.set(2, 1.66, .52); g.add(ban); const rest = pg.attributes.position.array.slice();
  const write = (txt, pal) => { const x = cv.getContext('2d'); x.fillStyle = pal.bg; x.fillRect(0, 0, 1024, 176); x.strokeStyle = pal.ink; x.lineWidth = 5; x.strokeRect(13, 13, 998, 150); x.fillStyle = pal.ink; x.textAlign = 'center'; x.textBaseline = 'middle'; const f = (s) => { x.font = `700 ${s}px Gabarito, ui-rounded, system-ui, sans-serif`; }; let s = 116; f(s); while (x.measureText(txt).width > 930 && s > 40) f(s -= 4); x.fillText(txt, 512, 95); tex.needsUpdate = true; };
  /* confetti, a light fall all day */
  const CN = 84, Q = rng(31), cm = new T.InstancedMesh(new T.PlaneGeometry(.075, .05), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .6 }), CN), cd = Array.from({ length: CN }, () => [(Q() * 2 - 1) * 5, Q() * 5, (Q() * 2 - 1) * 5, Q() * 6.3, .3 + Q() * .3]), d = new T.Object3D(); cm.frustumCulled = false; g.add(cm);
  /* the peach that comes down the tower at midnight */
  const pb = new Bag(); { const lobe = (k) => { const g2 = new T.SphereGeometry(.3, 28, 22), p = g2.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / .3; if (y < -.35) { const t = (-.35 - y) / .65; p.setXYZ(i, p.getX(i) * (1 - t * .25), p.getY(i) - t * t * .06, p.getZ(i) * (1 - t * .25)); } } g2.computeVertexNormals(); const q = pb.add(g2, '#ffc08a', k * .085, 0, -k * .085), c = q.attributes.color, qp = q.attributes.position, A = col('#ffcb96'), Bc = col('#f9604f'), t = new T.Color(); for (let i = 0; i < c.count; i++) { const u = (qp.getX(i) - qp.getZ(i)) * 1.15 - qp.getY(i) * .55; t.copy(A).lerp(Bc, Math.pow(clamp(.32 + u), 1.4)); c.setXYZ(i, t.r, t.g, t.b); } }; lobe(1); lobe(-1); pb.cyl(.018, .026, .14, '#7a5238', 0, .24, 0, 7); for (const [a, k] of [[PI / 4 - .2, 1.35], [PI / 4 + PI + .5, .95]]) { const l = new T.SphereGeometry(.16, 14, 8); l.scale(1, .13, .46); l.translate(.17, 0, 0); l.rotateZ(.35); l.rotateY(a); l.scale(k, k, k); pb.add(l, '#4f9a4a', 0, .33, 0); } }
  const peach = new T.Mesh(mergeGeometries(pb.g), new T.MeshStandardMaterial({ vertexColors: true, roughness: .5 })), ph = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: '#ff9a55', transparent: true, depthWrite: false, blending: T.AdditiveBlending })); peach.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vColor.rgb * .5;'); }; peach.scale.setScalar(1.25); ph.scale.setScalar(2.9); const pg2 = new T.Group(); pg2.add(peach, ph); pg2.position.set(-4.4, 7.35, -4.4); g.add(pg2);
  return { g, get theme() { return cur; }, set(theme, text, drop) {
    if (theme !== cur) { cur = theme; if (arch) arch.visible = false; arch = null; if (theme && theme !== 'july') { arch = made[theme] ||= balloons(FESTS[theme], theme === 'love'); if (!arch.parent) g.add(arch); arch.visible = true; } if (theme) for (let i = 0; i < CN; i++) cm.setColorAt(i, col(FESTS[theme].b[i % FESTS[theme].b.length])); if (cm.instanceColor) cm.instanceColor.needsUpdate = true; words = ''; }
    if (text !== words) { words = text; if (text) write(text, FESTS[theme] || FESTS.gold); } ban.visible = !!text && !!theme; cm.visible = !!theme; pg2.visible = drop != null; if (drop != null) pg2.userData.to = lerp(7.35, 6.42, clamp(drop));
  }, step(time, wind, night, dt) {
    bmat.emissiveIntensity = night * .5; ph.material.opacity = .25 + night * .45; if (pg2.visible) { pg2.position.y = lerp(pg2.position.y, pg2.userData.to, 1 - Math.exp(-dt * 6)); peach.rotation.y = Math.sin(time * .8) * .25; }
    if (ban.visible) { const p = pg.attributes.position; for (let i = 0; i < p.count; i++) { const x = rest[i * 3] / (bw / 2), y = rest[i * 3 + 1]; p.setY(i, y - (1 - x * x) * .05); p.setZ(i, Math.sin(x * 5 + time * (1.4 + wind * 2)) * (.008 + wind * .02) * (1 - x * x * .8)); } p.needsUpdate = true; pg.computeVertexNormals(); }
    if (arch) { const b = arch.userData.bunch; b.rotation.z = -Math.sin(time * 1.1) * .05 - wind * .16; b.rotation.x = Math.cos(time * .8) * .06; }
    if (cm.visible) { for (let i = 0; i < CN; i++) { const o = cd[i], y = (((o[1] - time * o[4]) % 5) + 5) % 5; d.position.set(o[0] + Math.sin(time * .7 + o[3]) * .35, y + .04, o[2] + Math.cos(time * .6 + o[3]) * .3); d.rotation.set(time * 2.1 + o[3], o[3] * 2, time * 1.4 + o[3]); d.scale.setScalar(clamp(y * 3) * clamp((5 - y) * 2)); d.updateMatrix(); cm.setMatrixAt(i, d.matrix); } cm.instanceMatrix.needsUpdate = true; }
  } };
}
/* a storm front that looms behind the skyline during a warning; it faces you however the block is turned */
function wallCloud() {
  const g = new T.Group(), mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, opacity: 0 }), Q = rng(77), rows = [], S2 = Math.SQRT1_2;
  for (const [n, y, d, s, k] of [[19, 1.5, -2.4, 1.75, 1], [21, .35, -1.2, 1.5, .84], [23, -.75, 0, 1.2, .68]]) {
    const b = []; for (let i = 0; i < n; i++) { const u = (i / (n - 1) - .5) * 32 + (Q() - .5) * .8, r = s * (.72 + Q() * .55), q = new T.IcosahedronGeometry(r, 3), h = y + Math.cos(u * .12) * .8 + (Q() - .5) * .7; q.scale(1.25, .82, 1.1); q.rotateY(PI / 4); q.translate(u * S2 + d * S2, h, -u * S2 + d * S2);
      const p = q.attributes.position, c = new Float32Array(p.count * 3); for (let j = 0; j < p.count; j++) { const v = clamp((p.getY(j) - h) / (r * .82) * .5 + .5), e = k * lerp(.36, 1, v * v * (3 - 2 * v)); c[j * 3] = e * .98; c[j * 3 + 1] = e; c[j * 3 + 2] = e * 1.03; } q.setAttribute('color', new T.BufferAttribute(c, 3)); b.push(q); }
    const m = new T.Mesh(mergeGeometries(b), mat); g.add(m); rows.push(m);
  }
  g.position.set(-8.6, 2.6, -8.6); g.visible = false;
  return { g, step(time, v, night, tint) { g.visible = v > .02; if (!g.visible) return; mat.opacity = clamp(v * 1.3); mat.color.set(tint ? '#74847a' : '#76808f').lerp(col('#333c55'), night * .75); g.position.y = 2.6 - (1 - v) * 2.2; rows.forEach((m, i) => { const w = Math.sin(time * .05 + i * 1.7) * .9; m.position.set(w * S2, Math.sin(time * .11 + i) * .08, -w * S2); }); } };
}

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
  /* chimney smoke */
  const smoke = Array.from({ length: 6 }, () => { const q = new T.Mesh(new T.IcosahedronGeometry(.12, 2), new T.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: .5, roughness: 1, depthWrite: false })); g.add(q); return q; });
  return { g, cars, who, um, legs, smoke };
}

/* ---------- the trail and the people on it ---------- */
const trailX = (z) => 4.99 + .27 * Math.sin((z + 1) * .9), trailLamps = [[1.25, .56], [-.7, -.57], [-2.35, .57], [-4.15, -.57]];
function trailFolk() {
  const g = new T.Group(), mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75 }), mk = (b) => { const m = new T.Mesh(mergeGeometries(b.g), mat); m.castShadow = true; return m; }, list = [];
  const rod = (b, a, c, r, col2) => { const A = new T.Vector3(...a), d = new T.Vector3(...c).sub(A), q = new T.CapsuleGeometry(r, d.length(), 3, 7); q.translate(0, d.length() / 2, 0); q.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); b.add(q, col2, ...a); };
  const limb = (len, r, c, shoe) => { const b = new Bag(); b.add(new T.CapsuleGeometry(r, len, 3, 7), c, 0, -len / 2, 0); if (shoe) b.box(.06, .024, .036, shoe, .012, -len - r - .004, 0, 0, .008); return mk(b); };
  const head = (b, x, y, skin, hair, helmet) => { b.ball(.047, skin, x, y, 0, 1.08, 2); b.add(new T.SphereGeometry(.052, 12, 7, 0, PI * 2, 0, PI * (helmet ? .5 : .46)), hair, x - .003, y + .008, 0, 0, 0, helmet ? -.12 : .1); };
  /* heading +x */
  const bike = (frame, shirt, skin, helmet, basket) => {
    const o = new T.Group(), b = new Bag(), R = .082, wh = [-.13, .13].map((x) => { const w = new Bag(), t = new T.TorusGeometry(R, .0105, 6, 22); w.add(t, '#1f2329'); for (let i = 0; i < 4; i++) w.box(.004, R * 1.9, .004, '#aeb5bc', 0, -R * .95, 0, 0, 0, 0, i * PI / 4); const m = mk(w); m.position.set(x, R + .01, 0); o.add(m); return m; });
    const P = { h: [-.13, .092, 0], c: [-.02, .1, 0], s: [-.055, .235, 0], t: [.09, .235, 0], f: [.13, .092, 0] }; for (const [a, c] of [['h', 'c'], ['h', 's'], ['c', 's'], ['s', 't'], ['c', 't'], ['t', 'f']]) rod(b, P[a], P[c], .0095, frame); b.box(.07, .018, .04, '#23262d', -.06, .25, 0, 0, .008); rod(b, [.085, .28, -.05], [.085, .28, .05], .007, '#23262d'); rod(b, P.t, [.085, .28, 0], .008, frame); if (basket) b.box(.07, .05, .09, '#b98252', .15, .235, 0, 0, .01);
    rod(b, [-.05, .29, 0], [.012, .41, 0], .04, shirt); for (const s of [-1, 1]) rod(b, [.015, .4, s * .042], [.082, .292, s * .046], .013, skin); head(b, .045, .495, skin, helmet, true); o.add(mk(b));
    const legs = [1, -1].map((s) => { const m = limb(.115, .0165, '#2b3345', '#f4f1ea'); m.position.set(-.035, .262, s * .032); o.add(m); return m; });
    const bl = new T.Mesh(new T.SphereGeometry(.012, 8, 6), new T.MeshBasicMaterial({ color: '#fff6d8' })); bl.position.set(.11, .262, 0); o.add(bl);
    o.go = (t, sp) => { wh.forEach((w) => { w.rotation.z = -t * sp / R; }); legs.forEach((l, i) => { l.rotation.z = .42 + Math.sin(t * sp * 6 + i * PI) * .38; }); }; g.add(o); return o;
  };
  const walker = (shirt, pants, skin, hair, run, extra) => {
    const o = new T.Group(), b = new Bag(); rod(b, [0, .225, 0], [run ? .018 : .004, .325, 0], .043, shirt); head(b, run ? .03 : .008, .435, skin, hair); extra?.(b); o.add(mk(b));
    const legs = [1, -1].map((s) => { const m = limb(.13, .0185, pants, '#f4f1ea'); m.position.set(0, .2, s * .024); o.add(m); return m; }), arms = [1, -1].map((s) => { const m = limb(.09, .0135, skin); m.position.set(.008, .345, s * .056); if (run) m.rotation.z = .6; o.add(m); return m; });
    o.go = (t, sp) => { const w = t * (run ? 11 : 6), a = run ? .75 : .42; legs.forEach((l, i) => { l.rotation.z = Math.sin(w + i * PI) * a; }); arms.forEach((l, i) => { l.rotation.z = (run ? .55 : .05) - Math.sin(w + i * PI) * a * .8; }); o.children[0].position.y = run ? Math.abs(Math.sin(w)) * .018 : 0; }; g.add(o); return o;
  };
  const scooter = () => { const o = walker('#ef4f7a', '#2b3345', '#8a5a3c', '#191512', false, (b) => { b.box(.27, .016, .06, '#2fae74', .02, .036, 0, 0, .008); rod(b, [.14, .05, 0], [.115, .3, 0], .009, '#23262d'); rod(b, [.115, .3, -.05], [.115, .3, .05], .007, '#23262d'); for (const x of [-.1, .15]) { const c = new T.CylinderGeometry(.026, .026, .018, 12); c.rotateX(PI / 2); b.add(c, '#1f2329', x, .027, 0); } }); o.go = (t) => { o.children[1].rotation.z = .12; o.children[2].rotation.z = -.16; for (const i of [3, 4]) o.children[i].rotation.z = 1.05; }; o.children.slice(1, 3).forEach((l) => { l.position.y = .225; }); return o; };
  const dog = (b) => { b.box(.13, .065, .055, '#f0ead9', .2, .075, .1, 0, .025); b.box(.06, .06, .052, '#8a5a3c', .275, .115, .1, 0, .02); for (const x of [.155, .245]) for (const z of [.082, .118]) b.cyl(.009, .009, .07, '#e0d8c4', x, .008, z, 5); rod(b, [.05, .24, .06], [.25, .15, .1], .003, '#d8402f'); };
  const pram = (b) => { b.box(.15, .08, .1, '#3f5bd9', .19, .14, 0, 0, .03); b.add(new T.SphereGeometry(.068, 12, 6, 0, PI * 2, 0, PI * .5), '#2f46ad', .165, .2, 0); rod(b, [.12, .2, 0], [.05, .27, 0], .007, '#23262d'); for (const x of [.13, .25]) for (const z of [-.045, .045]) { const c = new T.CylinderGeometry(.032, .032, .012, 12); c.rotateX(PI / 2); b.add(c, '#1f2329', x, .036, z); } };
  list.push([bike('#ff5a3c', '#ffc83d', '#c98f66', '#ffffff', true), 1, .8, 5.4, 1], [bike('#2fae9b', '#3f5bd9', '#8a5a3c', '#e5533d'), -1, .95, .6, 1], [walker('#ff7a4d', '#2b3345', '#e0b08c', '#5a3a24', true), 1, .46, 2.2, 1], [walker('#17a398', '#4a4f5c', '#8a5a3c', '#191512', true), -1, .5, 6.3, 0], [walker('#7d4fa0', '#33405a', '#c98f66', '#2b1d16', false, dog), 1, .2, 6.9, 0], [walker('#eceff2', '#5b6f8f', '#e0b08c', '#7a4a2a', false, pram), -1, .19, 3.6, 0], [scooter(), -1, .68, 4.6, 0]);
  const A = -5.9, B2 = 2.0, L = B2 - A;
  return { g, kind: (i) => ['bell', 'bell', 'hey', 'hey', 'dog', 'hey', 'bell'][i] || 'hey', where: () => list.map(([o]) => o.visible ? [o.position.x, o.position.z] : null), step(time, rain, who = -1, hop = 0) { list.forEach(([o, d, sp, off, hardy], idx) => { const u = ((time * sp + off) % L + L) % L, z = d > 0 ? A + u : B2 - u, sl = (trailX(z + .02) - trailX(z - .02)) / .04, l = Math.hypot(sl, 1), side = d * -.21, e = clamp(Math.min(u, L - u) * 2.2) * (hardy ? 1 : clamp(1.6 - rain * 3)); o.position.set(trailX(z) + side / l, .044 + (idx === who ? Math.abs(Math.sin(hop * 6.283)) * .12 : 0), z - side * sl / l); o.rotation.y = Math.atan2(-d, d * sl); o.scale.setScalar(Math.max(.001, e)); o.visible = e > .02; if (o.visible) o.go(time, sp); }); } };
}
/* ---------- the subway: two silver trains on one loop under the block ---------- */
function trains(opt) {
  const g = new T.Group(), body = new Bag(), lit = new Bag(), L = 1.34, W = .46, H = .6, N = 4, P = 1.42, Y = -1.32, R = rng(99);
  const sil = '#b4bcc4', dk = '#1d2026';
  { const p = new T.Shape(), w = W / 2 - .02; p.moveTo(-w + .03, 0); p.lineTo(w - .03, 0); p.quadraticCurveTo(w, 0, w, .04); p.lineTo(w, H - .15); p.quadraticCurveTo(w - .01, H - .02, w - .13, H - .02); p.lineTo(-w + .13, H - .02); p.quadraticCurveTo(-w + .01, H - .02, -w, H - .15); p.lineTo(-w, .04); p.quadraticCurveTo(-w, 0, -w + .03, 0);
    const e = new T.ExtrudeGeometry(p, { depth: L - .05, bevelEnabled: true, bevelSize: .02, bevelThickness: .025, bevelSegments: 2, curveSegments: 5 }); e.translate(0, 0, -(L - .05) / 2); e.rotateY(PI / 2); body.add(e, sil, 0, .05, 0); }
  for (const s of [-1, 1]) { const z = s * W / 2; for (let i = 0; i < 5; i++) body.box(L - .06, .012, .012, '#aeb5bc', 0, .075 + i * .031, z, 0, 0); body.box(L - .05, .21, .012, dk, 0, .3, z, 0, 0);
    for (const [c, y] of [['#e8622a', .238], ['#f2b233', .262], ['#6db5e0', .286]]) body.box(L - .05, .0235, .016, c, 0, y, z, 0, 0);
    for (const x of [-.42, 0, .42]) { body.box(.17, .23, .018, '#a9b1b9', x, .08, z, 0, 0); body.box(.17, .2, .018, '#2a2e36', x, .31, z, 0, 0); for (const q of [-.041, .041]) lit.box(.062, .15, .02, '#ffdb97', x + q, .325, z, 0, 0); body.box(.006, .42, .022, '#4d535b', x, .08, z, 0, 0); for (const [c, y] of [['#e8622a', .238], ['#f2b233', .262], ['#6db5e0', .286]]) body.box(.17, .0235, .02, c, x, y, z, 0, 0); }
    for (const x of [-.21, .21]) { lit.box(.2, .125, .014, '#ffdb97', x, .345, z, 0, 0); body.box(.01, .125, .02, dk, x, .345, z, 0, 0); for (const q of [-.055, .05]) if (R() < .75) { body.add(new T.SphereGeometry(.017, 8, 6), ['#5b4336', '#3a4353', '#7a5a44'][Math.floor(R() * 3)], x + q, .4, z * 1.004); body.box(.04, .038, .018, ['#5b4336', '#3a4353', '#46607a'][Math.floor(R() * 3)], x + q, .347, z, 0, 0); } }
    lit.box(.07, .11, .014, '#ffdb97', s * .6, .35, z, 0, 0); }
  body.box(L - .3, .03, .2, '#969ea7', 0, H + .02, 0, 0, .012); for (const x of [-.4, 0, .4]) body.box(.24, .02, .16, '#7a828b', x, H + .045, 0, 0, .006); for (const x of [-.42, .42]) { body.box(.3, .09, .3, '#33363c', x, 0, 0, 0, .01); }
  /* both ends: black face, silver surround, three panes */
  for (const s of [-1, 1]) { const x = s * L / 2; body.box(.016, .5, .37, dk, x, .09, 0, 0, 0); for (const z of [-.12, 0, .12]) lit.box(.02, .13, z ? .085 : .06, '#ffdb97', x, .355, z, 0, 0); for (const [c, y] of [['#e8622a', .238], ['#f2b233', .262], ['#6db5e0', .286]]) body.box(.02, .0235, .37, c, x, y, 0, 0, 0); body.box(.03, .035, .38, sil, x, .07, 0, 0, .008); lit.box(.022, .035, .14, '#ffb23a', x, .515, 0, 0, 0); }
  const bm = look(new T.MeshStandardMaterial({ vertexColors: true, roughness: .36, metalness: .22 }), { snow: 0, self: [.12, .3] }), lm = new T.MeshBasicMaterial({ vertexColors: true });
  const A = new T.InstancedMesh(mergeGeometries(body.g), bm, N * 2), B2 = new T.InstancedMesh(mergeGeometries(lit.g), lm, N * 2); A.castShadow = A.receiveShadow = true; A.frustumCulled = B2.frustumCulled = false; g.add(A, B2);
  const lampG = mergeGeometries([-.13, .13].map((z) => { const q = new T.SphereGeometry(.026, 10, 8).toNonIndexed(); q.translate(0, .15, z); return q; })), heads = new T.InstancedMesh(lampG, new T.MeshBasicMaterial({ color: '#fffbe8' }), 2), tails = new T.InstancedMesh(lampG, new T.MeshBasicMaterial({ color: '#ff3b30' }), 2); heads.frustumCulled = tails.frustumCulled = false; g.add(heads, tails);
  const gt = glowTex(), glow = [0, 1].map(() => { const q = new T.Sprite(new T.SpriteMaterial({ map: gt, color: '#fff0c2', transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: .5 })); q.scale.setScalar(.95); g.add(q); return q; });
  /* one lap: a rounded square, driven at a steady pace with a stop at the station */
  const Q = 5.64, r = 1.5, a = Q - r, side = 2 * a + r * PI / 2, LAP = side * 4;
  const at = (s) => { s = ((s % LAP) + LAP) % LAP; const k = Math.floor(s / side), u = s - k * side; let x, z; if (u < 2 * a) { x = -a + u; z = Q; } else { const t = (u - 2 * a) / r; x = a + Math.sin(t) * r; z = a + Math.cos(t) * r; } for (let i = 0; i < k; i++) [x, z] = [z, -x]; return [x, z]; };
  const STOP = a - .65 + (N - 1) * P / 2, V = 1.75, AC = .75, wait = 4.5, table = []; let T1 = 0;
  if (opt.station) { let s = 0, t = 0; const dt = .02; while (s < LAP) { table.push(s); const v = Math.min(V, Math.sqrt(2 * AC * s) + .03, Math.sqrt(2 * AC * Math.max(0, LAP - s)) + .03); s += v * dt; t += dt; } T1 = t; }
  const PER = opt.station ? T1 + wait : LAP / V, dist = (t) => { t = ((t % PER) + PER) % PER; if (!opt.station) return t * V; if (t < wait) return 0; const i = (t - wait) / .02, j = Math.min(table.length - 1, Math.floor(i)); return lerp(table[j], table[Math.min(table.length - 1, j + 1)] ?? LAP, i - j); };
  const o = new T.Object3D();
  const spotsT = Array.from({ length: N * 2 }, () => [99, 99]);
  return { g, PER, where: () => spotsT, step(time, n, motion, horn = 0) {
    for (let k = 0; k < 2; k++) { const lead = STOP + dist(time + 3.2 + k * PER / 2);
      for (let i = 0; i < N; i++) { const s = lead - i * P, [x1, z1] = at(s + .44), [x2, z2] = at(s - .44), ang = Math.atan2(-(z1 - z2), x1 - x2); o.position.set((x1 + x2) / 2, Y, (z1 + z2) / 2); spotsT[k * N + i][0] = o.position.x; spotsT[k * N + i][1] = o.position.z; o.rotation.set(0, ang, 0); o.updateMatrix(); A.setMatrixAt(k * N + i, o.matrix); B2.setMatrixAt(k * N + i, o.matrix);
        if (!i || i === N - 1) { const f = i ? -1 : 1, m = i ? tails : heads; o.position.x += Math.cos(ang) * f * L / 2; o.position.z -= Math.sin(ang) * f * L / 2; o.updateMatrix(); m.setMatrixAt(k, o.matrix); if (!i) { glow[k].position.set(o.position.x + Math.cos(ang) * .12, Y + .16, o.position.z - Math.sin(ang) * .12); glow[k].material.opacity = Math.min(1, lerp(.3, .7, n) + horn * .8); glow[k].scale.setScalar(.95 + horn * 1.1); } } } }
    A.instanceMatrix.needsUpdate = B2.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = tails.instanceMatrix.needsUpdate = true; } };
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

export function createWorld(canvas, opt = {}) {
  opt = { station: true, full: true, ...opt };
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.setClearColor(0, 0);
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 5, 90), stage = new T.Group(); sc.add(stage);
  const B = buildWorld(opt), M = movers(B), C = clouds(), X = weather(), TR = trains(opt), FK = opt.full ? trailFolk() : null, CAR = familyCar(), CP = [2.5, 0, 1.24]; CAR.g.position.set(CP[0], .042, CP[2]); CAR.g.rotation.y = -PI / 2 - .03; CAR.g.scale.setScalar(1.06); stage.add(CAR.g); const US = theTwo(); stage.add(US.g); const FW = fireworks(), CB = celebrate(), WC = wallCloud(); CB.set('', '', null); stage.add(FW.pts, CB.g); sc.add(WC.g); let fest = { theme: '', text: '', drop: null, fire: 0 }, boomCb = null, severe = 0, tornado = false, sev = 0; if (FK) stage.add(FK.g); stage.add(B.root, M.g, C.g, X.g, TR.g);
  const hemi = new T.HemisphereLight('#dff0ff', '#c79f7a', 1.5), sun = new T.DirectionalLight('#fff1d6', 3.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; sun.shadow.radius = 5; sc.add(hemi, sun, sun.target);
  const warm = [new T.PointLight('#ffb35c', 0, 5.5, 1.7), new T.PointLight('#ffc27a', 0, 4.6, 1.7), new T.PointLight('#ffc27a', 0, 4.6, 1.7), new T.PointLight('#ff9a6a', 0, 7, 1.6)]; warm[0].position.set(B.porch[0], .85, B.porch[2] + .25); warm[1].position.set(...B.lamps[0]); warm[2].position.set(...B.lamps[1]); warm[3].position.set(-3.55, 1.7, -3.2); warm.forEach((l) => stage.add(l)); const flame = new T.PointLight('#ffb04f', 0, 4.4, 1.7); flame.position.set(-.85, 1.65, 1.2); stage.add(flame);
  const SGN = B.sign, gt = glowTex(), halos = [...B.lamps.map((p) => [p, 1.0, '#ffd08a']), [B.entry, .75, '#ffb560'], [[-4.4, 5.6, -4.4], 1.9, '#ffcf6a'], [SGN, 3.6, '#ffc074'], ...B.barn.map((p) => [p, .55, '#ffc070']), [[2.05, 3.8, -4.6], 1.2, '#dfe9ff'], [[3.38, 3.8, -4.5], 1.2, '#dfe9ff'], [[-4.91, 4.68, -2.42], 1.25, '#ffd890'], [[-4.19, 4.68, -2.42], 1.25, '#ffd890'], [[-1.1, 5.5, -4.45], 1.1, '#ffcf6a'], [[.5, 5.35, -4.72], 1.3, '#a9c8ff'], [opt.old ? [-2.1, 1.2, -1.3] : [-2.55, .95, -2.62], 2.1, opt.old ? '#ffb45a' : '#ff7a66'], [[-1.05, 1.42, .95], 2.5, '#ffbf5e'], [[2, 2.86, .5], .95, '#5f92ff'], [[4.86, 1.34, -3.05], 3.3, '#9a6bff'], [[4.42, 1.2, 5.5], 1.55, '#3fb8ff'], ...(opt.full ? trailLamps.map(([z, o]) => [[trailX(z) + o * .86, .8, z], .8, '#ffc67a']) : [])].map(([p, s, c]) => { const q = new T.Sprite(new T.SpriteMaterial({ map: gt, color: c, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 })); q.position.set(...p); q.scale.setScalar(s); stage.add(q); return q; });
  const pool = new T.MeshBasicMaterial({ map: gt, color: '#ffb45e', transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); for (const [x, , z] of B.lamps) { const q = new T.Mesh(new T.PlaneGeometry(2.5, 2.5), pool); q.rotation.x = -PI / 2; q.position.set(x, .1, z); stage.add(q); } const poolR = pool.clone(), poolW = pool.clone(); poolR.color.set('#ff4a32'); poolW.color.set('#ffc36e'); for (const [m, x, z, a] of [[poolW, -3.95, .42, 3.9], [poolW, -3.95, .42, 2.2], ...(opt.full ? trailLamps.map(([z, o]) => [poolW, trailX(z) + o * .4, z, 1.9]) : [])]) { const q = new T.Mesh(new T.PlaneGeometry(a, a), m); q.rotation.x = -PI / 2; q.position.set(x, .06, z); stage.add(q); }
  const shade = new T.Mesh(new T.PlaneGeometry(17, 17), new T.MeshBasicMaterial({ map: gt, color: '#1a2340', transparent: true, opacity: .3, depthWrite: false })); shade.rotation.x = -PI / 2; shade.position.y = -4.1; shade.renderOrder = -1; sc.add(shade);

  const now = { sun: .5, up: 1, night: 0, cloud: .2, gloom: 0, rain: 0, snow: 0, settled: 0, fog: 0, storm: 0, wind: .3, wet: 0 }, want = { ...now };
  let seas = '', xm = false, warmDay = false, yaw = .0, vy = 0, intro = 1, time = 0, last = 0, raf = 0, on = false, quiet = 0, W0 = 390, H0 = 700, top = .3, bot = .3, frames = 0, held = false, goal = null, slow = 0, still0 = 0, flash = 0, nextFlash = 3;
  const still = matchMedia('(prefers-reduced-motion: reduce)'); let motion = !still.matches; still.addEventListener?.('change', () => { motion = !still.matches; wake(); });
  const q = new T.Object3D();

  let candles = 8, K = 1, topTo = null, botTo = 0, Z = 1, TX = 0, TY = 0, base = 0;
  /* how far the view may move at a given zoom, so the block never leaves the screen */
  const ZMAX = 6; let S1 = 1, trip = null, px = 0, py = 0;
  const lim = (z, x, y) => { const k = clamp((1 - 1 / z) * 1.5), my = (top + (1 - top - bot) * .5) * H0; return [clamp(x, lerp(W0 / 2, W0 / 2 - 7.6 * S1, k), lerp(W0 / 2, W0 / 2 + 7.6 * S1, k)), clamp(y, lerp(H0 / 2, my - 6.6 * S1, k), lerp(H0 / 2, my + 6.6 * S1, k))]; };
  function frameCam() { if (Z === 1) { TX = W0 / 2; TY = H0 / 2; }
    cam.aspect = W0 / H0; const el = .5, room = clamp(1 - top - bot, .3, 1) * H0; /* fit the block, about 17.4 wide and 14.6 tall on screen, into the free band */
    const s = K > 1 ? Math.min(W0 / 17.3 * K, room / 14.5) : Math.min(W0 / 17.3, room / 14.8), dist = H0 / s / (2 * Math.tan(cam.fov * PI / 360)); S1 = s;
    cam.position.set(Math.sin(PI / 4) * Math.cos(el), Math.sin(el), Math.cos(PI / 4) * Math.cos(el)).multiplyScalar(dist); cam.lookAt(0, 0, 0); cam.near = Math.max(1, dist - 25); cam.far = dist + 40;
    const mid = (top + (1 - top - bot) * .5 - .5) * H0; base = -mid - 1.52 * s; cam.setViewOffset(W0 * Z, H0 * Z, TX * Z - W0 / 2, (TY + base) * Z - H0 / 2, W0, H0); cam.updateProjectionMatrix();
    const px = Z * r.getPixelRatio() * H0 / (2 * Math.tan(cam.fov * PI / 360)); B.bulbM.uniforms.uPx.value = B.xm.uniforms.uPx.value = X.sm.uniforms.uPx.value = X.fm.uniforms.uPx.value = FW.u.uPx.value = px;
  }
  /* the spot on the ground under a point of the screen, in the block's own space, and back again */
  const rayV = new T.Vector3(), eye = new T.Vector3();
  const spot = (x, y) => { cam.updateMatrixWorld(); stage.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); rayV.set(x / W0 * 2 - 1, 1 - y / H0 * 2, .5).unproject(cam).sub(eye); return stage.worldToLocal(eye.clone().addScaledVector(rayV, (stage.position.y - eye.y) / rayV.y)); };
  const seenAt = (p) => { cam.updateMatrixWorld(); stage.updateMatrixWorld(); const v = stage.localToWorld(p.clone()).project(cam); return [(v.x + 1) / 2 * W0, (1 - v.y) / 2 * H0]; };
  function pinch(f, x, y, dx, dy, da) {
    trip = null; px = py = 0; goal = null; const g = da ? spot(x, y) : null, fx = TX + (x - W0 / 2) / Z, fy = TY + (y - H0 / 2) / Z; Z = clamp(Z * f, 1, ZMAX); if (Z < 1.002) Z = 1;
    [TX, TY] = lim(Z, fx - (x + dx - W0 / 2) / Z, fy - (y + dy - H0 / 2) / Z); frameCam();
    if (da) { yaw -= da; stage.rotation.y = yaw; if (Z > 1) { const [a, b] = seenAt(g); [TX, TY] = lim(Z, TX + (a - x - dx) / Z, TY + (b - y - dy) / Z); frameCam(); } } wake();
  }
  function pan(dx, dy) { trip = null; [TX, TY] = lim(Z, TX - dx / Z, TY - dy / Z); frameCam(); wake(); }
  function zoomTo(z, x = W0 / 2, y = H0 / 2) {
    px = py = 0; z = clamp(z, 1, ZMAX); const fx = TX + (x - W0 / 2) / Z, fy = TY + (y - H0 / 2) / Z, [x1, y1] = z === 1 ? [W0 / 2, H0 / 2] : lim(z, fx, fy);
    if (!motion) { Z = z; TX = x1; TY = y1; trip = null; frameCam(); } else trip = { z0: Z, x0: TX, y0: TY, z, x: x1, y: y1, t: 0 }; wake();
  }
  /* the opening: close on the flag, then out to the whole block */
  let show = null, spin = null; const HOLD = 1.5, PULL = 4.6, Z0 = 4.7, F0 = new T.Vector3(1.42, .98, 1.22);
  function opening(dt) {
    const m = show; m.t += dt * m.rate; if (m.rate > 1) m.rate = Math.min(9, m.rate + dt * 14); const q = clamp((m.t - HOLD) / PULL), e = q * q * q * (q * (q * 6 - 15) + 10), a = clamp(m.t / (HOLD + PULL));
    intro = 0; vy = 0; goal = null; yaw = -.5 * (1 - a) * (1 - a) * (1 + a * 1.2); stage.rotation.y = yaw; stage.updateMatrixWorld(); Z = 1; frameCam(); cam.updateMatrixWorld(); const v = stage.localToWorld(F0.clone()).project(cam), hx = (v.x + 1) / 2 * W0, hy = (1 - v.y) / 2 * H0;
    const z = Math.exp(lerp(Math.log(Z0 - clamp(m.t / HOLD) * .25), 0, e)), k = Math.min(1, (z - 1) / (Z0 - 1.25)); if (z > 1.001) { TX = W0 / 2 + (hx - W0 / 2) * k; TY = H0 / 2 + (hy - H0 / 2) * k; Z = z; frameCam(); } m.on?.(q); if (q >= 1) { show = null; Z = 1; yaw = 0; frameCam(); m.done?.(); }
  }
  /* what a tap can land on, nearest first */
  const box = (a, b) => new T.Box3(new T.Vector3(...a), new T.Vector3(...b)), ray = new T.Ray(), hitV = new T.Vector3(), fx = { horn: 0, car: 0, dreidel: 0, menorah: 0, flag: 0, sign: 0, folk: 0, us: 0, who: -1 }; let wv = 0, homeSet = null, homeV = 0, homeBase = 0, spinA = 0;
  const spots = [['house', box([.8, 0, -2.85], [3.95, 3.1, .45])], ['car', box([CP[0] - .3, 0, CP[2] - .68], [CP[0] + .3, .6, CP[2] + .68])], ['flag', box([.25, .75, .5], [1.0, 1.95, 1.35])], ['menorah', box([-1.65, 0, .4], [-.45, 1.75, 1.5]), 1], ['dreidel', box([-2.2, 0, 1.38], [-1.64, .95, 1.94]), 1], ['sign', box([-4.6, 0, -.25], [-3.3, 2.3, 1.1])], ['ground', box([-5.4, -.55, -5.4], [5.4, 0, 4.95])], ['tower', box([-5.2, 0, -5.5], [4.0, 4.4, -3.9])]];
  const inv = new T.Matrix4(); let folkAt = -1;
  function under(x, y) {
    rayV.set(x / W0 * 2 - 1, 1 - y / H0 * 2, .5).unproject(cam); ray.origin.copy(eye).applyMatrix4(inv); ray.direction.copy(rayV.applyMatrix4(inv)).sub(ray.origin).normalize();
    let best = 1e9, name = ''; const see = (n, b, near = 0) => { if (ray.intersectBox(b, hitV)) { const d = hitV.distanceTo(ray.origin) - near; if (d < best) { best = d; name = n; return true; } } return false; };
    for (const [n, b, dec] of spots) if (!dec || xm) see(n, b);
    for (const c of TR.where()) see('train', box([c[0] - .62, -1.36, c[1] - .62], [c[0] + .62, -.62, c[1] + .62]));
    FK?.where().forEach((c, i) => { if (c && see('folk', box([c[0] - .2, 0, c[1] - .2], [c[0] + .2, .58, c[1] + .2]), .3)) folkAt = i; });
    if (US.g.visible) { const c = US.g.position; see('us', box([c.x - (US.g.rotation.y ? .46 : .14), 0, c.z - .3], [c.x + (US.g.rotation.y ? .14 : .46), .66, c.z + .3]), .6); } return name;
  }
  /* a finger covers more than a point, so look just around it for the small things */
  function poke(x, y) {
    cam.updateMatrixWorld(); stage.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); inv.copy(stage.matrixWorld).invert();
    let name = under(x, y), who = folkAt; if (['', 'ground', 'tower', 'house'].includes(name)) out: for (const d of name === 'house' ? [8] : [9, 17, 24]) for (let i = 0; i < 8; i++) { const m = under(x + Math.cos(i * PI / 4) * d, y + Math.sin(i * PI / 4) * d); if (['us', 'car', 'flag', 'menorah', 'dreidel', 'folk', 'train'].includes(m)) { name = m; who = folkAt; break out; } }
    if (!name || name === 'ground' || name === 'tower') return ''; wake(); if (name === 'house') { homeSet = (homeSet ?? homeBase) > .5 ? 0 : 1; return homeSet ? 'on' : 'off'; }
    if (name === 'train') fx.horn = 1; else fx[name] = 1; if (name === 'folk') { fx.who = who; return FK.kind(who); } return name;
  }
  function glide(dt) {
    if (trip) { trip.t = Math.min(1, trip.t + dt / .6); const e = 1 - Math.pow(1 - trip.t, 3), t = trip, i0 = 1 / t.z0, i1 = 1 / t.z; Z = t.z0 * Math.pow(t.z / t.z0, e); const q2 = Math.abs(i0 - i1) < 1e-4 ? e : (i0 - 1 / Z) / (i0 - i1); TX = lerp(t.x0, t.x, q2); TY = lerp(t.y0, t.y, q2); if (t.t >= 1) { Z = t.z; trip = null; } frameCam(); }
    else if (!held && (px || py)) { const [x, y] = lim(Z, TX - px * dt / Z, TY - py * dt / Z); TX = x; TY = y; const d = Math.exp(-dt * 4.5); px *= d; py *= d; if (Math.hypot(px, py) < 8) px = py = 0; frameCam(); }
  }
  function applySeason() {
    const L = LEAF[seas]; B.leafM.forEach((m, i) => { m.visible = !!L; if (L) m.material.color.set(L[i]); }); B.bareM.visible = !L; B.bloomM.visible = seas === 'spring' || seas === 'summer'; B.grassMat.color.set(TURF[seas]); B.lights.visible = xm; B.firM.visible = !xm; B.props.picnic.visible = seas === 'spring' || seas === 'summer'; B.props.pumpkins.visible = seas === 'fall';
    X.leaves.visible = seas === 'fall' || seas === 'spring'; if (L) for (let i = 0; i < 60; i++) X.leaves.setColorAt(i, col(seas === 'fall' ? L[i % 3] : i % 2 ? '#fbd3e0' : '#f6b3cb')); if (X.leaves.instanceColor) X.leaves.instanceColor.needsUpdate = true;
  }
  const c1 = new T.Color(), mix3 = (a, b, t) => c1.set(a).lerp(new T.Color(b), t).clone();
  function step(dt, jump) {
    for (const k in fx) if (k !== 'who' && fx[k] > 0) fx[k] = Math.max(0, fx[k] - dt / ({ flag: 3.2, dreidel: 2.6, menorah: 2.2, horn: 1.6, folk: .8, us: 3.4, sign: 1.6 }[k] || 1.1));
    if (!show && (trip || px || py)) glide(dt);
    if (topTo != null && (Math.abs(topTo - top) > .0004 || Math.abs(botTo - bot) > .0004)) { const e = jump || !motion ? 1 : 1 - Math.exp(-dt * 5); top = lerp(top, topTo, e); bot = lerp(bot, botTo, e); frameCam(); }
    const k = jump ? 1 : 1 - Math.exp(-dt * 5); for (const n in want) now[n] = lerp(now[n], want[n], n === 'sun' ? (Math.abs(want.sun - now.sun) > .3 ? 1 : k * 1.4 > 1 ? 1 : k * 1.4) : n === 'settled' || n === 'wet' ? (jump ? 1 : 1 - Math.exp(-dt * 1.6)) : k);
    const n = now.night, g = now.gloom, s = clamp(now.sun, 0, 1), low = 1 - Math.sin(s * PI);
    /* the sun swings from one side of the block to the other; the moon takes the night */
    const a = lerp(-.55, 2.15, s), e = lerp(.42, 1.12, Math.sin(s * PI)); if (n < .55) sun.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e) * .9 + .1).multiplyScalar(22); else sun.position.set(-7, 17, 11);
    const day = mix3('#fff0d2', '#ff9d5c', clamp(low * 1.25 - .25) * (1 - g)); sun.color.copy(day).lerp(new T.Color('#c9d6e4'), g * .8).lerp(new T.Color('#a3b6ff'), n);
    sun.intensity = lerp(lerp(3.4, 1.0, g), lerp(.85, .4, g), n) * clamp(Math.abs(n - .55) * 4.5);
    hemi.color.copy(mix3('#d9ecff', '#ffd2b8', clamp(low * 1.2 - .3) * (1 - g))).lerp(new T.Color('#aebdcc'), g * .7).lerp(new T.Color('#8593d6'), n); hemi.groundColor.set('#d2b08c').lerp(new T.Color('#8b93a0'), g * .7).lerp(new T.Color('#57507f'), n); hemi.intensity = lerp(lerp(1.8, 2.05, g), 1.45, n); B.crownM.material.emissiveIntensity = clamp(n * 1.1) * .62; B.neonM.forEach((m) => { m.emissiveIntensity = lerp(m.userData.d, m.userData.n, clamp(n * 1.15 + g * .35)); }); B.whiteM.material.emissiveIntensity = (clamp(n * 1.1) * .62) * 1.25;
    U.uNight.value = clamp(n * 1.05 + g * .25); homeBase = clamp(n * 1.2 + g * .55 + clamp(low * 2 - 1.2)); if (homeSet != null && Math.abs(homeSet - homeBase) < .02) homeSet = null; homeV = jump ? homeSet ?? homeBase : lerp(homeV, homeSet ?? homeBase, 1 - Math.exp(-dt * 9)); U.uHome.value = homeV; U.uSnow.value = clamp(now.settled * 1.15); U.uWet.value = now.wet; U.uWind.value = now.wind;
    const lv = [5.2, 4.2, 4.2, 5]; warm.forEach((l, i) => l.intensity = lv[i] * clamp(n * 1.2 + g * .2)); halos.forEach((h, i) => { h.material.opacity = clamp(n * 1.1 + g * .15) * [.75, .75, .75, .75, .6, .4, .55, .8, .8, .6, .6, .75, .75, .55, .4, .38, .62, .34, .5, .55, .8, .8, .8, .8][i]; }); halos[18].visible = !!opt.old; halos[19].visible = !!opt.old; if (B.wheel) B.wheel(time, motion); halos[16].visible = xm && candles >= 0; halos[16].material.opacity *= .35 + candles * .08; halos[17].visible = xm; const hk = homeSet == null ? 1 : homeBase > .3 ? homeV / Math.max(.3, homeBase) : 1; for (const i of [4, 7, 8]) halos[i].material.opacity = homeSet === 1 && homeBase < .3 ? homeV * .45 : halos[i].material.opacity * hk; warm[0].intensity = homeSet === 1 && homeBase < .3 ? homeV * 2.4 : warm[0].intensity * hk; if (fx.sign) halos[6].material.opacity *= 1 + Math.abs(Math.sin(fx.sign * 14)) * .9; flame.visible = xm; flame.intensity = (1 + fx.menorah * 1.1) * (xm ? clamp(n * 1.2 + g * .3) * (1.5 + candles * .32) * (motion ? 1 + Math.sin(time * 7.3) * .035 + Math.sin(time * 11.9) * .025 : 1) : 0); if (xm) { B.starM.emissiveIntensity = clamp(n * 1.1 + g * .25) * 1.35; B.goldM.material.emissiveIntensity = clamp(n) * .32; B.flames.forEach((f, i) => { f.visible = i <= candles && (i > 0 || candles > 0); const k = 1 + (motion ? Math.sin(time * 9 + i * 2.1) * .1 + Math.sin(time * 14.3 + i) * .06 : 0); f.scale.set(.95 + fx.menorah * .5, (1.95 + fx.menorah * 1.5) * k, .95 + fx.menorah * .5); f.position.y = f.userData.y + .04 * k; f.position.x = (i ? [4, 3, 2, 1, -1, -2, -3, -4][i - 1] : 0) * .098 + (motion ? Math.sin(time * 3.1 + i * 1.7) * .0025 : 0); }); spinA += fx.dreidel * fx.dreidel * dt * 34; B.dr.rotation.y = (motion ? time * 2.6 : .78) + spinA; B.dr.position.y = Math.abs(Math.sin(fx.dreidel * 9)) * fx.dreidel * .16; B.spinner.rotation.set(motion ? Math.sin(time * 1.25) * .07 : 0, 0, motion ? Math.cos(time * 1.25) * .07 : 0); } pool.opacity = clamp(n * 1.1 + g * .1) * .34; poolR.opacity = poolW.opacity = clamp(n * 1.1 + g * .1) * .5;
    C.mat.color.copy(mix3('#ffffff', '#8f9bab', g * .85)).lerp(new T.Color('#8d94bd'), n * .8); C.mat.emissive.copy(C.mat.color); C.mat.emissiveIntensity = lerp(.2, .17, n);
    C.list.forEach((m) => { const d = m.userData, t = clamp(now.cloud * 8.2 - d.i * 1.05); d.v = jump ? t : lerp(d.v, t, k * .7); m.visible = d.v > .02; m.scale.setScalar(Math.max(.001, d.v)); m.position.x = d.x + Math.sin(time * .07 + d.i * 2) * .55; m.position.y = d.y + Math.sin(time * .35 + d.i) * .06; });
    X.rm.uniforms.a.value = now.rain; X.rain.visible = now.rain > .02; X.rm.uniforms.c.value.copy(mix3('#f4faff', '#9fc0ff', n)); X.sm.uniforms.a.value = clamp(now.snow); X.snow.visible = now.snow > .02;
    X.fm.uniforms.a.value = seas === 'summer' && warmDay && now.rain < .1 ? clamp(n * 1.4 - .4) : 0; X.flies.visible = X.fm.uniforms.a.value > .02;
    if (X.leaves.visible) { X.ld.forEach((o, i) => { const f = (o[1] - time * o[4]) % 3.2, y = f < 0 ? f + 3.2 : f; q.position.set(o[0] + Math.sin(time * .9 + o[3]) * .4, y + .05, o[2] + Math.cos(time * .7 + o[3]) * .3); q.rotation.set(time * 1.3 + o[3], o[3], time + o[3]); q.scale.setScalar(clamp(y * 3, 0, 1) * (1 - now.rain)); q.updateMatrix(); X.leaves.setMatrixAt(i, q.matrix); }); X.leaves.instanceMatrix.needsUpdate = true; }
    /* one soft flash now and then, never a strobe */
    X.bolt.visible = false; if (now.storm > .5) { if (motion) { nextFlash -= dt; if (nextFlash < 0) { flash = 1; nextFlash = 6 + (time * 7.3 % 5); } flash = Math.max(0, flash - dt * 1.7); X.bolt.visible = flash > .25; X.bolt.material.opacity = clamp(flash * 1.4); hemi.intensity += flash * 1.6; } else X.bolt.visible = true; }
    sc.fog = now.fog > .02 ? (sc.fog || new T.Fog('#dfe6ea')) : null; if (sc.fog) { const D = cam.position.length(); sc.fog.color.copy(mix3('#dfe6ea', '#3d4a72', n)); sc.fog.near = D - 9 / now.fog; sc.fog.far = D + 9 / now.fog + 3; }
    C.mat.color.multiplyScalar(1 - sev * .42); C.mat.emissive.copy(C.mat.color); CB.step(time, now.wind, n, dt); sev = jump ? severe : lerp(sev, severe, 1 - Math.exp(-dt * 1.2)); WC.step(time, sev, n, tornado); { const on2 = FW.step(time, dt, motion ? fest.fire : 0, FESTS[fest.theme] || FESTS.gold, fest.theme === 'love', n, boomCb); if (on2 || fest.fire > 0) { if (quiet > 20) quiet = 20; } if (FW.lit > 0 && on2) { hemi.intensity += FW.lit * .5; hemi.color.lerp(FW.glow, FW.lit * .35); } }
    shade.material.opacity = lerp(.34, .5, n); { const v = clamp((now.settled - .35) * 2.6), p = B.props; p.snowman.visible = v > .02; p.snowman.scale.setScalar(1); p.snowman.position.y = (v - 1) * .75; if (v > .02) p.picnic.visible = p.pumpkins.visible = false; B.bulbM.uniforms.uLift.value = fx.sign * fx.sign; }
    /* traffic, trains, a walker, smoke */
    M.cars.forEach((c, i) => { const v = i ? -1 : 1, sp = i ? .85 : 1.05, L = 14, x = ((time * sp + i * 6.2 + 6.7) % L) - 7, X0 = x * v, e2 = clamp((5.9 - Math.abs(x)) * 1.6); c.position.set(X0, .03, B.zS + v * .43); c.rotation.y = v > 0 ? 0 : PI; c.scale.setScalar(Math.max(.001, e2)); c.visible = e2 > .02; c.w.forEach((w) => w.rotation.z = -time * sp * 11); });
    { const L = 13, x = (time * .32 + 5.2) % L - 6.5, e2 = clamp((5.8 - Math.abs(x)) * 2); M.who.position.set(-x, .09, B.zS + 1.1); M.who.rotation.y = PI; M.who.scale.setScalar(Math.max(.001, e2)); const w = Math.sin(time * 6) * .5 * (motion ? 1 : 0); M.legs[0].rotation.z = w; M.legs[1].rotation.z = -w; const u = clamp(now.rain * 4 + now.snow * 2); M.um.scale.setScalar(Math.max(.001, u)); M.um.visible = u > .02; }
    TR.step(time, n, motion, Math.abs(Math.sin(fx.horn * 7)) * fx.horn); FK?.step(time, now.rain, fx.who, fx.folk); US.step(time, now, seas, warmDay, motion, fx.us, yaw - PI / 4 * 0); { const gust = Math.sin(clamp(fx.flag) * PI) * .9; wv += gust * dt * 1.6; B.cloths.forEach((f) => f(time + wv, Math.min(1.4, now.wind + gust))); } { const bl = fx.car > 0 && (fx.car > .78 || (fx.car < .56 && fx.car > .34)) ? 1 : 0; CAR.am.emissiveIntensity = bl * 2.2; CAR.hl.emissiveIntensity = lerp(CAR.hl.userData.d, CAR.hl.userData.n, n) + bl * 1.6; CAR.tl.emissiveIntensity = lerp(CAR.tl.userData.d, CAR.tl.userData.n, n) + bl * 1.2; }
    M.smoke.forEach((m, i) => { const f = (time * .16 + i / 6) % 1; m.position.set(B.chimney[0] + f * f * now.wind * 1.6, B.chimney[1] + f * 1.5, B.chimney[2]); m.scale.setScalar(.35 + f * 1.5); m.material.opacity = .5 * (1 - f) * clamp(f * 8); m.material.color.copy(C.mat.color); m.visible = seas !== 'summer'; });
    if (!held) { if (goal != null) yaw = lerp(yaw, goal, 1 - Math.exp(-dt * 1.5)); yaw += vy * dt; vy *= Math.exp(-dt * 2.4); if (Math.abs(vy) < .02) vy = 0; } if (intro > 0) intro = motion && !jump ? Math.max(0, intro - dt / 1.5) : 0;
    const ie = intro * intro * intro; stage.rotation.y = yaw - ie * .9; stage.scale.setScalar(1 - ie * .22); stage.position.y = (motion ? Math.sin(time * .8) * .09 : 0) - ie * 1.4; if (spin) { if (held) spin = null; else { spin.t = Math.min(1, spin.t + Math.min(dt, .05) / 1.9); const u = 1 - spin.t; yaw = spin.a * u * u * u; stage.rotation.y = yaw; if (spin.t >= 1) { spin = null; yaw = 0; } } } if (show) opening(dt);
  }
  function draw() { r.render(sc, cam); frames++; }
  /* it rests: full speed while something changes, gentler in steady weather, and stops after a while */
  function loop(t) {
    raf = requestAnimationFrame(loop); const dt = Math.min(.1, (t - last) / 1000 || .016); const busy = show || spin || held || vy || trip || px || py || intro > 0 || quiet < 2; if (!busy && dt < 1 / 32) return; last = t; quiet += dt;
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
    movie(on, done) { if (!motion) { done?.(); return; } trip = null; px = py = vy = 0; intro = 0; show = { t: 0, rate: 1, on, done }; quiet = 0; step(.001); r.compile(sc, cam); wake(); }, fest(o) { const a = fest; if (o.theme === a.theme && o.text === a.text && o.drop === a.drop && o.fire === a.fire) return; fest = o; CB.set(o.theme === 'july' ? '' : o.theme, o.text, o.drop); wake(); }, storm(v, green) { if (v === severe && green === tornado) return; severe = v; tornado = green; wake(); }, onboom(f) { boomCb = f; }, pushes(n) { US.turn = n; }, skip() { if (show && show.rate === 1) { show.rate = 3; if (show.t < HOLD) show.t = HOLD; } }, tick(dt, quick) { time += dt; U.uTime.value = time; step(dt); if (!quick) draw(); }, whirl() { if (!motion) return; vy = 0; goal = null; const y = ((yaw + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI; spin = { t: 0, a: y - PI * 2 }; yaw = spin.a; wake(); }, poke, zoom: () => trip ? trip.z : Z, pinch, pan, zoomTo, slide(x, y) { px = clamp(x, -3500, 3500); py = clamp(y, -3500, 3500); wake(); }, hold(v) { held = v; if (v) { vy = 0; goal = null; px = py = 0; trip = null; } wake(); }, drag(dx) { yaw += dx * .0095; wake(); }, fling(v) { vy = clamp(v * .0095, -7, 7); wake(); }, face() { const t = PI * 2; yaw = ((yaw + PI) % t + t) % t - PI; vy = -yaw * 2.4; wake(); }, turn(a) { vy = a * 2.4; wake(); },
    film(z, p) { Z = 1; frameCam(); if (p && z > 1.0001) { const v = new T.Vector3(p[0], p[1], p[2]).applyMatrix4(stage.matrixWorld).project(cam), k = (z - 1) / (p[3] - 1); const hx = (v.x + 1) / 2 * W0, hy = (1 - v.y) / 2 * H0, e = Math.min(1, k); TX = W0 / 2 + (hx - W0 / 2) * e; TY = H0 / 2 + (hy - H0 / 2) * e; Z = z; frameCam(); } },
    per: TR.PER, info: () => ({ frames, resting: !raf, calls: r.info.render.calls, tris: r.info.render.triangles, yaw }), pose(t, y = 0) { time = t; U.uTime.value = t; yaw = y; vy = 0; intro = 0; step(.016, true); intro = 0; stage.rotation.y = y; stage.scale.setScalar(1); draw(); }
  };
}

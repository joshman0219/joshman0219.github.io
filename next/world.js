/* A small floating block of Atlanta: a house on a tree lined street, a park pond, and Midtown behind it.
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
  const root = new T.Group(), solid = new Bag(), road = new Bag(), grass = new Bag(), win = [], sway = new Bag(), bare = new Bag(), crown = new Bag(), bloom = new Bag(), leaf = [new Bag(), new Bag(), new Bag()], R = rng(20261224);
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
  /* driveway and front walk */
  road.box(.95, .05, 2.55, '#b3b1ab', 4.75, .0, .83, 0, .02); for (const z of [.0, .85, 1.6]) road.box(.95, .012, .014, '#96948e', 4.75, .042, z, 0, 0);
  for (let i = 0; i < 4; i++) solid.box(.62, .05, .3, '#c7bfb2', 1.7 + (i % 2) * .05, .0, 1.72 + i * .22 - .03, 0, .05);

  /* windows are little lit panels; lit > 1.5 means part of the home */
  const pane = (w, h, x, y, z, ry, lit, c = '#8fb4cf') => { const g = new T.PlaneGeometry(w, h).toNonIndexed(); g.rotateY(ry); g.translate(x, y, z); g.deleteAttribute('uv'); const k = col(c), a = [], l = []; for (let i = 0; i < 6; i++) { a.push(k.r, k.g, k.b); l.push(lit); } g.setAttribute('color', new T.Float32BufferAttribute(a, 3)); g.setAttribute('lit', new T.Float32BufferAttribute(l, 1)); win.push(g); };
  const facade = (cx, cz, w, d, y0, y1, nx, nz, rows, o = {}) => {
    const ph = (y1 - y0) / rows, c = o.c || '#86aecb', gap = o.gap ?? .3;
    for (let r = 0; r < rows; r++) {
      const y = y0 + ph * (r + .5);
      for (let i = 0; i < nx; i++) { const pw = w / nx, x = cx - w / 2 + pw * (i + .5); pane(pw * (1 - gap), ph * (o.tall || .62), x, y, cz + d / 2 + .012, 0, R() * 1.35, c); pane(pw * (1 - gap), ph * (o.tall || .62), x, y, cz - d / 2 - .012, PI, R() * 1.35, c); }
      for (let i = 0; i < nz; i++) { const pw = d / nz, z = cz - d / 2 + pw * (i + .5); pane(pw * (1 - gap), ph * (o.tall || .62), cx + w / 2 + .012, y, z, PI / 2, R() * 1.35, c); pane(pw * (1 - gap), ph * (o.tall || .62), cx - w / 2 - .012, y, z, -PI / 2, R() * 1.35, c); }
    }
  };

  /* Midtown: seven invented towers */
  { // rose stone, stepped top, gold crown and spire
    const x = -4.35, z = -4.3; solid.box(1.75, .5, 1.75, '#b98a7c', x, 0, z); solid.box(1.4, 4.1, 1.4, '#cf9f8e', x, .4, z); solid.box(1.12, .55, 1.12, '#cf9f8e', x, 4.45, z); solid.box(.86, .4, .86, '#b98a7c', x, 4.95, z);
    crown.add(new T.ConeGeometry(.6, 1.05, 4), '#f0bd4f', x, 5.85, z, PI / 4); solid.cyl(.022, .04, .85, '#f6d37c', x, 6.3, z, 6);
    for (const s of [-1, 1]) for (const t of [-1, 1]) solid.box(.14, 4.25, .14, '#e2b7a6', x + s * .68, .4, z + t * .68);
    facade(x, z, 1.18, 1.4, .7, 4.35, 4, 4, 12, { gap: .36, c: '#7f9cb8' }); facade(x, z, .95, 1.12, 4.52, 4.95, 3, 3, 1);
  }
  { // blue glass with a slanted roof
    const x = -2.25, z = -4.75; const p = new T.Shape(); p.moveTo(-.68, 0); p.lineTo(.68, 0); p.lineTo(.68, 4.1); p.lineTo(-.68, 4.95); p.closePath(); const g = new T.ExtrudeGeometry(p, { depth: 1.15, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2 }); g.translate(0, 0, -.575); solid.add(g, '#5b95c4', x, 0, z);
    facade(x, z, 1.36, 1.21, .25, 4.0, 5, 4, 13, { gap: .12, tall: .74, c: '#a9d4ee' });
  }
  { // white grid
    const x = -.35, z = -4.55; solid.box(1.45, 3.3, 1.3, '#f0ece4', x, 0, z, 0, .1); solid.box(.8, .24, .7, '#cfcac0', x - .1, 3.3, z); solid.box(.2, .2, .2, '#9aa0a8', x + .45, 3.3, z + .3);
    facade(x, z, 1.32, 1.3, .3, 3.15, 5, 4, 9, { gap: .28, c: '#7fa3bf' });
  }
  { // round hotel with a hat
    const x = 1.35, z = -4.9; solid.cyl(.56, .56, 4.35, '#6d8fa8', x, 0, z, 28); solid.cyl(.7, .62, .3, '#e6eef3', x, 4.35, z, 28); solid.cyl(.5, .66, .16, '#b9c9d4', x, 4.65, z, 28); solid.cyl(.02, .03, .6, '#dfe7ec', x, 4.8, z, 6);
    for (let r = 0; r < 14; r++) for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; pane(.16, .2, x + Math.sin(a) * .575, .35 + r * .285, z + Math.cos(a) * .575, a, R() * 1.35, '#bcdcef'); }
  }
  { // dark glass with twin fins
    const x = 3.1, z = -4.65; solid.box(1.35, 3.75, 1.25, '#3f5876', x, 0, z, 0, .06); solid.box(.1, 4.5, 1.25, '#e9edf2', x - .7, 0, z); solid.box(.1, 4.2, 1.25, '#e9edf2', x + .7, 0, z);
    facade(x, z, 1.24, 1.25, .25, 3.65, 5, 4, 12, { gap: .14, tall: .72, c: '#7fa8c9' });
  }
  { // brick loft with a water tank
    const x = 4.85, z = -4.35; solid.box(1.4, 1.95, 1.5, '#b5583f', x, 0, z); solid.box(1.5, .12, 1.6, '#dfc8ad', x, 1.93, z); solid.cyl(.23, .23, .4, '#8d6a4e', x + .25, 2.25, z - .2, 12); solid.add(new T.ConeGeometry(.28, .2, 12), '#6b4c38', x + .25, 2.75, z - .2); for (const a of [.6, 2.2, 3.8, 5.4]) solid.cyl(.02, .02, .25, '#5b4636', x + .25 + Math.cos(a) * .17, 2.03, z - .2 + Math.sin(a) * .17, 5);
    facade(x, z, 1.4, 1.5, .3, 1.85, 4, 4, 4, { gap: .42, c: '#93aebf' });
  }
  { // sand colored steps
    const x = -4.7, z = -2.2; solid.box(1.35, 1.7, 1.5, '#e3c79a', x, 0, z); solid.box(1.05, 1.0, 1.1, '#ead2aa', x - .05, 1.68, z - .1); solid.box(.6, .22, .6, '#c9ab7c', x, 2.68, z - .1); solid.box(1.42, .08, 1.57, '#f3e3c5', x, 1.67, z);
    facade(x, z, 1.35, 1.5, .25, 1.62, 4, 4, 5, { gap: .4, c: '#88a5b8' }); facade(x - .05, z - .1, 1.05, 1.1, 1.8, 2.62, 3, 3, 3, { gap: .4, c: '#88a5b8' });
  }

  /* the house: a Craftsman bungalow */
  const hx = 1.75, hz = .15, w = 2.7, d = 2.15, wall = '#7f9f98', trim = '#fbf6ea', shingle = '#59505a', brick = '#a8543c';
  solid.box(w + .12, .2, d + .12, brick, hx, 0, hz); solid.box(w, 1.05, d, wall, hx, .18, hz, 0, .02);
  for (let i = 0; i < 6; i++) solid.box(w + .02, .012, d + .02, '#6f8f88', hx, .32 + i * .15, hz, 0, 0);
  const gable = (bag, wd, ht, dp, c, x, y, z, ry) => { const p = new T.Shape(); p.moveTo(-wd / 2, 0); p.lineTo(wd / 2, 0); p.lineTo(0, ht); p.closePath(); const g = new T.ExtrudeGeometry(p, { depth: dp, bevelEnabled: false }); g.translate(0, 0, -dp / 2); bag.add(g, c, x, y, z, ry); };
  const roof = (wd, ht, dp, over, x, y, z, ry) => { const run = wd / 2 + over, sl = Math.hypot(run, ht * run / (wd / 2)), an = Math.atan2(ht, wd / 2); for (const s of [-1, 1]) { const g = new RoundedBoxGeometry(sl + .04, .09, dp, 2, .03); g.translate(s * (sl / 2), 0, 0); g.rotateZ(-s * an); solid.add(g, shingle, x, y + ht + .05, z, ry); const e = new T.BoxGeometry(.05, .1, dp + .03); solid.add(e, trim, x + (ry ? 0 : s * run), y + ht - ht * run / (wd / 2) + .04, z + (ry ? -s * run : 0), ry); } };
  gable(solid, d, .92, w - .04, wall, hx, 1.23, hz, PI / 2); roof(d, .92, w + .5, .28, hx, 1.23, hz, PI / 2);
  for (const s of [-1, 1]) for (const t of [-1, 1]) { const g = new T.BoxGeometry(1.75, .09, .05); g.rotateZ(-t * Math.atan2(.92, d / 2)); g.translate(t * .68, .53, 0); solid.add(g, trim, hx + s * (w / 2 + .26), 1.23, hz, PI / 2); }
  /* porch */
  const pz = hz + d / 2 + .42; solid.box(1.95, .2, .9, '#b9aa95', hx - .1, 0, pz - .02); solid.box(.7, .1, .24, '#c9bba6', hx - .05, 0, pz + .54); gable(solid, 1.95, .55, .8, trim, hx - .1, 1.18, pz + .02, 0); roof(1.95, .55, 1.05, .16, hx - .1, 1.18, pz - .03, 0); solid.box(1.95, .13, .12, trim, hx - .1, 1.08, pz + .36);
  for (const s of [-1, 1]) { solid.box(.27, .42, .27, brick, hx - .1 + s * .82, .18, pz + .3); solid.add(new T.CylinderGeometry(.09, .13, .52, 4), trim, hx - .1 + s * .82, .85, pz + .3, PI / 4); }
  solid.box(.42, .8, .05, '#c23b2e', hx - .05, .2, hz + d / 2 + .015); solid.ball(.022, '#f3cf6a', hx + .09, .6, hz + d / 2 + .06, 1, 1); solid.box(.5, .06, .07, trim, hx - .05, 1.0, hz + d / 2 + .01);
  const hw = (ww, hh, x, y, z, ry) => { const nx = Math.sin(ry), nz = Math.cos(ry); solid.box(Math.abs(nz) * (ww + .12) + Math.abs(nx) * .05, hh + .12, Math.abs(nx) * (ww + .12) + Math.abs(nz) * .05, trim, x, y - hh / 2 - .06, z, 0, .01); pane(ww, hh, x + nx * .032, y, z + nz * .032, ry, 2, '#9fc0d2'); solid.box(Math.abs(nz) * .03 + Math.abs(nx) * .02, hh, Math.abs(nx) * .03 + Math.abs(nz) * .02, trim, x + nx * .035, y - hh / 2, z + nz * .035, 0, 0); };
  hw(.36, .46, hx - .62, .78, hz + d / 2 + .01, 0); hw(.36, .46, hx + .45, .78, hz + d / 2 + .01, 0); hw(.34, .46, hx + 1.12, .78, hz + d / 2 + .01, 0);
  hw(.46, .5, hx + w / 2 + .01, .78, hz + .5, PI / 2); hw(.46, .5, hx + w / 2 + .01, .78, hz - .5, PI / 2); hw(.34, .34, hx + w / 2 + .01, 1.62, hz, PI / 2); hw(.24, .2, hx - .1, 1.4, pz + .43, 0);
  /* chimney */
  solid.box(.36, 1.35, .4, brick, hx - .75, 1.35, hz - .38); solid.box(.44, .09, .48, '#7f3d2c', hx - .75, 2.68, hz - .38);
  /* hedges, mailbox, hydrant, fence, bench */
  const hedge = (x, z, r = .2) => { const g = smooth(new T.IcosahedronGeometry(r, 2)); g.scale(1, .85, 1); solid.add(g, ['#3f7a48', '#4a8750', '#36703f'][Math.floor(R() * 3)], x, r * .6, z); };
  for (const x of [.55, .3, 3.0, 3.3]) hedge(x, 1.42, .2); for (const z of [-.7, -.25, .2, .65]) hedge(3.42, z, .19);
  solid.box(.05, .42, .05, '#6b5442', 3.75, 0, 2.0); solid.box(.16, .14, .28, '#2f5d8a', 3.75, .4, 2.0, 0, .06); solid.box(.02, .1, .05, '#e2492b', 3.85, .5, 2.05);
  solid.cyl(.07, .08, .24, '#d8402f', -.25, .08, 2.55, 10); solid.ball(.075, '#d8402f', -.25, .34, 2.55); solid.cyl(.03, .03, .22, '#d8402f', -.25, .2, 2.55, 8);
  for (let i = 0; i < 9; i++) { solid.box(.05, .34, .035, '#f7f2e6', 3.95, 0, -1.6 + i * .24, 0, .01); } solid.box(.03, .04, 2.0, '#f7f2e6', 3.95, .1, -.64); solid.box(.03, .04, 2.0, '#f7f2e6', 3.95, .23, -.64);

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
  [[-2.95, -2.55, 1.9], [-2.2, -2.95, 1.6], [2.3, -2.5, 1.9], [3.35, -2.85, 1.6], [5.35, -2.2, 1.9], [5.3, -1.05, 1.5], [-5.35, -.75, 1.4], [-.55, -2.75, 1.5]].forEach((a) => pine(...a));
  const xt = [-1.05, .95]; { const [x, z] = xt; pine(x, z, 2.05); }
  [[-1.55, -1.55, 1.75, 0], [.15, -2.0, 1.6, 1], [4.55, -1.9, 1.5, 2], [-2.15, 5.3, 1.35, 0], [2.4, 5.3, 1.4, 1], [4.4, 5.25, 1.3, 2], [-5.3, -1.6 + .75, .1, 1]].filter((a) => a[2] > .5).forEach((a) => oak(...a)); oak(-5.25, 2.95 - 2.25 - 1.05, 1.35, 1);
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
  /* flowers for spring and summer: by the porch, the pond and the far sidewalk */
  { const fc = ['#ff8fb3', '#ffd95a', '#ffffff', '#c79bff', '#ff7a6b']; let i = 0; const f = (x, z) => { bloom.ball(.034 + R() * .016, fc[i++ % 5], x, .07 + R() * .05, z, 1, 1); };
    for (let k = 0; k < 16; k++) f(.2 + R() * .55, 1.62 + R() * .28); for (let k = 0; k < 14; k++) f(2.85 + R() * .6, 1.62 + R() * .3); for (let k = 0; k < 26; k++) { const a = R() * PI * 2; f(-3.55 + Math.cos(a) * 1.86, .25 + Math.sin(a) * 1.46); } for (let k = 0; k < 40; k++) f((R() - .5) * 11, 5.02 + R() * .62); }
  const bloomM = bloom.mesh(look(std(), {}), false); root.add(bloomM);

  /* pond water */
  const ws = new T.Shape(); for (let i = 0; i <= 40; i++) { const a = i / 40 * PI * 2, rr = 1 + Math.sin(a * 3) * .07, x = Math.cos(a) * 1.55 * rr, y = -Math.sin(a) * 1.18 * rr; i ? ws.lineTo(x, y) : ws.moveTo(x, y); }
  const water = new T.Mesh(new T.ShapeGeometry(ws, 24), new T.MeshStandardMaterial({ color: '#4bb3d6', roughness: .16, metalness: .05 })); water.rotation.x = -PI / 2; water.position.set(-3.55, .045, .25); water.receiveShadow = true; root.add(water);

  /* holiday lights: eaves of the house, the porch, the tall pine */
  const xmas = new T.Group(), pts = [], er = d / 2 + .3, ez = hz;
  for (let i = 0; i <= 20; i++) pts.push([hx - w / 2 - .22 + i * (w + .44) / 20, 1.03, ez + er]);
  for (let i = 0; i <= 9; i++) for (const s of [-1, 1]) { const f = i / 9; pts.push([hx + w / 2 + .3, 1.02 + f * 1.16, ez + s * er * (1 - f)]); }
  for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) { const f = i / 8; pts.push([hx - .1 + s * 1.13 * (1 - f), 1.12 + f * .64, pz + .5]); }
  for (let i = 0; i < 46; i++) { const f = i / 46, a = f * PI * 2 * 5.2, r = .62 * (1 - f) + .05; pts.push([xt[0] + Math.cos(a) * r, .52 + f * 1.62, xt[1] + Math.sin(a) * r]); }
  const cs = ['#ff4b3e', '#ffd34d', '#4fd06a', '#4aa8ff'].map(col), pos = new Float32Array(pts.length * 3), cc = new Float32Array(pts.length * 3), ps = new Float32Array(pts.length);
  pts.forEach((p, i) => { pos.set(p, i * 3); cs[i % 4].toArray(cc, i * 3); ps[i] = i * 1.7; });
  const xg = new T.BufferGeometry(); xg.setAttribute('position', new T.BufferAttribute(pos, 3)); xg.setAttribute('color', new T.BufferAttribute(cc, 3)); xg.setAttribute('ph', new T.BufferAttribute(ps, 1));
  const xm = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uNight: U.uNight, uPx: { value: 1 } }, vertexShader: `attribute float ph; attribute vec3 color; varying vec3 c; varying float t; uniform float uTime; uniform float uNight; uniform float uPx; void main(){ c = color; t = .72 + .28 * sin(uTime * 2.2 + ph); vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = uPx * mix(.17, .4, uNight) / -m.z; }`,
    fragmentShader: `varying vec3 c; varying float t; uniform float uNight; void main(){ float d = length(gl_PointCoord - .5) * 2.; float core = smoothstep(mix(.8, .36, uNight), mix(.6, .2, uNight), d), halo = pow(max(0., 1. - d), 2.) * .75 * uNight; vec3 k = mix(c, vec3(1.), core * .35); gl_FragColor = vec4(k * (core + halo) * t, core * t + halo * t * .35); }`, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor });
  xmas.add(new T.Points(xg, xm)); const star = new T.Mesh(new T.OctahedronGeometry(.13), new T.MeshBasicMaterial({ color: '#ffe27a' })); star.position.set(xt[0], 2.2, xt[1]); xmas.add(star); root.add(xmas);
  /* wreath on the door */
  const wr = new T.Mesh(new T.TorusGeometry(.1, .035, 6, 14), new T.MeshStandardMaterial({ color: '#2f7a45' })); wr.position.set(hx - .05, .78, hz + d / 2 + .06); xmas.add(wr);

  return { crownM, bloomM, root, grassMat, bareM, leafM, water, lamps, xmas, xm, chimney: [hx - .75, 2.8, hz - .38], zS, porch: [hx - .1, .95, pz + .1] };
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
  const list = [[-3.4, 7.1, 1.5, 1.15, 31], [3.4, 6.5, -1.2, 1.3, 77], [.2, 7.9, -3.4, 1.0, 12], [4.4, 6.0, 3.6, .85, 55], [-1.4, 6.9, 4.3, .95, 91], [-5.2, 6.3, -1.4, .9, 8], [1.6, 7.3, 2.2, 1.2, 40]].map(([x, y, z, s, k], i) => { const m = puff(k * 97 + 5, s); m.position.set(x, y, z); m.userData = { x, y, z, i, v: 0 }; g.add(m); return m; });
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
  const warm = [new T.PointLight('#ffb35c', 0, 5.5, 1.7), new T.PointLight('#ffc27a', 0, 4.6, 1.7), new T.PointLight('#ffc27a', 0, 4.6, 1.7), new T.PointLight('#ff9a6a', 0, 7, 1.6)]; warm[0].position.set(B.porch[0], .85, B.porch[2] + .25); warm[1].position.set(...B.lamps[0]); warm[2].position.set(...B.lamps[1]); warm[3].position.set(-2.6, 1.2, -3.1); warm.forEach((l) => stage.add(l));
  const gt = glowTex(), halos = [...B.lamps.map((p) => [p, 1.0, '#ffd08a']), [B.porch, 1.5, '#ffb560'], [[-4.35, 6.0, -4.3], 1.8, '#ffcf6a'], [[-1.05, 2.2, .95], 1.2, '#ffe27a']].map(([p, s, c]) => { const q = new T.Sprite(new T.SpriteMaterial({ map: gt, color: c, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 })); q.position.set(...p); q.scale.setScalar(s); stage.add(q); return q; });
  const pool = new T.MeshBasicMaterial({ map: gt, color: '#ffb45e', transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); for (const [x, , z] of B.lamps) { const q = new T.Mesh(new T.PlaneGeometry(2.5, 2.5), pool); q.rotation.x = -PI / 2; q.position.set(x, .1, z); stage.add(q); }
  const shade = new T.Mesh(new T.PlaneGeometry(17, 17), new T.MeshBasicMaterial({ map: gt, color: '#1a2340', transparent: true, opacity: .3, depthWrite: false })); shade.rotation.x = -PI / 2; shade.position.y = -3.6; shade.renderOrder = -1; sc.add(shade);

  const now = { sun: .5, up: 1, night: 0, cloud: .2, gloom: 0, rain: 0, snow: 0, settled: 0, fog: 0, storm: 0, wind: .3, wet: 0 }, want = { ...now };
  let seas = '', xm = false, warmDay = false, yaw = .0, vy = 0, intro = 1, time = 0, last = 0, raf = 0, on = false, quiet = 0, W0 = 390, H0 = 700, top = .3, bot = .3, frames = 0, held = false, goal = null, slow = 0, still0 = 0, flash = 0, nextFlash = 3;
  const still = matchMedia('(prefers-reduced-motion: reduce)'); let motion = !still.matches; still.addEventListener?.('change', () => { motion = !still.matches; wake(); });
  const q = new T.Object3D();

  function frameCam() {
    cam.aspect = W0 / H0; const el = .5, room = clamp(1 - top - bot, .3, 1) * H0; /* fit the block, about 17.4 wide and 14.6 tall on screen, into the free band */
    const s = Math.min(W0 / 17.3, room / 14.4), dist = H0 / s / (2 * Math.tan(cam.fov * PI / 360));
    cam.position.set(Math.sin(PI / 4) * Math.cos(el), Math.sin(el), Math.cos(PI / 4) * Math.cos(el)).multiplyScalar(dist); cam.lookAt(0, 0, 0); cam.near = Math.max(1, dist - 25); cam.far = dist + 40;
    const mid = (top + (1 - top - bot) * .5 - .5) * H0; cam.setViewOffset(W0, H0, 0, -mid - 1.75 * s, W0, H0); cam.updateProjectionMatrix();
    const px = r.getPixelRatio() * H0 / (2 * Math.tan(cam.fov * PI / 360)); B.xm.uniforms.uPx.value = X.sm.uniforms.uPx.value = X.fm.uniforms.uPx.value = px;
  }
  function applySeason() {
    const L = LEAF[seas]; B.leafM.forEach((m, i) => { m.visible = !!L; if (L) m.material.color.set(L[i]); }); B.bareM.visible = !L; B.bloomM.visible = seas === 'spring' || seas === 'summer'; B.grassMat.color.set(TURF[seas]); B.xmas.visible = xm;
    X.leaves.visible = seas === 'fall' || seas === 'spring'; if (L) for (let i = 0; i < 60; i++) X.leaves.setColorAt(i, col(seas === 'fall' ? L[i % 3] : i % 2 ? '#fbd3e0' : '#f6b3cb')); if (X.leaves.instanceColor) X.leaves.instanceColor.needsUpdate = true;
  }
  const c1 = new T.Color(), mix3 = (a, b, t) => c1.set(a).lerp(new T.Color(b), t).clone();
  function step(dt, jump) {
    const k = jump ? 1 : 1 - Math.exp(-dt * 5); for (const n in want) now[n] = lerp(now[n], want[n], n === 'sun' ? (Math.abs(want.sun - now.sun) > .3 ? 1 : k * 1.4 > 1 ? 1 : k * 1.4) : n === 'settled' || n === 'wet' ? (jump ? 1 : 1 - Math.exp(-dt * 1.6)) : k);
    const n = now.night, g = now.gloom, s = clamp(now.sun, 0, 1), low = 1 - Math.sin(s * PI);
    /* the sun swings from one side of the block to the other; the moon takes the night */
    const a = lerp(-.55, 2.15, s), e = lerp(.42, 1.12, Math.sin(s * PI)); if (n < .55) sun.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e) * .9 + .1).multiplyScalar(22); else sun.position.set(-7, 17, 11);
    const day = mix3('#fff0d2', '#ff9d5c', clamp(low * 1.25 - .25) * (1 - g)); sun.color.copy(day).lerp(new T.Color('#c9d6e4'), g * .8).lerp(new T.Color('#a3b6ff'), n);
    sun.intensity = lerp(lerp(3.4, 1.0, g), lerp(.85, .4, g), n) * clamp(Math.abs(n - .55) * 4.5);
    hemi.color.copy(mix3('#d9ecff', '#ffd2b8', clamp(low * 1.2 - .3) * (1 - g))).lerp(new T.Color('#aebdcc'), g * .7).lerp(new T.Color('#8593d6'), n); hemi.groundColor.set('#d2b08c').lerp(new T.Color('#8b93a0'), g * .7).lerp(new T.Color('#57507f'), n); hemi.intensity = lerp(lerp(1.8, 2.05, g), 1.45, n); B.crownM.material.emissiveIntensity = clamp(n * 1.1) * .62;
    U.uNight.value = clamp(n * 1.05 + g * .25); U.uHome.value = clamp(n * 1.2 + g * .55 + clamp(low * 2 - 1.2)); U.uSnow.value = clamp(now.settled * 1.15); U.uWet.value = now.wet; U.uWind.value = now.wind;
    const lv = [5.2, 4.2, 4.2, 5]; warm.forEach((l, i) => l.intensity = lv[i] * clamp(n * 1.2 + g * .2)); halos.forEach((h, i) => { h.material.opacity = clamp(n * 1.1 + g * .15) * [.75, .75, .75, .75, .42, .4, .55][i]; }); halos[6].visible = xm; pool.opacity = clamp(n * 1.1 + g * .1) * .34;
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
    set(p, jump) { const { season, xmas, warm: wd, ...rest } = p; for (const n in rest) if (n in want) want[n] = rest[n]; warmDay = !!wd; if (season && (season !== seas || xmas !== xm)) { seas = season; xm = !!xmas; applySeason(); } if (jump) step(.016, true); else if (Object.keys(rest).some((n) => n in want && Math.abs(want[n] - now[n]) > .02)) wake(); },
    intro() { step(.016, true); intro = 1; r.compile(sc, cam); wake(); }, wake, aim(y) { if (goal != null && y == null) goal = 0; else goal = y; if (y == null) setTimeout(() => { goal = null; }, 2500); wake(); },
    resize(w, h, t, b) { if (!w || !h) return; W0 = w; H0 = h; top = t / h; bot = b / h; r.setSize(w, h, false); frameCam(); wake(); },
    start() { on = true; wake(); }, stop() { on = false; cancelAnimationFrame(raf); raf = 0; },
    hold(v) { held = v; if (v) { vy = 0; goal = null; } wake(); }, drag(dx) { yaw += dx * .0095; wake(); }, fling(v) { vy = clamp(v * .0095, -7, 7); wake(); }, face() { const t = PI * 2; yaw = ((yaw + PI) % t + t) % t - PI; vy = -yaw * 2.4; wake(); }, turn(a) { vy = a * 2.4; wake(); },
    info: () => ({ frames, resting: !raf, calls: r.info.render.calls, tris: r.info.render.triangles, yaw }), pose(t, y = 0) { time = t; U.uTime.value = t; yaw = y; vy = 0; intro = 0; step(.016, true); intro = 0; stage.rotation.y = y; stage.scale.setScalar(1); draw(); }
  };
}

// exercise-demo.js — Three.js tendon-exercise demonstrator in the Anatomy figure style.
//
//   import { mountExerciseDemo } from "./exercise-demo.js";
//   const demo = mountExerciseDemo(el, "achilles-alfredson", { theme: "light" });
//
// One renderer per mounted demo. Rendering stops when the card is offscreen,
// when paused, and under prefers-reduced-motion (one still frame of the loaded pose).
// The only dependency is `three` 0.160.0, vendored as public/vendor/three.module.min.js
// (`npm run vendor:three`) so the native apps work offline. A relative path, not a bare
// "three" + import map, because import maps need iOS 16.4+.

import * as THREE from "../../vendor/three.module.min.js";
import { EXERCISES, getExercise } from "./exercises/index.js";

export { EXERCISES, getExercise, findExerciseByLabel } from "./exercises/index.js";

const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));

// ───────────────────────────────────────────────────────── theme (Anatomy palette)
const THEMES = {
  dark: {
    page: "#0b0b0b", card: "#131313", text: "#a3a3a3", strong: "#e6e6e6", muted: "#6e6e6e",
    s0: "#0f0f0f", s1: "#121212", s2: "#151515", s3: "#181818", top: "#1c1c1c", face: "#1b1b1b",
    litTop: "#262626", litShade: "#1d1d1d",
    hi: "#d4d4d4", mid: "#6a6a6a", lo: "#3e3e3e", faint: "#2a2a2a", lit: "#ffffff",
    halo: "#000000", haloOpacity: 0.9, dot: "#e6e6e6",
  },
  light: {
    page: "#f2f2ef", card: "#fbfbfa", text: "#57575a", strong: "#18181a", muted: "#8c8c90",
    s0: "#dcdcd9", s1: "#e5e5e2", s2: "#ededea", s3: "#f4f4f1", top: "#ffffff", face: "#ffffff",
    litTop: "#ffffff", litShade: "#eeeeeb",
    hi: "#26262a", mid: "#8a8a8f", lo: "#b4b4b8", faint: "#d4d4d6", lit: "#000000",
    halo: "#6f6f66", haloOpacity: 0.28, dot: "#3a3a3e",
  },
};

// ───────────────────────────────────────────────────────── materials
function makeMaterials(theme, accent) {
  const T = THEMES[theme];
  const col = (c) => new THREE.Color(c);
  const solidVS = `
    varying vec3 vNw; varying vec3 vNv;
    void main(){
      vNw = normalize(mat3(modelMatrix) * normal);
      vNv = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
    }`;
  // Side tone follows facing against a light from the viewer's upper left (as the kit's
  // four shades do), blended smoothly so curved bodies never staircase; tops go lighter.
  const solidFS = `
    uniform vec3 c0; uniform vec3 c3; uniform vec3 cTop; uniform float alpha;
    varying vec3 vNw; varying vec3 vNv;
    void main(){
      vec3 nv = normalize(vNv); vec3 nw = normalize(vNw);
      float f = dot(nv, normalize(vec3(-0.55, 0.35, 0.75)));
      vec3 side = mix(c0, c3, smoothstep(-0.6, 0.9, f));
      float up = smoothstep(0.55, 0.92, nw.y);
      gl_FragColor = vec4(mix(side, cTop, up), alpha);
    }`;
  const solid = (lit = false) =>
    new THREE.ShaderMaterial({
      uniforms: {
        c0: { value: col(lit ? T.litShade : T.s0) },
        c3: { value: col(lit ? T.litTop : T.s3) },
        cTop: { value: col(lit ? T.litTop : T.top) },
        alpha: { value: 1 },
      },
      vertexShader: solidVS, fragmentShader: solidFS,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
  const res = new THREE.Vector2(800, 600);
  const outlineVS = `
    uniform float px; uniform vec2 res;
    void main(){
      vec4 c = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      vec3 nv = normalize(normalMatrix * normal);
      vec2 d = nv.xy; float l = length(d);
      d = l > 1e-5 ? d / l : vec2(0.0);
      c.xy += d * px * 2.0 / res * c.w;
      gl_Position = c;
    }`;
  const outline = (tone, px = 0.75) =>
    new THREE.ShaderMaterial({
      uniforms: { px: { value: px }, res: { value: res }, color: { value: col(T[tone]) }, alpha: { value: 1 } },
      vertexShader: outlineVS,
      fragmentShader: `uniform vec3 color; uniform float alpha; void main(){ gl_FragColor = vec4(color, alpha); }`,
      side: THREE.BackSide,
    });
  const line = (tone, opacity = 1) =>
    new THREE.LineBasicMaterial({ color: col(T[tone]), transparent: opacity < 1, opacity });
  const flat = (c, opacity = 1) =>
    new THREE.MeshBasicMaterial({ color: col(c), transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  const accentColor = accent || T.lit;
  return {
    T, res, solid, outline, line, flat,
    cache: {},
    get(key, make) { return this.cache[key] || (this.cache[key] = make()); },
    accent: col(accentColor),
  };
}

// ───────────────────────────────────────────────────────── geometry helpers
function roundedRectShape(w, d, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  r = Math.min(r, w / 2 - 1e-4, d / 2 - 1e-4);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// A slab: rounded plan w × d (x, z), height h, bottom at y = 0, small chamfer that catches light.
function slabGeo(w, d, h, r = 0.01, bevel = 0.003) {
  const b = Math.min(bevel, h / 3, w / 6, d / 6);
  const g = new THREE.ExtrudeGeometry(roundedRectShape(w - 2 * b, d - 2 * b, Math.max(0.0005, r - b)), {
    depth: Math.max(1e-4, h - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b,
    bevelSegments: 1, curveSegments: 6,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, b, 0);
  g.computeVertexNormals();
  return g;
}
// Tapered capsule along −y from the joint (r0 at the joint, r1 at the far end).
function limbGeo(len, r0, r1, seg = 22) {
  const pts = [];
  const n = 7;
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * (Math.PI / 2); pts.push(new THREE.Vector2(r1 * Math.cos(a), -len + r1 * Math.sin(a))); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * (Math.PI / 2); pts.push(new THREE.Vector2(r0 * Math.cos(a), r0 * Math.sin(a))); }
  pts[0].x = 1e-4; pts[pts.length - 1].x = 1e-4;
  const g = new THREE.LatheGeometry(pts, seg);
  g.computeVertexNormals();
  return g;
}
function cylGeo(r, h, seg = 24, rTop = r) {
  const g = new THREE.CylinderGeometry(rTop, r, h, seg, 1);
  g.translate(0, h / 2, 0);
  return g;
}
function circlePts(r, seg = 32, y = 0) {
  const p = [];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    p.push(r * Math.cos(a0), y, r * Math.sin(a0), r * Math.cos(a1), y, r * Math.sin(a1));
  }
  return p;
}
function segs(arr, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  return new THREE.LineSegments(g, mat);
}

// A solid part: fill + silhouette outline (+ crease edges for flat parts).
function part(M, geo, { tone = "mid", lit = false, edges = false, edgeAngle = 28, px } = {}) {
  const g = new THREE.Group();
  const fill = new THREE.Mesh(geo, M.get("solid" + lit, () => M.solid(lit)));
  g.add(fill);
  const ol = new THREE.Mesh(geo, M.get("ol" + tone + (px || ""), () => M.outline(tone, px || 0.75)));
  g.add(ol);
  if (edges) g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, edgeAngle), M.get("ln" + tone, () => M.line(tone))));
  g.userData.fill = fill;
  return g;
}

// ───────────────────────────────────────────────────────── the mannequin
const BODY = {
  hip: 0.09, thigh: 0.43, shin: 0.42, ankleH: 0.075,
  upper: 0.29, fore: 0.25, shoulderX: 0.18, shoulderY: 0.2,
};

function buildRig(M) {
  const J = {};
  const joint = (name, parent, pos, order = "XZY") => {
    const o = new THREE.Object3D();
    o.name = name; o.rotation.order = order;
    o.position.set(...pos);
    (parent || null) && parent.add(o);
    J[name] = o; o.userData.rest = new THREE.Vector3(...pos);
    return o;
  };
  const root = joint("root", null, [0, 0.925, 0], "YXZ");
  joint("lumbar", root, [0, 0.08, -0.01]);
  joint("chest", J.lumbar, [0, 0.2, 0]);
  joint("neck", J.chest, [0, 0.25, 0]);
  joint("head", J.neck, [0, 0.07, 0.01]);
  for (const [s, x] of [["L", 1], ["R", -1]]) {
    joint("shp" + s, J.chest, [x * BODY.shoulderX, BODY.shoulderY, 0]);
    joint("sh" + s, J["shp" + s], [0, 0, 0]);
    joint("el" + s, J["sh" + s], [0, -BODY.upper, 0]);
    joint("wr" + s, J["el" + s], [0, -BODY.fore, 0], "YXZ");
    joint("hip" + s, root, [x * BODY.hip, 0, 0]);
    joint("kn" + s, J["hip" + s], [0, -BODY.thigh, 0]);
    joint("an" + s, J["kn" + s], [0, -BODY.shin, 0]);
    joint("toe" + s, J["an" + s], [0, -0.06, 0.145]);
  }
  const add = (j, geo, opts, fn) => { const p = part(M, geo, { tone: "mid", ...opts }); fn && fn(p); J[j].add(p); return p; };
  const ell = (rx, ry, rz) => { const g = new THREE.SphereGeometry(1, 28, 18); g.scale(rx, ry, rz); return g; };

  // pelvis, abdomen, chest
  add("root", ell(0.155, 0.105, 0.1), {}, (p) => p.position.set(0, 0.03, -0.005));
  add("lumbar", (() => { const g = limbGeo(0.2, 0.125, 0.115); g.rotateZ(Math.PI); g.scale(1, 1, 0.74); return g; })(), {});
  add("chest", ell(0.175, 0.16, 0.112), {}, (p) => p.position.set(0, 0.11, 0));
  add("chest", ell(0.07, 0.055, 0.06), {}, (p) => p.position.set(0.125, 0.19, 0)); // deltoid caps
  add("chest", ell(0.07, 0.055, 0.06), {}, (p) => p.position.set(-0.125, 0.19, 0));
  add("neck", cylGeo(0.045, 0.09, 20, 0.04), {});
  add("head", ell(0.085, 0.11, 0.098), {}, (p) => p.position.set(0, 0.1, 0.005));
  add("head", ell(0.022, 0.03, 0.02), {}, (p) => p.position.set(0, 0.085, 0.098)); // nose: shows facing
  // a faint seam ring at eye level, like a mannequin's head joint
  const eye = segs(circlePts(1, 40), M.get("lnfaint", () => M.line("faint")));
  eye.scale.set(0.0855, 1, 0.0985); eye.position.set(0, 0.11, 0.005);
  J.head.add(eye);

  for (const s of ["L", "R"]) {
    const x = s === "L" ? 1 : -1;
    add("sh" + s, limbGeo(BODY.upper, 0.05, 0.04), {});
    add("el" + s, limbGeo(BODY.fore, 0.04, 0.028), {});
    // mitten hand: palm faces the body in neutral, thumb forward
    add("wr" + s, slabGeo(0.032, 0.085, 0.16, 0.016, 0.004), {}, (p) => { p.rotation.x = Math.PI; p.position.y = 0.01; });
    add("wr" + s, limbGeo(0.06, 0.013, 0.011, 12), {}, (p) => { p.position.set(-x * 0.004, -0.025, 0.035); p.rotation.x = -0.5; });
    add("hip" + s, limbGeo(BODY.thigh, 0.075, 0.05), {});
    add("kn" + s, limbGeo(BODY.shin, 0.05, 0.034), {});
    add("hip" + s, ell(0.035, 0.04, 0.025), {}, (p) => p.position.set(0, -BODY.thigh - 0.005, 0.045)); // kneecap rides the femur
    // foot: side profile extruded across its width
    const prof = new THREE.Shape();
    const P = [[-0.045, -0.075], [-0.068, -0.066], [-0.074, -0.045], [-0.06, -0.012], [-0.03, 0.012], [0.02, 0.008], [0.09, -0.028], [0.15, -0.045], [0.157, -0.064], [0.145, -0.075]];
    prof.moveTo(P[0][0], P[0][1]);
    for (const [a, b] of P.slice(1)) prof.lineTo(a, b);
    prof.lineTo(P[0][0], P[0][1]);
    const fg = new THREE.ExtrudeGeometry(prof, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
    fg.rotateY(-Math.PI / 2); fg.translate(0.035, 0, 0); fg.computeVertexNormals();
    add("an" + s, fg, { edges: true, edgeAngle: 40 });
    const tg = slabGeo(0.085, 0.065, 0.028, 0.012, 0.004);
    tg.translate(0, -0.0155, 0.03);
    add("toe" + s, tg, {});
  }
  // joint seam rings (mannequin articulation), faint
  for (const j of ["knL", "knR", "elL", "elR"]) {
    const r = j.startsWith("kn") ? 0.05 : 0.04;
    const ring = segs(circlePts(r * 1.01, 28), M.get("lnfaint", () => M.line("faint")));
    ring.position.y = -0.02; J[j].add(ring);
  }
  return { root, J };
}

// Map semantic angles (degrees) onto joint rotations.
function applyPose(rig, P) {
  const { J } = rig;
  const g = (k, i, d = 0) => (P[k] == null ? d : Array.isArray(P[k]) ? (P[k][i] ?? d) : i === 0 ? P[k] : d);
  J.root.position.set(g("p", 0), g("p", 1, 0.925), g("p", 2));
  J.root.rotation.set(g("r", 0) * D2R, g("r", 1) * D2R, g("r", 2) * D2R);
  const sp = [g("spine", 0), g("spine", 1), g("spine", 2)];
  J.lumbar.rotation.set((sp[0] * 0.5) * D2R, (sp[2] * 0.5) * D2R, (-sp[1] * 0.5) * D2R);
  J.chest.rotation.set((sp[0] * 0.5) * D2R, (sp[2] * 0.5) * D2R, (-sp[1] * 0.5) * D2R);
  J.neck.rotation.set((g("neck", 0) * 0.6) * D2R, (g("neck", 2) * 0.5) * D2R, (-g("neck", 1) * 0.5) * D2R);
  J.head.rotation.set((g("neck", 0) * 0.4) * D2R, (g("neck", 2) * 0.5) * D2R, (-g("neck", 1) * 0.5) * D2R);
  for (const s of ["L", "R"]) {
    const x = s === "L" ? 1 : -1;
    J["hip" + s].rotation.set(-g("hip" + s, 0) * D2R, x * g("hip" + s, 2) * D2R, x * g("hip" + s, 1) * D2R);
    J["kn" + s].rotation.set(g("knee" + s, 0) * D2R, 0, 0);
    J["an" + s].rotation.set(-g("ankle" + s, 0) * D2R, 0, x * -g("ankle" + s, 1) * D2R);
    J["toe" + s].rotation.set(-g("toe" + s, 0) * D2R, 0, 0);
    J["shp" + s].rotation.set(0, -x * g("sh" + s, 3) * D2R, 0);
    J["sh" + s].rotation.set(-g("sh" + s, 0, 0) * D2R, x * g("sh" + s, 2) * D2R, x * g("sh" + s, 1, 5) * D2R);
    J["el" + s].rotation.set(-g("elbow" + s, 0, 8) * D2R, 0, 0);
    J["wr" + s].rotation.set(-g("wrist" + s, 1) * D2R, -x * g("pro" + s, 0) * D2R, x * g("wrist" + s, 0) * D2R);
  }
}

// Two-bone IK in world space. `end` is the joint whose origin should land on `target`.
const _v = () => new THREE.Vector3();
const tmp = { S: _v(), T: _v(), D: _v(), pole: _v(), perp: _v(), M: _v(), y: _v(), z: _v(), x: _v(), y2: _v(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), pq: new THREE.Quaternion() };
function solveIK(rig, limb, target, pole, endEuler) {
  const { J } = rig;
  const s = limb.slice(-1);
  const isLeg = limb.startsWith("leg");
  const up = J[(isLeg ? "hip" : "sh") + s], mid = J[(isLeg ? "kn" : "el") + s], end = J[(isLeg ? "an" : "wr") + s];
  const L1 = isLeg ? BODY.thigh : BODY.upper, L2 = isLeg ? BODY.shin : BODY.fore;
  up.parent.updateMatrixWorld(true);
  const { S, T, D, perp, M, y, z, x, y2, m, q, pq } = tmp;
  up.getWorldPosition(S);
  T.set(...target);
  D.subVectors(T, S);
  let d = D.length();
  d = clamp(d, Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-4);
  D.normalize();
  perp.set(...pole).addScaledVector(D, -tmp.pole.set(...pole).dot(D)).normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  M.copy(S).addScaledVector(D, a).addScaledVector(perp, h);
  const Tc = T.clone().copy(S).addScaledVector(D, d);
  y.subVectors(S, M).normalize();
  z.copy(perp).multiplyScalar(isLeg ? 1 : -1);
  z.addScaledVector(y, -z.dot(y)).normalize();
  x.crossVectors(y, z).normalize();
  m.makeBasis(x, y, z);
  q.setFromRotationMatrix(m);
  up.parent.getWorldQuaternion(pq);
  up.quaternion.copy(pq.invert().multiply(q));
  y2.subVectors(M, Tc).normalize();
  const ang = Math.acos(clamp(y.dot(y2), -1, 1));
  mid.rotation.set(isLeg ? ang : -ang, 0, 0);
  if (endEuler) {
    mid.updateMatrixWorld(true);
    let qe;
    if (Array.isArray(endEuler[0])) {
      const bx = new THREE.Vector3(...endEuler[0]).normalize(), by = new THREE.Vector3(...endEuler[1]).normalize();
      bx.addScaledVector(by, -bx.dot(by)).normalize();
      qe = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bx, by, new THREE.Vector3().crossVectors(bx, by)));
    } else qe = new THREE.Quaternion().setFromEuler(new THREE.Euler(endEuler[0] * D2R, endEuler[1] * D2R, endEuler[2] * D2R, "YXZ"));
    mid.getWorldQuaternion(pq);
    end.quaternion.copy(pq.invert().multiply(qe));
  }
  return ang / D2R;
}

// ───────────────────────────────────────────────────────── scene items (equipment)
// Every item is a { group, update?(ctx) } built in world metres, y up.
function screwHead(M, r = 0.008) {
  const g = new THREE.Group();
  g.add(part(M, cylGeo(r, 0.003, 14), { tone: "lo" }));
  const slot = segs([-r * 0.6, 0.0032, 0, r * 0.6, 0.0032, 0], M.get("lnlo", () => M.line("lo")));
  g.add(slot);
  return g;
}

const ITEMS = {
  // base platform: plate on feet, groove, corner screws, ruler strip, label plate
  platform(M, { w, d }) {
    const g = new THREE.Group();
    const H = 0.045;
    const plate = part(M, slabGeo(w, d, H, 0.05, 0.006), { tone: "lo", edges: true });
    plate.position.y = -H; g.add(plate);
    const lo = M.get("lnlo", () => M.line("lo")), faint = M.get("lnfaint", () => M.line("faint")), mid = M.get("lnmid", () => M.line("mid"));
    // groove inset from the edge
    const gi = 0.05;
    const groove = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(roundedRectShape(w - 2 * gi, d - 2 * gi, 0.03).getPoints(6).map((p) => new THREE.Vector3(p.x, 0.0005, -p.y))), faint);
    g.add(groove);
    // feet
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const f = part(M, cylGeo(0.035, 0.03, 24, 0.03), { tone: "lo" });
      f.position.set(sx * (w / 2 - 0.09), -H - 0.03, sz * (d / 2 - 0.09)); g.add(f);
      const sc = screwHead(M); sc.position.set(sx * (w / 2 - 0.025), 0, sz * (d / 2 - 0.025)); g.add(sc);
    }
    // ruler strip along the front (+z) edge with ticks every 5 cm, major every 25 cm
    const sw = w - 0.4, sd = 0.03;
    const strip = part(M, slabGeo(sw, sd, 0.003, 0.004, 0.001), { tone: "lo" });
    strip.position.set(-0.05, 0, d / 2 - gi - 0.03); g.add(strip);
    const ticks = [], major = [];
    const z0 = d / 2 - gi - 0.03 + sd / 2;
    for (let i = 0, x = -0.05 - sw / 2 + 0.02; x <= -0.05 + sw / 2 - 0.02 + 1e-6; x += 0.05, i++) {
      const L = i % 5 === 0 ? 0.02 : 0.011;
      (i % 5 === 0 ? major : ticks).push(x, 0.0035, z0, x, 0.0035, z0 - L);
    }
    g.add(segs(ticks, lo)); g.add(segs(major, mid));
    // label plate with three rule lines and two screw dots
    const lp = part(M, slabGeo(0.16, 0.07, 0.004, 0.008, 0.0015), { tone: "lo", edges: true });
    const lx = w / 2 - gi - 0.14, lz = d / 2 - gi - 0.075;
    lp.position.set(lx, 0, lz); g.add(lp);
    g.add(segs([lx - 0.06, 0.0045, lz - 0.015, lx + 0.04, 0.0045, lz - 0.015, lx - 0.06, 0.0045, lz, lx + 0.06, 0.0045, lz, lx - 0.06, 0.0045, lz + 0.015, lx + 0.01, 0.0045, lz + 0.015], faint));
    return { group: g };
  },
  step({ M }, { pos = [0, 0, 0], w = 0.6, d = 0.4, h = 0.2, rotY = 0 }) {
    const g = new THREE.Group();
    const body = part(M, slabGeo(w, d, h - 0.012, 0.025, 0.004), { tone: "mid", edges: true });
    g.add(body);
    const tread = part(M, slabGeo(w - 0.02, d - 0.02, 0.012, 0.02, 0.003), { tone: "mid", edges: true });
    tread.position.y = h - 0.012; g.add(tread);
    // anti-slip ribs: closed slots across the tread
    const faint = M.get("lnfaint", () => M.line("faint"));
    for (let i = 0; i < 7; i++) {
      const z = -d / 2 + 0.06 + i * ((d - 0.12) / 6);
      const slot = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(roundedRectShape(w - 0.12, 0.01, 0.005).getPoints(4).map((p) => new THREE.Vector3(p.x, h + 0.0005, z - p.y))), faint);
      g.add(slot);
    }
    // nosing strip on the edge the heels hang over
    const nose = part(M, slabGeo(w - 0.02, 0.025, 0.006, 0.006, 0.002), { tone: "lo" });
    nose.position.set(0, h, -d / 2 + 0.0225); g.add(nose);
    g.position.set(...pos); g.rotation.y = rotY * D2R;
    return { group: g };
  },
  // a waist-high rail on two posts for balance
  rail({ M }, { pos = [0, 0, 0.5], w = 0.7, h = 1.05 }) {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      const base = part(M, slabGeo(0.12, 0.12, 0.015, 0.02, 0.003), { tone: "lo", edges: true });
      base.position.set(sx * w / 2, 0, 0); g.add(base);
      const post = part(M, cylGeo(0.018, h - 0.015, 20), { tone: "mid" });
      post.position.set(sx * w / 2, 0.015, 0); g.add(post);
      const cap = part(M, cylGeo(0.026, 0.03, 20), { tone: "mid" });
      cap.position.set(sx * w / 2, h - 0.03, 0); g.add(cap);
    }
    const bar = part(M, (() => { const c = cylGeo(0.016, w, 20); c.translate(0, -w / 2, 0); c.rotateZ(Math.PI / 2); return c; })(), { tone: "mid" });
    bar.position.set(0, h - 0.015, 0); g.add(bar);
    // grip wraps on the bar
    const lo = M.get("lnlo", () => M.line("lo"));
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) < 2) continue;
      const r = segs(circlePts(0.0165, 18), lo); r.rotation.z = Math.PI / 2; r.position.set(i * 0.025, h - 0.015, 0); g.add(r);
    }
    g.position.set(...pos);
    return { group: g };
  },
  bench({ M }, { pos = [0, 0, 0], w = 0.4, d = 1.1, h = 0.45, rotY = 0, pad = 0.07 }) {
    const g = new THREE.Group();
    const frameH = h - pad;
    const top = part(M, slabGeo(w - 0.06, d - 0.1, 0.035, 0.01, 0.003), { tone: "mid", edges: true });
    top.position.y = frameH - 0.035; g.add(top);
    const cushion = part(M, slabGeo(w, d, pad, 0.05, 0.012), { tone: "mid", edges: true, edgeAngle: 40 });
    cushion.position.y = frameH; g.add(cushion);
    g.userData.cushion = cushion;
    // stitched seam around the cushion side
    const faint = M.get("lnfaint", () => M.line("faint"));
    const seam = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(roundedRectShape(w + 0.001, d + 0.001, 0.05).getPoints(6).map((p) => new THREE.Vector3(p.x, frameH + pad * 0.5, -p.y))), faint);
    g.add(seam);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const leg = part(M, slabGeo(0.04, 0.04, frameH - 0.035, 0.004, 0.002), { tone: "mid", edges: true });
      leg.position.set(sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.1)); g.add(leg);
      const foot = part(M, slabGeo(0.07, 0.06, 0.015, 0.01, 0.002), { tone: "lo", edges: true });
      foot.position.set(sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.1)); g.add(foot);
      const sc = screwHead(M, 0.006); sc.rotation.x = Math.PI / 2; sc.position.set(sx * (w / 2 - 0.06), frameH - 0.06, sz * (d / 2 - 0.1) + 0.02); g.add(sc);
    }
    // stretcher bars
    for (const sx of [1, -1]) {
      const st = part(M, slabGeo(0.025, d - 0.24, 0.025, 0.003, 0.002), { tone: "mid", edges: true });
      st.position.set(sx * (w / 2 - 0.06), 0.1, 0); g.add(st);
    }
    g.position.set(...pos); g.rotation.y = rotY * D2R;
    return { group: g };
  },
  mat({ M }, { pos = [0, 0, 0], w = 0.62, d = 1.8, rotY = 0 }) {
    const g = new THREE.Group();
    const m = part(M, slabGeo(w, d, 0.008, 0.02, 0.002), { tone: "lo", edges: true });
    g.add(m);
    const faint = M.get("lnfaint", () => M.line("faint"));
    const p = [];
    for (let i = 1; i < 12; i++) { const z = -d / 2 + (i * d) / 12; p.push(-w / 2 + 0.002, 0.0085, z, w / 2 - 0.002, 0.0085, z); }
    g.add(segs(p, faint));
    g.position.set(...pos); g.rotation.y = rotY * D2R;
    return { group: g };
  },
  towel({ M }, { pos = [0, 0, 0], len = 0.3, r = 0.022, rotY = 0 }) {
    const g = new THREE.Group();
    const c = cylGeo(r, len, 24); c.translate(0, -len / 2, 0); c.rotateZ(Math.PI / 2);
    const t = part(M, c, { tone: "mid" }); t.position.y = r; g.add(t);
    // spiral end: concentric rings on both cut faces
    const lo = M.get("lnlo", () => M.line("lo"));
    for (const sx of [-1, 1]) for (const rr of [r * 0.4, r * 0.7]) {
      const ring = segs(circlePts(rr, 18), lo); ring.rotation.z = Math.PI / 2; ring.position.set(sx * (len / 2 + 0.0005), r, 0); g.add(ring);
    }
    g.position.set(...pos); g.rotation.y = rotY * D2R;
    return { group: g };
  },
  // a band-anchor post on a weighted foot, with eyelets
  post({ M }, { pos = [0, 0, 0], h = 1.2, eyes = [0.15, 1.0] }) {
    const g = new THREE.Group();
    const foot = part(M, slabGeo(0.26, 0.26, 0.03, 0.03, 0.005), { tone: "lo", edges: true }); g.add(foot);
    const collar = part(M, cylGeo(0.035, 0.05, 24), { tone: "mid" }); collar.position.y = 0.03; g.add(collar);
    const post = part(M, cylGeo(0.022, h, 24), { tone: "mid" }); post.position.y = 0.03; g.add(post);
    const cap = part(M, cylGeo(0.03, 0.02, 24), { tone: "mid" }); cap.position.y = 0.03 + h; g.add(cap);
    for (const ey of eyes) {
      const e = part(M, new THREE.TorusGeometry(0.018, 0.005, 8, 20), { tone: "mid" });
      e.position.set(0, ey, 0.03); g.add(e);
      const c = part(M, cylGeo(0.028, 0.025, 20), { tone: "mid" }); c.position.y = ey - 0.0125; g.add(c);
    }
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const sc = screwHead(M, 0.006); sc.position.set(sx * 0.1, 0.03, sz * 0.1); g.add(sc); }
    g.position.set(...pos);
    return { group: g };
  },
  // pull-up frame: two uprights, a knurled bar
  pullbar({ M }, { pos = [0, 0, 0], w = 1.1, h = 2.2 }) {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      const base = part(M, slabGeo(0.08, 0.6, 0.04, 0.01, 0.004), { tone: "lo", edges: true }); base.position.set(sx * w / 2, 0, 0); g.add(base);
      const up = part(M, slabGeo(0.06, 0.06, h - 0.04, 0.006, 0.003), { tone: "mid", edges: true }); up.position.set(sx * w / 2, 0.04, 0); g.add(up);
      const br = part(M, slabGeo(0.05, 0.05, 0.08, 0.006, 0.003), { tone: "mid", edges: true }); br.position.set(sx * (w / 2 - 0.05), h - 0.12, 0); g.add(br);
      for (const yy of [0.5, 1.0, 1.5]) { const sc = screwHead(M, 0.007); sc.rotation.x = Math.PI / 2; sc.position.set(sx * w / 2, yy, 0.031); g.add(sc); }
    }
    const barGeo = cylGeo(0.016, w - 0.06, 24); barGeo.translate(0, -(w - 0.06) / 2, 0); barGeo.rotateZ(Math.PI / 2);
    const bar = part(M, barGeo, { tone: "mid" }); bar.position.set(0, h - 0.08, 0); g.add(bar);
    const lo = M.get("lnlo", () => M.line("lo"));
    for (let i = -14; i <= 14; i++) { if (Math.abs(i) < 3) continue; const r = segs(circlePts(0.0163, 16), lo); r.rotation.z = Math.PI / 2; r.position.set(i * 0.016, h - 0.08, 0); g.add(r); }
    g.position.set(...pos);
    return { group: g };
  },
  // cable tower with high pulley and a weight stack that lifts with the load
  cable({ M }, { pos = [0, 0, 0], h = 2.0, rotY = 0 }) {
    const g = new THREE.Group();
    const base = part(M, slabGeo(0.5, 0.4, 0.05, 0.02, 0.005), { tone: "lo", edges: true }); g.add(base);
    for (const sx of [-1, 1]) {
      const up = part(M, slabGeo(0.05, 0.08, h - 0.05, 0.006, 0.003), { tone: "mid", edges: true }); up.position.set(sx * 0.2, 0.05, -0.08); g.add(up);
      const rod = part(M, cylGeo(0.008, h - 0.35, 12), { tone: "lo" }); rod.position.set(sx * 0.09, 0.05, -0.08); g.add(rod);
    }
    const top = part(M, slabGeo(0.48, 0.12, 0.06, 0.01, 0.004), { tone: "mid", edges: true }); top.position.set(0, h - 0.06, -0.06); g.add(top);
    const arm = part(M, slabGeo(0.06, 0.32, 0.05, 0.006, 0.003), { tone: "mid", edges: true }); arm.position.set(0, h - 0.11, 0.12); g.add(arm);
    const pulGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.025, 28); pulGeo.rotateZ(Math.PI / 2);
    const pulley = part(M, pulGeo, { tone: "mid" }); pulley.position.set(0, h - 0.16, 0.26); g.add(pulley);
    const hub = segs(circlePts(0.012, 14), M.get("lnlo", () => M.line("lo"))); hub.rotation.z = Math.PI / 2; hub.position.set(0.013, h - 0.16, 0.26); g.add(hub);
    // weight stack: plates on guide rods; the top part (above the pin) lifts
    const stack = new THREE.Group(); const lifted = new THREE.Group();
    const faint = M.get("lnfaint", () => M.line("faint"));
    for (let i = 0; i < 12; i++) {
      const pl = part(M, slabGeo(0.3, 0.12, 0.022, 0.006, 0.002), { tone: "mid", edges: true });
      pl.position.set(0, 0.06 + i * 0.024, -0.08);
      (i >= 8 ? lifted : stack).add(pl);
      const hole = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(roundedRectShape(0.02, 0.008, 0.003).getPoints(3).map((p) => new THREE.Vector3(p.x - 0.11, 0.06 + i * 0.024 + 0.011 + p.y, -0.08 + 0.0605))), faint);
      (i >= 8 ? lifted : stack).add(hole);
    }
    const pin = part(M, cylGeo(0.006, 0.05, 10), { tone: "hi" }); pin.rotation.x = Math.PI / 2; pin.position.set(-0.11, 0.06 + 8 * 0.024 + 0.011, -0.03); lifted.add(pin);
    g.add(stack); g.add(lifted);
    g.position.set(...pos); g.rotation.y = rotY * D2R; g.updateMatrixWorld(true);
    const pulleyWorld = g.localToWorld(new THREE.Vector3(0, h - 0.16 - 0.045, 0.26));
    return { group: g, lifted, pulleyWorld, update(ctx) { lifted.position.y = (ctx.fx.stack || 0); } };
  },
};

// Dynamic items driven by the rig each frame.
function worldPoint(rig, spec, out = new THREE.Vector3()) {
  if (typeof spec[0] === "number") return out.set(spec[0], spec[1], spec[2]);
  const [j, off = [0, 0, 0]] = spec;
  return rig.J[j].localToWorld(out.set(off[0], off[1], off[2]));
}
function tubeMesh(mat) {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  m.frustumCulled = false;
  return m;
}
function setTube(mesh, pts, r, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts, closed, "centripetal");
  mesh.geometry.dispose();
  mesh.geometry = new THREE.TubeGeometry(curve, Math.max(8, pts.length * 10), r, 10, closed);
}

const DYNAMIC = {
  // elastic band / strap / cable from a fixed point (or joint) to a joint
  cord(ctx, { a, b, r = 0.007, tone = "mid", via }) {
    const fill = tubeMesh(ctx.M.get("solidfalse", () => ctx.M.solid(false)));
    const ol = tubeMesh(ctx.M.get("ol" + tone, () => ctx.M.outline(tone)));
    const g = new THREE.Group(); g.add(fill, ol);
    const ends = [0, 1].map(() => { const e = part(ctx.M, new THREE.SphereGeometry(r * 1.9, 12, 8), { tone }); g.add(e); return e; });
    return {
      group: g,
      update() {
        const pts = [worldPoint(ctx.rig, a)];
        if (via) for (const v of via) pts.push(worldPoint(ctx.rig, v));
        pts.push(worldPoint(ctx.rig, b));
        if (pts.length === 2) pts.splice(1, 0, pts[0].clone().lerp(pts[1], 0.5));
        setTube(fill, pts, r); ol.geometry = fill.geometry;
        ends[0].position.copy(pts[0]); ends[1].position.copy(pts[pts.length - 1]);
      },
    };
  },
  // a cable from the tower's pulley down to a rope held in both hands
  rope(ctx, { tower }) {
    const T = ctx.items[tower];
    const g = new THREE.Group();
    const mk = (r, tone) => { const f = tubeMesh(ctx.M.get("solidfalse", () => ctx.M.solid(false))); const o = tubeMesh(ctx.M.get("ol" + tone, () => ctx.M.outline(tone))); g.add(f, o); return [f, o, r]; };
    const cable = mk(0.004, "mid"), ropeL = mk(0.013, "mid"), ropeR = mk(0.013, "mid");
    const knobs = [0, 1].map(() => { const k = part(ctx.M, new THREE.SphereGeometry(0.022, 14, 10), { tone: "mid" }); g.add(k); return k; });
    const clip = part(ctx.M, new THREE.SphereGeometry(0.016, 12, 8), { tone: "mid" }); g.add(clip);
    return {
      group: g,
      update() {
        const hl = worldPoint(ctx.rig, ["wrL", [0, -0.06, 0.0]]), hr = worldPoint(ctx.rig, ["wrR", [0, -0.06, 0.0]]);
        const top = hl.clone().lerp(hr, 0.5); top.y += 0.16;
        const set = ([f, o, r], pts) => { setTube(f, pts, r); o.geometry = f.geometry; };
        set(cable, [T.pulleyWorld.clone(), T.pulleyWorld.clone().lerp(top, 0.5), top.clone()]);
        set(ropeL, [top.clone(), top.clone().lerp(hl, 0.55).add(new THREE.Vector3(0, -0.02, 0)), hl.clone().add(new THREE.Vector3(0, -0.06, 0))]);
        set(ropeR, [top.clone(), top.clone().lerp(hr, 0.55).add(new THREE.Vector3(0, -0.02, 0)), hr.clone().add(new THREE.Vector3(0, -0.06, 0))]);
        knobs[0].position.copy(hl).y -= 0.08; knobs[1].position.copy(hr).y -= 0.08;
        clip.position.copy(top);
      },
    };
  },
  // a soft ball held between the knees; squash follows the gap between them
  ball(ctx, { between = ["knL", "knR"], off = [0, -0.04, 0.02], knee = 0.052 }) {
    // The ball's diameter is set by the widest gap it sees (rest), so it always touches both
    // knees; when the knees close in, it squashes by exactly the gap lost.
    const g = new THREE.Group();
    const b = part(ctx.M, new THREE.SphereGeometry(1, 32, 22), { tone: "mid" });
    g.add(b);
    const lo = ctx.M.get("lnlo", () => ctx.M.line("lo"));
    const s1 = segs(circlePts(1.002, 48), lo); b.add(s1);
    const s2 = segs(circlePts(1.002, 48), lo); s2.rotation.x = Math.PI / 2; b.add(s2);
    const pA = new THREE.Vector3(), pB = new THREE.Vector3();
    let rest = 0;
    return {
      group: g,
      update() {
        worldPoint(ctx.rig, [between[0], off], pA); worldPoint(ctx.rig, [between[1], off], pB);
        g.position.copy(pA).lerp(pB, 0.5);
        const gap = pA.distanceTo(pB) - 2 * knee;
        rest = Math.max(rest, gap);
        const r = rest / 2, sx = clamp(gap / rest, 0.5, 1);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), pB.clone().sub(pA).normalize());
        b.scale.set(r * sx, r / Math.sqrt(sx), r / Math.sqrt(sx));
        ctx.readings.squeeze = (1 - sx) * 100;
      },
    };
  },
  // a mini band looped around both thighs just above the knees
  miniband(ctx, { joints = ["hipL", "hipR"], y = -0.36, r = 0.008 }) {
    const g = new THREE.Group();
    const fill = tubeMesh(ctx.M.get("solidfalse", () => ctx.M.solid(false)));
    const ol = tubeMesh(ctx.M.get("olmid", () => ctx.M.outline("mid")));
    g.add(fill, ol);
    const rr = 0.058;
    return {
      group: g,
      update() {
        const pts = [];
        const n = 7;
        // outer half round the left thigh, straight across the front, round the right, back across
        for (const [j, side] of [[joints[0], 1], [joints[1], -1]]) {
          for (let i = 0; i <= n; i++) {
            const a = side > 0 ? -Math.PI / 2 + (i / n) * Math.PI : Math.PI / 2 + (i / n) * Math.PI;
            pts.push(worldPoint(ctx.rig, [j, [rr * Math.cos(a), y, -rr * Math.sin(a) * 0.8]]));
          }
        }
        setTube(fill, pts, r, true); ol.geometry = fill.geometry;
      },
    };
  },
  // an object carried by a joint (dumbbell, ankle cuff, towel roll)
  dumbbell(ctx, { joint, off = [0, -0.07, 0.0], rot = [0, 0, 0], len = 0.12, plate = 0.04, fx }) {
    const g = new THREE.Group();
    const handle = cylGeo(0.014, len, 18); handle.translate(0, -len / 2, 0);
    const h = part(ctx.M, handle, { tone: "mid" }); g.add(h);
    const lo = ctx.M.get("lnlo", () => ctx.M.line("lo"));
    for (let i = -3; i <= 3; i++) { const k = segs(circlePts(0.0142, 14), lo); k.position.y = i * 0.012; g.add(k); }
    for (const sy of [-1, 1]) {
      const head = new THREE.CylinderGeometry(plate, plate, 0.04, 6); head.rotateY(Math.PI / 6);
      const p = part(ctx.M, head, { tone: "mid", edges: true }); p.position.y = sy * (len / 2 + 0.02); g.add(p);
    }
    const holder = new THREE.Group(); holder.add(g);
    holder.position.set(...off); holder.rotation.set(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R);
    ctx.rig.J[joint].add(holder);
    return { group: null, update(c) { if (fx) { const s = clamp(c.fx[fx] ?? 1, 0, 1); holder.scale.setScalar(Math.max(1e-3, s)); holder.visible = s > 0.01; } } };
  },
  cuff(ctx, { joint, off = [0, -0.33, 0], r = 0.055, h = 0.07, tone = "mid" }) {
    const geo = cylGeo(r, h, 24); geo.translate(0, -h / 2, 0);
    const c = part(ctx.M, geo, { tone, edges: true, edgeAngle: 50 });
    const lo = ctx.M.get("lnlo", () => ctx.M.line("lo"));
    for (const yy of [-h / 4, h / 4]) { const s = segs(circlePts(r * 1.01, 24), lo); s.position.y = yy; c.add(s); }
    const ring = part(ctx.M, new THREE.TorusGeometry(0.014, 0.004, 8, 16), { tone: "mid" });
    ring.position.set(0, 0, -r - 0.012); ring.rotation.y = Math.PI / 2; c.add(ring);
    c.position.set(...off);
    ctx.rig.J[joint].add(c);
    return { group: null };
  },
  roll(ctx, { joint, off = [0, -0.12, 0], len = 0.14, r = 0.03, rot = [0, 0, 0] }) {
    const geo = cylGeo(r, len, 20); geo.translate(0, -len / 2, 0);
    const c = part(ctx.M, geo, { tone: "mid" });
    c.position.set(...off); c.rotation.set(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R);
    ctx.rig.J[joint].add(c);
    return { group: null };
  },
  // a pad on a bench or step that compresses with load (fx.pad: 1 = rest, 0.7 = pressed)
  pad(ctx, { pos, w = 0.18, d = 0.14, h = 0.05 }) {
    const p = part(ctx.M, slabGeo(w, d, h, 0.03, 0.008), { tone: "mid", edges: true, edgeAngle: 40 });
    const g = new THREE.Group(); g.add(p); g.position.set(...pos);
    return { group: g, update(c) { p.scale.y = c.fx.pad ?? 1; } };
  },
};

// The lit accent: tendon strands that follow the bones they join.
function buildTendons(ctx, list) {
  const g = new THREE.Group();
  const out = [];
  const glowMat = new THREE.MeshBasicMaterial({ color: ctx.M.accent, transparent: true, opacity: 0, depthWrite: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: ctx.M.accent });
  for (const t of list) {
    const core = tubeMesh(coreMat), glow = tubeMesh(glowMat);
    glow.renderOrder = 2; core.renderOrder = 3;
    const ends = [0, 1].map(() => { const e = new THREE.Mesh(new THREE.SphereGeometry((t.r || 0.006) * 1.9, 12, 8), coreMat); e.renderOrder = 3; g.add(e); return e; });
    g.add(glow, core);
    out.push({ t, core, glow, ends, rest: null });
  }
  return {
    group: g,
    update(load) {
      glowMat.opacity = 0.12 + 0.3 * load;
      let strain = 0;
      for (const o of out) {
        const pts = o.t.path.map((s) => worldPoint(ctx.rig, s));
        if (pts.length === 2) pts.splice(1, 0, pts[0].clone().lerp(pts[1], 0.5));
        const r = o.t.r || 0.006;
        setTube(o.core, pts, r);
        setTube(o.glow, pts, r * (2.2 + 1.3 * load));
        o.ends[0].position.copy(pts[0]); o.ends[1].position.copy(pts[pts.length - 1]);
        let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]);
        if (o.rest == null) o.rest = L;
        strain = Math.max(strain, (L / o.rest - 1) * 100);
      }
      return strain;
    },
    resetRest() { for (const o of out) o.rest = null; },
  };
}

// ───────────────────────────────────────────────────────── timeline
function mergePose(a, b) {
  const o = { ...a };
  for (const k in b) {
    if (k === "ik" || k === "fx") o[k] = { ...(a[k] || {}), ...b[k] };
    else o[k] = b[k];
  }
  return o;
}
function lerpVal(a, b, t) {
  if (a == null) return b; if (b == null) return a;
  if (typeof a === "number") return lerp(a, b, t);
  if (Array.isArray(a)) return a.map((v, i) => (typeof v === "number" && typeof b[i] === "number" ? lerp(v, b[i], t) : t < 0.5 ? v : b[i]));
  return t < 0.5 ? a : b;
}
function lerpPose(A, B, t) {
  const o = {};
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    if (k === "ik") {
      o.ik = {};
      for (const l of new Set([...Object.keys(A.ik || {}), ...Object.keys(B.ik || {})])) {
        const a = A.ik?.[l], b = B.ik?.[l];
        if (!a || !b) { o.ik[l] = t < 0.5 ? a : b; if (!o.ik[l]) delete o.ik[l]; continue; }
        o.ik[l] = { to: lerpVal(a.to, b.to, t), pole: lerpVal(a.pole, b.pole, t), end: a.end && b.end ? lerpVal(a.end, b.end, t) : a.end || b.end };
      }
    } else if (k === "fx") {
      o.fx = {};
      for (const f of new Set([...Object.keys(A.fx || {}), ...Object.keys(B.fx || {})])) o.fx[f] = lerpVal(A.fx?.[f] ?? B.fx?.[f], B.fx?.[f] ?? A.fx?.[f], t);
    } else o[k] = lerpVal(A[k], B[k], t);
  }
  return o;
}
function compile(ex) {
  const keys = [];
  let cur = mergePose({}, ex.base || {});
  let pin = ex.pin || null;
  let load = 0;
  for (const k of ex.keys) {
    cur = mergePose(cur, k.pose || {});
    if (k.pin !== undefined) pin = k.pin;
    if (k.load != null) load = k.load;
    keys.push({ ...k, resolved: cur, pinR: pin, loadR: load, hold: !k.pose });
  }
  const intro = ex.intro || 0;
  const loopDur = keys.slice(intro).reduce((s, k) => s + k.dur, 0);
  const introDur = keys.slice(0, intro).reduce((s, k) => s + k.dur, 0);
  return { keys, intro, loopDur, introDur };
}
// state at time t (seconds since start). Returns { pose, pins:[pinA,pinB,w], load, key, remain, rep }
function sample(C, t) {
  const { keys, intro, loopDur, introDur } = C;
  let i, local, rep = 0;
  if (t < introDur) {
    let acc = 0;
    for (i = 0; i < intro; i++) { if (t < acc + keys[i].dur) break; acc += keys[i].dur; }
    local = t - acc;
  } else {
    const tt = t - introDur;
    rep = Math.floor(tt / loopDur);
    let r = tt - rep * loopDur, acc = 0;
    for (i = intro; i < keys.length; i++) { if (r < acc + keys[i].dur) break; acc += keys[i].dur; }
    if (i >= keys.length) i = keys.length - 1;
    local = r - acc;
  }
  const k = keys[i];
  const prev = i === 0 ? keys[0] : i === intro && t >= introDur ? keys[keys.length - 1] : keys[i - 1];
  const u = k.dur > 0 ? local / k.dur : 1;
  const w = k.linear ? clamp(u, 0, 1) : ease(u);
  return {
    pose: lerpPose(prev.resolved, k.resolved, w),
    pinA: prev.pinR, pinB: k.pinR, w,
    load: lerp(prev.loadR, k.loadR, w),
    key: k, index: i, remain: Math.max(0, k.dur - local), rep, local,
  };
}

// ───────────────────────────────────────────────────────── CSS for the card
const CSS = `
.xd{--xd-ease:cubic-bezier(.32,.72,0,1);font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Noto Sans SC",sans-serif;color:var(--xd-text)}
.xd-card{position:relative;background:var(--xd-card);border-radius:14px;overflow:hidden;box-shadow:var(--xd-lift);aspect-ratio:var(--xd-aspect,4/3);touch-action:pan-y;cursor:grab;outline:none}
.xd-card:focus-visible{outline:1px solid var(--xd-muted);outline-offset:6px}
.xd-card canvas{position:absolute;inset:0;width:100%!important;height:100%!important;display:block}
.xd-corner{position:absolute;font:500 11px/1.35 ui-monospace,"SF Mono",Menlo,Consolas,monospace;letter-spacing:.04em;color:var(--xd-muted);pointer-events:none;max-width:58%}
.xd-tl{top:12px;left:14px}.xd-tr{top:12px;right:14px;text-align:right;color:var(--xd-strong);font-family:inherit;font-size:13px;font-weight:600;letter-spacing:0}
.xd-bl{bottom:11px;left:14px}.xd-br{bottom:11px;right:14px;text-align:right;color:var(--xd-strong);font-variant-numeric:tabular-nums}
.xd-tr small{display:block;font:500 10.5px/1.4 ui-monospace,"SF Mono",Menlo,monospace;color:var(--xd-muted);letter-spacing:.03em;margin-top:2px}
.xd-bar{position:absolute;left:14px;right:14px;bottom:30px;height:2px;background:var(--xd-faint);border-radius:2px;pointer-events:none}
.xd-bar i{position:absolute;left:0;top:0;bottom:0;background:var(--xd-strong);border-radius:2px;width:0}
.xd-legend{display:flex;gap:16px;flex-wrap:wrap;margin:12px 2px 0;font-size:12px;color:var(--xd-muted)}
.xd-legend span{display:inline-flex;align-items:center;gap:6px}
.xd-legend b{display:inline-block;width:14px;height:3px;border-radius:2px;background:var(--xd-accent)}
.xd-legend b.m{background:var(--xd-mid);height:1px}
.xd-caption{margin:10px 2px 0;font-size:13px;line-height:1.6;color:var(--xd-text)}
.xd-caption strong{color:var(--xd-strong);font-weight:600}
.xd-cues{margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.65;color:var(--xd-text)}
@media (max-width:480px){.xd-corner{font-size:10px}.xd-tr{font-size:12px}}
`;
function themeVars(theme, accent) {
  const T = THEMES[theme];
  return `--xd-card:${T.card};--xd-text:${T.text};--xd-strong:${T.strong};--xd-muted:${T.muted};--xd-faint:${T.faint};--xd-mid:${T.mid};--xd-accent:${accent || T.lit};--xd-lift:${theme === "dark" ? "inset 0 1px 0 0 #ffffff0a,0 0 0 1px #00000026,0 12px 12px -6px #00000014" : "inset 0 1px 0 0 #fff,0 0 0 1px #0000000f,0 3px 3px -1.5px #0000000a,0 12px 12px -6px #0000000a"}`;
}
let cssDone = false;
function injectCSS() {
  if (cssDone || typeof document === "undefined") return;
  const s = document.createElement("style"); s.textContent = CSS; document.head.appendChild(s); cssDone = true;
}

// ───────────────────────────────────────────────────────── mount
/**
 * Mount an animated demo into `container`.
 * @param {HTMLElement} container
 * @param {string|object} exerciseId  id, app chip label, or an exercise object imported from src/exercises/NN-*.js
 * @param {object} [opts]
 *   theme: "light" | "dark"           (default "light")
 *   accent: CSS colour for the tendon (default: the theme's lit ink, black / white)
 *   chrome: true                       Fig / title / hint / readout corners and the caption below
 *   caption: true                      dose, tempo and cues under the card
 *   autoplay: true, speed: 1, aspect: "4/3"
 *   figNumber: number                  shown as "Fig 07" (default: index in EXERCISES + 1)
 *   onRep(n), onPhase(label, index)    callbacks
 */
export function mountExerciseDemo(container, exerciseId, opts = {}) {
  injectCSS();
  const o = { theme: "light", chrome: true, caption: true, autoplay: true, speed: 1, aspect: "4/3", ...opts };
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const wrap = document.createElement("div");
  wrap.className = "xd";
  const card = document.createElement("div");
  card.className = "xd-card"; card.tabIndex = 0; card.setAttribute("role", "img");
  wrap.appendChild(card);
  container.appendChild(wrap);
  const corner = (cls) => { const d = document.createElement("div"); d.className = "xd-corner " + cls; card.appendChild(d); return d; };
  const cTL = corner("xd-tl"), cTR = corner("xd-tr"), cBL = corner("xd-bl"), cBR = corner("xd-br");
  const bar = document.createElement("div"); bar.className = "xd-bar"; bar.innerHTML = "<i></i>"; card.appendChild(bar);
  const barI = bar.firstChild;
  const below = document.createElement("div"); wrap.appendChild(below);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: !!o.preserveDrawingBuffer });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  card.insertBefore(renderer.domElement, card.firstChild);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  let S = null; // per-exercise state
  let theme = o.theme;
  let az = 0, el = 28, azT = 0, elT = 28, zoom = 1;
  let playing = o.autoplay && !reduce, clock = 0, frame = 0, last = 0, visible = true, dragging = null;

  function build(id) {
    if (S) disposeScene();
    const ex = getExercise(id);
    if (!ex) throw new Error("Unknown exercise: " + id);
    const M = makeMaterials(theme, o.accent);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(M.T.card);
    const rig = buildRig(M);
    scene.add(rig.root);
    const ctx = { M, rig, items: {}, fx: {}, readings: {} };
    const world = new THREE.Group(); scene.add(world);
    const dyn = [];
    for (const it of ex.scene || []) {
      const make = ITEMS[it.type] || DYNAMIC[it.type];
      const built = ITEMS[it.type] ? ITEMS[it.type](ctx, it) : DYNAMIC[it.type](ctx, it);
      if (it.name) ctx.items[it.name] = built;
      if (built.group) world.add(built.group);
      if (built.update) dyn.push(built);
      void make;
    }
    const tendons = buildTendons(ctx, ex.tendons || []);
    scene.add(tendons.group);
    const C = compile(ex);
    S = { ex, M, scene, rig, ctx, world, dyn, tendons, C, platform: null, shadow: null, bounds: null };
    // sample the loop once for framing and the platform size
    const box = new THREE.Box3();
    const pts = [];
    const total = C.introDur + C.loopDur;
    const q = new THREE.Vector3();
    for (let i = 0; i <= 40; i++) {
      pose((i / 40) * total, true);
      rig.root.updateMatrixWorld(true);
      rig.root.traverse((n) => {
        if (!n.isMesh || n.material.side === THREE.BackSide) return;
        if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
        const bb = n.geometry.boundingBox;
        for (let c = 0; c < 8; c++) {
          q.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(n.matrixWorld);
          if (i % 2 === 0 || c === 0) pts.push(q.clone());
          box.expandByPoint(q);
        }
      });
    }
    // optional camera focus: the average position of one joint over the loop
    let focus = null;
    if (ex.camera?.focus) {
      focus = new THREE.Vector3(); let k = 0;
      for (let i = 0; i <= 24; i++) { pose((i / 24) * total, true); rig.root.updateMatrixWorld(true); focus.add(rig.J[ex.camera.focus].getWorldPosition(new THREE.Vector3())); k++; }
      focus.multiplyScalar(1 / k);
    }
    world.updateMatrixWorld(true);
    world.traverse((n) => {
      if (!n.isMesh || n.material.side === THREE.BackSide || !n.geometry.attributes.position) return;
      if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
      const bb = n.geometry.boundingBox;
      if (bb.isEmpty()) return;
      for (let c = 0; c < 8; c++) { q.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(n.matrixWorld); pts.push(q.clone()); box.expandByPoint(q); }
    });
    const pw = Math.max(1.1, box.max.x - box.min.x + 0.3), pd = Math.max(0.8, box.max.z - box.min.z + 0.3);
    const plat = ITEMS.platform(M, { w: pw, d: pd });
    plat.group.position.set((box.max.x + box.min.x) / 2, 0, (box.max.z + box.min.z) / 2);
    scene.add(plat.group);
    // halo under the plate and a soft contact shadow that follows the body
    const haloTex = radialTexture();
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(pw * 1.25, pd * 1.35), new THREE.MeshBasicMaterial({ map: haloTex, color: new THREE.Color(M.T.halo), transparent: true, opacity: M.T.haloOpacity * 0.7, depthWrite: false }));
    halo.rotation.x = -Math.PI / 2; halo.position.set(plat.group.position.x, -0.09, plat.group.position.z);
    scene.add(halo);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: haloTex, color: new THREE.Color(M.T.halo), transparent: true, opacity: theme === "dark" ? 0.55 : 0.22, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.0012; shadow.renderOrder = 1;
    scene.add(shadow);
    S.shadow = shadow;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, -0.075]) pts.push(new THREE.Vector3(plat.group.position.x + sx * pw / 2, y, plat.group.position.z + sz * pd / 2));
    box.min.y = Math.min(box.min.y, -0.075);
    S.bounds = box; S.points = pts; S.focus = focus;
    az = azT = ex.camera?.az ?? 35; el = elT = ex.camera?.el ?? 28; zoom = ex.camera?.zoom ?? 1;
    tendons.resetRest();
    clock = 0;
    lastKey = -1; lastRep = 0;
    // caption + corners
    const n = o.figNumber ?? ex.number ?? EXERCISES.findIndex((e) => e.id === ex.id) + 1;
    if (o.chrome) {
      cTL.textContent = "Fig " + String(n).padStart(2, "0");
      cTR.innerHTML = `${ex.label}<small>${ex.en}</small>`;
      cBL.textContent = reduce ? "Drag to rotate · reduced motion" : "Drag to rotate · tap to pause";
    } else { for (const c of [cTL, cTR, cBL, cBR]) c.style.display = "none"; bar.style.display = "none"; }
    card.setAttribute("aria-label", `${ex.label}: ${ex.summary}`);
    below.innerHTML = o.caption ? `
      <div class="xd-legend"><span><b></b>${ex.highlight}</span><span><b class="m"></b>Equipment / body</span></div>
      <p class="xd-caption"><strong>Dose</strong> ${ex.dose}&emsp;<strong>Tempo</strong> ${ex.tempo}<br>${ex.summary}</p>
      <ul class="xd-cues">${ex.cues.map((c) => `<li>${c}</li>`).join("")}</ul>` : "";
    resize();
    if (reduce) clock = ex.stillAt ?? C.introDur + C.loopDur * 0.5;
    renderOnce();
  }
  let lastKey = -1, lastRep = 0;

  function pinCorrection(pin) {
    if (!pin) return null;
    const w = worldPoint(S.rig, [pin.joint, pin.off || [0, 0, 0]]);
    return new THREE.Vector3(...pin.at).sub(w);
  }
  function pose(t, silent = false) {
    const st = sample(S.C, t);
    const { rig } = S;
    applyPose(rig, st.pose);
    rig.root.updateMatrixWorld(true);
    const cA = pinCorrection(st.pinA), cB = pinCorrection(st.pinB);
    if (cA || cB) {
      const c = (cA || cB).clone().lerp(cB || cA, st.w);
      rig.root.position.add(c);
      rig.root.updateMatrixWorld(true);
    }
    const angles = {};
    for (const [limb, spec] of Object.entries(st.pose.ik || {})) {
      if (!spec || !spec.to) continue;
      angles[limb] = solveIK(rig, limb, spec.to, spec.pole || [0, 0, 1], spec.end);
    }
    rig.root.updateMatrixWorld(true);
    S.ctx.fx = st.pose.fx || {};
    if (!silent) {
      for (const d of S.dyn) d.update(S.ctx);
      S.ctx.angles = angles;
    }
    return { st, angles };
  }

  function readout(st, angles, strain) {
    const ex = S.ex;
    const r = ex.readout;
    let val = "";
    if (r && r.fmt) val = " · " + r.fmt(st.pose, S.ctx, angles);
    else if (r) {
      let deg;
      if (r.ik) deg = angles[r.ik];
      if (deg == null && r.key) { const v = st.pose[r.key]; deg = (Array.isArray(v) ? v[r.i || 0] : v) ?? 0; }
      if (r.measure) deg = r.measure(S.rig, st.pose, S.ctx);
      if (deg != null) val = ` · ${r.label} ${Math.round(deg)}${r.unit ?? "°"}`;
    }
    const reps = ex.reps;
    const rep = Math.min(st.rep + 1, reps);
    const isHold = st.key.holdTimer;
    const time = isHold ? `${Math.ceil(st.remain)}s` : `${st.remain.toFixed(1)}s`;
    void strain;
    return `${st.key.label} ${time} · ${rep}/${reps}${val}`;
  }

  function frameCamera() {
    const dir = new THREE.Vector3(Math.sin(az * D2R) * Math.cos(el * D2R), Math.sin(el * D2R), Math.cos(az * D2R) * Math.cos(el * D2R));
    const b = S.bounds; const c = b.getCenter(new THREE.Vector3());
    camera.position.copy(c).addScaledVector(dir, 20);
    camera.up.set(0, 1, 0);
    camera.lookAt(c);
    camera.updateMatrixWorld(true);
    // project the bounds into view space and fit with room for the card corners
    const inv = camera.matrixWorldInverse;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const e = inv.elements, P = S.points;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      const px = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12], py = e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13];
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
    }
    const W = card.clientWidth || 640, H = card.clientHeight || 480;
    const aspect = W / H;
    const pad = o.chrome ? 48 : 12;   // room for the corner text, when it shows
    const padTop = pad / H, padBot = pad / H;
    let w = (x1 - x0) / 0.9, h = (y1 - y0) / (1 - padTop - padBot - 0.02);
    if (w / h > aspect) h = w / aspect; else w = h * aspect;
    w /= zoom; h /= zoom;
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 - h * (padBot - padTop) / 2;
    if (S.focus && zoom > 1) {
      // move toward the focus point, but never so far that the drawing leaves the card
      const f = S.focus.clone().applyMatrix4(inv);
      cx = clamp(f.x, x0 + w / 2 - 0.05, x1 - w / 2 + 0.05);
      cy = clamp(f.y, y0 + w * 0 + h / 2 - 0.08, y1 - h / 2 + 0.08);
      if (x1 - x0 < w) cx = (x0 + x1) / 2 * 0.5 + f.x * 0.5;
      if (y1 - y0 < h) cy = (y0 + y1) / 2 * 0.5 + f.y * 0.5;
    }
    camera.left = cx - w / 2; camera.right = cx + w / 2; camera.top = cy + h / 2; camera.bottom = cy - h / 2;
    camera.near = 0.01; camera.far = 60;
    camera.updateProjectionMatrix();
  }

  function renderOnce() {
    if (!S) return;
    const { st, angles } = pose(clock);
    const strain = S.tendons.update(st.load);
    // contact shadow under the body
    const bb = new THREE.Box3();
    S.rig.root.traverse((n) => { if (n.isMesh && n.geometry.boundingBox && !n.geometry.boundingBox.isEmpty()) bb.union(n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld)); });
    S.shadow.position.x = (bb.min.x + bb.max.x) / 2; S.shadow.position.z = (bb.min.z + bb.max.z) / 2;
    S.shadow.scale.set(Math.max(0.2, bb.max.x - bb.min.x) * 1.15, Math.max(0.2, bb.max.z - bb.min.z) * 1.15, 1);
    S.shadow.material.opacity = (theme === "dark" ? 0.55 : 0.22) * clamp(1 - (bb.min.y - 0.02) / 0.6, 0.25, 1);
    frameCamera();
    renderer.render(S.scene, camera);
    if (o.chrome) {
      cBR.textContent = readout(st, angles, strain);
      const total = S.C.loopDur;
      const inLoop = clock >= S.C.introDur;
      const f = inLoop ? ((clock - S.C.introDur) % total) / total : 0;
      barI.style.width = (f * 100).toFixed(2) + "%";
    }
    if (st.index !== lastKey) { lastKey = st.index; o.onPhase && o.onPhase(st.key.label, st.index); }
    if (st.rep !== lastRep) { lastRep = st.rep; o.onRep && o.onRep(st.rep); }
  }

  function tick(now) {
    const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
    last = now;
    if (playing) clock += dt * o.speed;
    const k = 1 - Math.exp(-dt / 0.22);
    az += (azT - az) * k; el += (elT - el) * k;
    renderOnce();
    const moving = playing || Math.abs(azT - az) > 0.01 || Math.abs(elT - el) > 0.01;
    frame = visible && moving ? requestAnimationFrame(tick) : 0;
  }
  function run() { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } }

  function resize() {
    card.style.setProperty("--xd-aspect", o.aspect);
    const W = card.clientWidth || 640, H = card.clientHeight || 480;
    renderer.setSize(W, H, false);
    if (S) S.M.res.set(W, H);
  }
  function applyTheme() { wrap.setAttribute("style", themeVars(theme, o.accent)); }
  applyTheme();

  // pointer: drag orbits, tap toggles play
  card.addEventListener("pointerdown", (e) => { dragging = { x: e.clientX, y: e.clientY, az: azT, el: elT, moved: false }; card.setPointerCapture(e.pointerId); card.style.cursor = "grabbing"; });
  card.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) dragging.moved = true;
    azT = dragging.az - dx * 0.4; elT = clamp(dragging.el + dy * 0.25, 5, 70);
    run();
  });
  const end = (e) => { if (!dragging) return; if (!dragging.moved) toggle(); dragging = null; card.style.cursor = ""; try { card.releasePointerCapture(e.pointerId); } catch {} };
  card.addEventListener("pointerup", end); card.addEventListener("pointercancel", end);
  card.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") azT -= e.shiftKey ? 45 : 15;
    else if (e.key === "ArrowRight") azT += e.shiftKey ? 45 : 15;
    else if (e.key === "ArrowUp") elT = clamp(elT + 8, 5, 70);
    else if (e.key === "ArrowDown") elT = clamp(elT - 8, 5, 70);
    else if (e.key === " " || e.key === "Enter") toggle();
    else if (e.key === "Home") { azT = S.ex.camera?.az ?? 35; elT = S.ex.camera?.el ?? 28; }
    else return;
    e.preventDefault(); run();
  });
  function toggle() { if (reduce) return; playing = !playing; run(); }

  const ro = new ResizeObserver(() => { resize(); if (!frame) renderOnce(); });
  ro.observe(card);
  const io = new IntersectionObserver((en) => { visible = en[en.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" });
  io.observe(card);

  function disposeScene() {
    S.scene.traverse((n) => { n.geometry && n.geometry.dispose(); if (n.material) [].concat(n.material).forEach((m) => m.dispose()); });
    S = null;
  }

  build(exerciseId);
  run();

  return {
    get exercise() { return S?.ex; },
    setExercise(id) { build(id); run(); },
    play() { if (!reduce) { playing = true; run(); } },
    pause() { playing = false; },
    restart() { clock = 0; lastRep = 0; run(); },
    seek(t) { clock = t; renderOnce(); },
    setTheme(t) { theme = t; applyTheme(); build(S.ex); run(); },
    setSpeed(s) { o.speed = s; },
    get duration() { return S ? { intro: S.C.introDur, loop: S.C.loopDur } : null; },
    get canvas() { return renderer.domElement; },
    get _state() { return S; },
    // forceContextLoss frees the WebGL context now rather than at GC: a sheet that is opened
    // and closed many times would otherwise run into the browser's ~16-context cap.
    dispose() { if (!S) return; cancelAnimationFrame(frame); frame = 0; ro.disconnect(); io.disconnect(); disposeScene(); renderer.dispose(); renderer.forceContextLoss(); wrap.remove(); },
  };
}

let _radial = null;
function radialTexture() {
  if (_radial) return _radial;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.45, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _radial = new THREE.CanvasTexture(c);
  return _radial;
}

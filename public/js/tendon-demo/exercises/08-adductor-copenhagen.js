// 08 · Adductor (groin) · Copenhagen plank
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { adductor } from "./_shared.js";

export default {
  number: 8,
  id: "adductor-copenhagen",
  label: "Adductor (groin) · Copenhagen plank",
  aliases: ["t_adductor", "Adductor · Copenhagen"],
  en: "Copenhagen side plank",
  highlight: "Adductor longus tendon (top leg)",
  summary: "Lie on your side propped on a forearm, the inside of the top ankle on a bench, and lift your pelvis into a straight line. The top leg's adductors hold up your whole body, which makes this an effective way to lower groin injury risk.",
  dose: "3 × 15 s holds (progress to 30 s); or 3 × 6–10 lifts",
  tempo: "Up 1.5 s · hold 15 s · down 1.5 s",
  reps: 3,
  cues: ["Elbow right under the shoulder, forearm flat on the floor", "Top leg straight, inside of the ankle pressing on the bench", "Bottom leg off the floor, rising toward the underside of the bench", "Head, trunk and legs in a line; don't let the pelvis roll back", "Too hard? Put the inside of the knee on the bench instead (short lever)"],
  camera: { az: 12, el: 22 },
  scene: [
    { type: "mat", pos: [-0.2, 0, 0.06], w: 1.9, d: 0.6 },
    { type: "bench", pos: [0.86, 0, 0.0], w: 0.36, d: 0.9, h: 0.41 },
  ],
  tendons: [adductor("L")],
  readout: { label: "Pelvis height", unit: " cm", measure: (rig) => { const p = rig.J.root.getWorldPosition(new (rig.J.root.position.constructor)()); return Math.max(0, (p.y - 0.15) * 100); } },
  pin: { joint: "elR", at: [-0.62, 0.05, 0.0] },
  base: { r: [0, 0, 80], p: [0, 0.5, 0], shR: [0, 82, 0], elbowR: 90, proR: 60, shL: [0, 5, 0], elbowL: 8, hipR: [0, 0, 0], hipL: [0, 0, 0], neck: [0, 6, 0], ik: { legL: { to: [0.86, 0.45, 0.0], pole: [0, 0, 1] } } },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.2, pose: { r: [0, 0, 63], spine: [0, -6, 0], hipR: [8, 6, 0], kneeR: 20 }, load: 0.1 },
    { label: "Lift up", dur: 1.5, pose: { r: [0, 0, 84], spine: [0, 4, 0], hipR: [0, -14, 0], kneeR: 0 }, load: 0.9 },
    { label: "Hold", dur: 15, holdTimer: true, load: 1 },
    { label: "Lower", dur: 1.5, pose: { r: [0, 0, 63], spine: [0, -6, 0], hipR: [8, 6, 0], kneeR: 20 }, load: 0.3 },
    { label: "Rest", dur: 2.5, load: 0 },
  ],
};

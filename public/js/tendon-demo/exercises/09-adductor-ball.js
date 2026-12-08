// 09 · Adductor (groin) · Ball squeeze
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { SUPINE, BACK_PIN, ARMS_ON_MAT, adductor } from "./_shared.js";

export default {
  number: 9,
  id: "adductor-ball",
  label: "Adductor (groin) · Ball squeeze",
  aliases: ["t_adductor_squeeze", "Adductor · Ball Squeeze"],
  en: "Supine ball squeeze",
  highlight: "Adductor longus tendons (both)",
  summary: "Lie on your back, knees bent, a soft ball between the knees; squeeze hard and hold 5 s. A low-risk adductor isometric; how flat the ball gets shows how hard you're squeezing.",
  dose: "3 × 10 reps × 5 s; in season it doubles as a daily check",
  tempo: "Squeeze 1 s · hold 5 s · release 1 s",
  reps: 10,
  cues: ["On your back, knees bent about 90°, feet flat and hip-width apart", "Ball between the knees", "Squeeze the knees together for 5 s, abs braced", "The groin should only feel effort, never sharp pain"],
  camera: { az: 78, el: 24, zoom: 1.5, focus: "knL" },
  scene: [
    { type: "mat", pos: [0, 0, 0.0], w: 0.62, d: 1.7 },
    { type: "ball", between: ["knL", "knR"], off: [0, 0.03, 0.0] },
  ],
  tendons: [adductor("L"), adductor("R")],
  readout: { label: "Squeeze", unit: "%", measure: (rig, pose, ctx) => ctx.readings.squeeze || 0 },
  pin: BACK_PIN,
  base: { ...SUPINE, ik: { ...ARMS_ON_MAT, legL: { to: [0.16, 0.083, 0.42], pole: [0.07, 1, 0], end: [0, 0, 0] }, legR: { to: [-0.16, 0.083, 0.42], pole: [-0.07, 1, 0], end: [0, 0, 0] } } },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0 },
    { label: "Squeeze", dur: 1.0, pose: { ik: { legL: { to: [0.16, 0.083, 0.42], pole: [0.0, 1, 0], end: [0, 0, 0] }, legR: { to: [-0.16, 0.083, 0.42], pole: [-0.0, 1, 0], end: [0, 0, 0] } } }, load: 0.8 },
    { label: "Hold", dur: 5, holdTimer: true, load: 1 },
    { label: "Relax", dur: 1.0, pose: { ik: { legL: { to: [0.16, 0.083, 0.42], pole: [0.07, 1, 0], end: [0, 0, 0] }, legR: { to: [-0.16, 0.083, 0.42], pole: [-0.07, 1, 0], end: [0, 0, 0] } } }, load: 0.1 },
    { label: "Pause", dur: 2.0, load: 0 },
  ],
};

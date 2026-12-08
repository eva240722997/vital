// 10 · Glute med (outer hip) · Side-plank abduction
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { gluteMed } from "./_shared.js";

export default {
  number: 10,
  id: "gmed-sideplank-abduction",
  label: "Glute med (outer hip) · Side-plank abduction",
  aliases: ["t_glutemed", "Glute Med · Side-Plank Lift"],
  en: "Side plank with top-leg abduction",
  highlight: "Glute med tendon (top leg)",
  summary: "Hold a forearm side plank and slowly raise and lower the straight top leg. Glute med has to hold up the pelvis and lift the leg at the same time: one of the highest-load outer-hip exercises.",
  dose: "3 × 8–12 reps (each side)",
  tempo: "Up 2 s · hold 1 s · down 2.5 s",
  reps: 10,
  cues: ["Elbow right under the shoulder, side of the body in a line", "Top leg straight, toes pointing forward, not turned to the ceiling", "Lifting to about 30–40° is enough; don't let the pelvis roll back", "Too hard? Put the bottom knee on the floor"],
  camera: { az: 12, el: 20 },
  scene: [{ type: "mat", pos: [0.0, 0, 0.05], w: 2.0, d: 0.6 }],
  tendons: gluteMed("L"),
  readout: { label: "Abduction", key: "hipL", i: 1 },
  pin: { joint: "elR", at: [-0.66, 0.05, 0.0] },
  base: { r: [0, 0, 74], p: [0, 0.5, 0], shR: [0, 76, 0], elbowR: 90, proR: 60, shL: [0, 4, 0], elbowL: 70, wristL: [10, 0], neck: [0, 8, 0], hipL: [0, 2, 0], hipR: [0, 0, 0] },
  intro: 2,
  keys: [
    { label: "Set up", dur: 1.0, pose: { r: [0, 0, 60], spine: [0, -16, 0] }, load: 0 },
    { label: "Up into side plank", dur: 1.4, pose: { r: [0, 0, 74], spine: [0, 0, 0] }, load: 0.5 },
    { label: "Lift", dur: 2.0, pose: { hipL: [0, 48, 0] }, load: 1 },
    { label: "Hold at top", dur: 1.0, load: 1 },
    { label: "Lower", dur: 2.5, pose: { hipL: [0, 2, 0] }, load: 0.6, linear: true },
    { label: "Tap", dur: 0.5, load: 0.5 },
  ],
};

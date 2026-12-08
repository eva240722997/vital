// 06 · Hamstring · Long-lever bridge
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { SUPINE, BACK_PIN, ARMS_ON_MAT, hamstring } from "./_shared.js";

export default {
  number: 6,
  id: "hamstring-long-bridge",
  label: "Hamstring · Long-lever bridge",
  aliases: ["t_hamstring", "Hamstring · Long-Lever Bridge"],
  en: "Long-lever bridge, heels on a step",
  highlight: "Proximal hamstring tendons (both)",
  summary: "Lie on your back, heels on a low step far from you, knees nearly straight, then lift your hips. The longer the lever, the harder the hamstrings work, without overstretching the proximal tendon.",
  dose: "3 × 8–12 reps; progress to single-leg",
  tempo: "Up 2 s · hold 2 s · down 3 s",
  reps: 10,
  cues: ["Heels on a step about 15 cm high; the farther from your hips, the harder", "Knees slightly bent, about 15–30°, toes up", "Press the heels down and lift until shoulders, hips and knees are in a line", "Don't over-arch your lower back; when it gets easy, go single-leg"],
  camera: { az: 74, el: 22 },
  scene: [
    { type: "mat", pos: [0, 0, 0.1], w: 0.62, d: 1.9 },
    { type: "step", pos: [0, 0, 0.84], w: 0.5, d: 0.26, h: 0.15 },
  ],
  tendons: [hamstring("L"), hamstring("R")],
  readout: { label: "Hip lift", measure: (rig, pose) => -(pose.r[0] + 90) },
  pin: BACK_PIN,
  base: { ...SUPINE, ik: { ...ARMS_ON_MAT, legL: { to: [0.1, 0.22, 0.8], pole: [0, 1, 0], end: [-78, 0, 0] }, legR: { to: [-0.1, 0.22, 0.8], pole: [0, 1, 0], end: [-78, 0, 0] } } },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0 },
    { label: "Lift hips", dur: 2.0, pose: { r: [-121, 0, 0], neck: [32] }, load: 0.9 },
    { label: "Hold at top", dur: 2.0, load: 1 },
    { label: "Lower", dur: 3.0, pose: { r: [-90, 0, 0], neck: [6] }, load: 0.6, linear: true },
    { label: "Touch down", dur: 0.8, load: 0.1 },
  ],
};

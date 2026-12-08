// 04 · Patellar · Single-leg extension
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { SEAT, patellar } from "./_shared.js";

export default {
  number: 4,
  id: "patellar-single-ext",
  label: "Patellar · Single-leg extension",
  aliases: ["t_patellar", "Patellar · Single-Leg Ext"],
  en: "Slow heavy single-leg knee extension",
  highlight: "Patellar tendon (left)",
  summary: "Seated single-leg knee extension with an ankle weight: 3 s to straighten, 3 s to lower. Slow, heavy loading gradually builds how much load the patellar tendon can take (HSR protocol).",
  dose: "3× a week: 3–4 sets × 15 → 6 reps (add weight gradually over 12 weeks)",
  tempo: "Up 3 s · hold 1 s · down 3 s",
  reps: 8,
  cues: ["Sit tall, hands on both sides of the bench; keep your hips on the seat", "Take 3 s to straighten the knee, hold 1 s at the top", "Take another 3 s to lower; don't let the weight drop", "Pain during training ≤ 3–4/10, and no worse the next morning"],
  camera: { az: 66, el: 16 },
  scene: [
    { type: "bench", pos: [0, 0, -0.4], w: 0.4, d: 1.1, h: 0.45 },
    { type: "cuff", joint: "knL", off: [0, -0.355, 0], r: 0.048, h: 0.06 },
  ],
  tendons: [patellar("L")],
  readout: { label: "Knee", key: "kneeL" },
  base: { ...SEAT(), ik: { armL: { to: [0.23, 0.5, -0.2], pole: [1, 0, -1] }, armR: { to: [-0.23, 0.5, -0.2], pole: [-1, 0, -1] } } },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0.2 },
    { label: "Extend", dur: 3.0, pose: { kneeL: 2, ankleL: 8 }, load: 0.8, linear: true },
    { label: "Hold at top", dur: 1.0, load: 1 },
    { label: "Lower", dur: 3.0, pose: { kneeL: 95, ankleL: 0 }, load: 0.9, linear: true },
    { label: "Bottom", dur: 0.8, load: 0.2 },
  ],
};

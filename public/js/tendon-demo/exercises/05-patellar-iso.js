// 05 · Patellar · Isometric knee extension
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { SEAT, patellar } from "./_shared.js";

export default {
  number: 5,
  id: "patellar-iso",
  label: "Patellar · Isometric knee extension",
  aliases: ["t_patellar_seat", "Patellar · Knee-Ext Hold"],
  en: "Isometric knee extension at 60°",
  highlight: "Patellar tendon (left)",
  summary: "With the knee bent to about 60°, push forward against a fixed strap and hold still. Isometrics usually ease patellar tendon pain right after the session; good for match days or when pain is high.",
  dose: "5 × 45 s (about 70% of max effort), rest 2 min between sets",
  tempo: "Hold 45 s",
  reps: 5,
  cues: ["One end of the strap around the bench leg, the other around your ankle", "Bend the knee to about 60° and push forward into the strap; the leg doesn't move", "Push at about 70% effort; keep breathing", "Pain should ease within the 45 s; if it gets worse, push less hard"],
  camera: { az: 58, el: 18 },
  scene: [
    { type: "bench", pos: [0, 0, -0.4], w: 0.4, d: 1.1, h: 0.45 },
    { type: "cuff", joint: "knL", off: [0, -0.355, 0], r: 0.048, h: 0.06 },
    { type: "cord", a: [0.14, 0.12, 0.07], b: ["knL", [0, -0.355, -0.06]], r: 0.009, tone: "mid" },
  ],
  tendons: [patellar("L")],
  readout: { label: "Knee", key: "kneeL" },
  base: { ...SEAT(), ik: { armL: { to: [0.23, 0.5, -0.2], pole: [1, 0, -1] }, armR: { to: [-0.23, 0.5, -0.2], pole: [-1, 0, -1] } } },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: { kneeL: 88 }, load: 0 },
    { label: "Extend to 60°", dur: 1.5, pose: { kneeL: 60 }, load: 0.6 },
    { label: "Hold", dur: 45, holdTimer: true, load: 1 },
    { label: "Relax", dur: 1.5, pose: { kneeL: 70 }, load: 0.1 },
    { label: "Rest", dur: 2.5, pose: { kneeL: 80 }, load: 0 },
  ],
};

// 14 · Rotator cuff (back of shoulder) · Band external rotation
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, TOE_L_FLOOR, infraspinatus } from "./_shared.js";

export default {
  number: 14,
  id: "rotator-er-band",
  label: "Rotator cuff (back of shoulder) · Band external rotation",
  aliases: ["t_cuff", "Rotator Cuff · Ext Rotation"],
  en: "Banded external rotation, towel roll",
  highlight: "Infraspinatus tendon (left)",
  summary: "Elbow bent 90° at your side, a towel roll under the arm; rotate the forearm outward against a band. Infraspinatus and teres minor drive external rotation, so this is the main strengthening move for the back of the rotator cuff.",
  dose: "3 × 12–15 reps",
  tempo: "Rotate out 2 s · hold 1 s · return 3 s",
  reps: 12,
  cues: ["Band anchored to your right at elbow height", "Left elbow bent 90°, towel roll held under the arm", "Rotate the forearm out about 45–60°; the elbow stays on the towel", "Draw the shoulder blade gently back and down; don't shrug"],
  camera: { az: 128, el: 36, zoom: 1.5, focus: "elL" },
  scene: [
    { type: "post", pos: [-0.62, 0, 0.3], h: 1.2, eyes: [1.1] },
    { type: "roll", joint: "shL", off: [-0.055, -0.21, 0.0], len: 0.13, r: 0.028, rot: [90, 0, 0] },
    { type: "cord", a: [-0.62, 1.1, 0.33], b: ["wrL", [0, -0.06, 0.0]], r: 0.007, tone: "mid" },
  ],
  tendons: [infraspinatus],
  readout: { label: "Ext. rotation", key: "shL", i: 2 },
  pin: TOE_L_FLOOR,
  base: { ...STAND, shL: [0, 10, -50], elbowL: 90, proL: 0 },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0.2 },
    { label: "Rotate out", dur: 2.0, pose: { shL: [0, 10, 75] }, load: 0.9 },
    { label: "Hold", dur: 1.0, load: 1 },
    { label: "Return", dur: 3.0, pose: { shL: [0, 10, -50] }, load: 0.6, linear: true },
    { label: "Start", dur: 0.6, load: 0.2 },
  ],
};

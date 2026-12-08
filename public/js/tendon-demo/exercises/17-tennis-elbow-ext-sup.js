// 17 · Outer elbow (tennis elbow) · Wrist extension + supination
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { SEAT, extensorOrigin, deg } from "./_shared.js";

export default {
  number: 17,
  id: "tennis-elbow-ext-sup",
  label: "Outer elbow (tennis elbow) · Wrist extension + supination",
  aliases: ["t_tennis", "Tennis Elbow · Wrist Ext"],
  en: "Eccentric wrist extension + supination",
  highlight: "Common extensor tendon (left, lateral epicondyle)",
  summary: "Forearm on your thigh, palm down: lift the wrist, take 3 s to lower it (eccentric), then slowly turn the palm up (supination). Both movements load the common extensor tendon at the lateral epicondyle.",
  dose: "3 × 10–15 reps, daily; add weight gradually while the pain stays manageable",
  tempo: "Lift 1 s · lower 3 s · supinate 3 s · return 1.5 s",
  reps: 12,
  cues: ["Sit with the forearm on your thigh, wrist past the knee", "Palm down; use the other hand to help lift the wrist", "With the injured side alone, take 3 s to lower the wrist", "Then, forearm still, take 3 s to turn the palm up (supination)", "Pain ≤ 4/10, and no worse the next day"],
  camera: { az: 70, el: 24, zoom: 2.1, focus: "wrL" },
  scene: [
    { type: "bench", pos: [0, 0, -0.4], w: 0.4, d: 1.1, h: 0.42 },
    { type: "dumbbell", joint: "wrL", off: [0, -0.075, 0], rot: [90, 0, 0], len: 0.1, plate: 0.034 },
  ],
  tendons: [extensorOrigin],
  readout: { fmt: (p) => `Wrist ${deg(p.wristL[0])}° · Pronation ${deg(p.proL)}°` },
  base: {
    ...SEAT(0.495), r: [14, 0, 0], spine: [34], neck: [10], hipL: [76, 4, 0], hipR: [76, 4, 0], kneeL: 76, kneeR: 76, ankleL: -14, ankleR: -14,
    proL: 90, wristL: [0, 0],
    ik: { armL: { to: [0.1, 0.6, 0.27], pole: [0.4, -0.6, -1] }, armR: { to: [-0.12, 0.6, 0.08], pole: [-0.4, -0.6, -1] } },
  },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: { wristL: [-5, 0] }, load: 0.1 },
    { label: "Assisted lift", dur: 1.2, pose: { wristL: [55, 0] }, load: 0.3 },
    { label: "Eccentric lower", dur: 3.0, pose: { wristL: [-50, 0] }, load: 1, linear: true },
    { label: "Back to neutral", dur: 0.8, pose: { wristL: [0, 0] }, load: 0.3 },
    { label: "Supinate", dur: 3.0, pose: { proL: -85 }, load: 0.9, linear: true },
    { label: "Turn palm down", dur: 1.5, pose: { proL: 90 }, load: 0.3 },
  ],
};

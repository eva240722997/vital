// 13 · Biceps (front of shoulder) · Full-can raise
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, TOE_L_FLOOR, bicepsLH } from "./_shared.js";

export default {
  number: 13,
  id: "biceps-fullcan-front",
  label: "Biceps (front of shoulder) · Full-can raise",
  aliases: ["t_biceps", "Biceps · Open-Can Raise"],
  en: "Full-can front raise (thumbs up)",
  highlight: "Long head of biceps tendon (both)",
  summary: "Thumbs up, raise the dumbbells to shoulder height, in front of the shoulders and slightly out. Thumbs up (full can) is less likely than thumbs down to pinch the long head tendon at the front of the shoulder.",
  dose: "3 × 10–15 reps, light weight (1–3 kg)",
  tempo: "Up 2 s · hold 1 s · down 3 s",
  reps: 12,
  cues: ["Thumbs up the whole time, like holding a full can", "Raise the arms in front of you, angled about 20° out", "Stop at shoulder height; don't shrug", "Lower more slowly than you lift"],
  camera: { az: 42, el: 16, zoom: 1.25, focus: "chest" },
  scene: [
    { type: "dumbbell", joint: "wrL", off: [0, -0.075, 0], rot: [90, 0, 0], len: 0.1, plate: 0.035 },
    { type: "dumbbell", joint: "wrR", off: [0, -0.075, 0], rot: [90, 0, 0], len: 0.1, plate: 0.035 },
  ],
  tendons: [bicepsLH("L"), bicepsLH("R")],
  readout: { label: "Raise", key: "shL", i: 0 },
  pin: TOE_L_FLOOR,
  base: { ...STAND, shL: [0, 6, 0, -20], shR: [0, 6, 0, -20], elbowL: 6, elbowR: 6 },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0.1 },
    { label: "Raise", dur: 2.0, pose: { shL: [95, 4, 0, -20], shR: [95, 4, 0, -20] }, load: 0.9 },
    { label: "Hold at top", dur: 1.0, load: 1 },
    { label: "Lower", dur: 3.0, pose: { shL: [0, 6, 0, -20], shR: [0, 6, 0, -20] }, load: 0.6, linear: true },
    { label: "Bottom", dur: 0.6, load: 0.1 },
  ],
};

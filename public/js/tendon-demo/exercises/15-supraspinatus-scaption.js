// 15 · Supraspinatus (top of shoulder) · Scaption
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, TOE_L_FLOOR, supraspinatus } from "./_shared.js";

export default {
  number: 15,
  id: "supraspinatus-scaption",
  label: "Supraspinatus (top of shoulder) · Scaption",
  aliases: ["t_supra", "Supraspinatus · Iso Lateral"],
  en: "Straight-arm raise in the scapular plane",
  highlight: "Supraspinatus tendons (both)",
  summary: "Arms straight, thumbs up, raise to shoulder height in the scapular plane (about 30° in front of your sides). Supraspinatus starts the arm raise, and this plane leaves the most room under the acromion.",
  dose: "3 × 10–15 reps, light weight",
  tempo: "Up 2 s · hold 1 s · down 3 s",
  reps: 12,
  cues: ["Arms straight, thumbs up", "Raise at about 30° in front of your sides (the scapular plane)", "Stop at shoulder height (about 90°)", "Don't shrug or lean back"],
  camera: { az: 148, el: 30, zoom: 1.25, focus: "chest" },
  scene: [
    { type: "dumbbell", joint: "wrL", off: [0, -0.075, 0], rot: [90, 0, 0], len: 0.1, plate: 0.032 },
    { type: "dumbbell", joint: "wrR", off: [0, -0.075, 0], rot: [90, 0, 0], len: 0.1, plate: 0.032 },
  ],
  tendons: [supraspinatus("L"), supraspinatus("R")],
  readout: { label: "Arm raise", key: "shL", i: 0 },
  pin: TOE_L_FLOOR,
  base: { ...STAND, shL: [0, 4, 0, -60], shR: [0, 4, 0, -60], elbowL: 4, elbowR: 4 },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0.1 },
    { label: "Raise", dur: 2.0, pose: { shL: [96, 2, 0, -60], shR: [96, 2, 0, -60] }, load: 0.9 },
    { label: "Hold at top", dur: 1.0, load: 1 },
    { label: "Lower", dur: 3.0, pose: { shL: [0, 4, 0, -60], shR: [0, 4, 0, -60] }, load: 0.6, linear: true },
    { label: "Bottom", dur: 0.6, load: 0.1 },
  ],
};

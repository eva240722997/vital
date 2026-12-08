// 16 · Triceps · Isometric rope hold
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, TOE_L_FLOOR, tricepsDistal } from "./_shared.js";

export default {
  number: 16,
  id: "triceps-iso-rope",
  label: "Triceps · Isometric rope hold",
  aliases: ["t_triceps", "Triceps · Press-Down Hold"],
  en: "Isometric rope pushdown hold",
  highlight: "Distal triceps tendons (both)",
  summary: "Grip the rope on a high pulley, push it down halfway and hold. The isometric loads the triceps tendon while easing pain; how high the weight stack rises shows the load.",
  dose: "5 × 30–45 s (about 70% of max effort)",
  tempo: "Push down 1.5 s · hold 30 s · return 1.5 s",
  reps: 5,
  cues: ["Face the high pulley, upper arms tight to your sides", "Push the rope down until the elbows are bent about 60° and hold", "Forearms still; don't let the upper arms swing forward or back", "Pain should stay level or ease during the hold"],
  camera: { az: 66, el: 16, zoom: 1.3, focus: "elL" },
  scene: [
    { type: "cable", name: "tower", pos: [0, 0, 0.66], h: 2.0, rotY: 180 },
    { type: "rope", tower: "tower" },
  ],
  tendons: [tricepsDistal("L"), tricepsDistal("R")],
  readout: { label: "Elbow", key: "elbowL" },
  pin: TOE_L_FLOOR,
  base: { ...STAND, spine: [8], hipL: [8, 0, 0], hipR: [8, 0, 0], kneeL: 8, kneeR: 8, ankleL: 4, ankleR: 4, shL: [12, 8, 0], shR: [12, 8, 0], elbowL: 115, elbowR: 115, proL: 0, proR: 0, fx: { stack: 0.0 } },
  intro: 1,
  keys: [
    { label: "Grip the rope", dur: 1.0, pose: {}, load: 0.1 },
    { label: "Push down halfway", dur: 1.8, pose: { elbowL: 45, elbowR: 45, fx: { stack: 0.12 } }, load: 0.8 },
    { label: "Hold", dur: 30, holdTimer: true, load: 1 },
    { label: "Return", dur: 1.8, pose: { elbowL: 115, elbowR: 115, fx: { stack: 0.0 } }, load: 0.2 },
    { label: "Rest", dur: 2.5, load: 0 },
  ],
};

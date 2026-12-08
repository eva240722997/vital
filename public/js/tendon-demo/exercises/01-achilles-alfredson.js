// 01 · Achilles · Alfredson heel drop
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, TOE_L_STEP, RAIL_HANDS, achillesL } from "./_shared.js";

export default {
  number: 1,
  id: "achilles-alfredson",
  label: "Achilles · Alfredson heel drop",
  aliases: ["t_achilles", "Achilles · Johnson Raise"],
  en: "Eccentric heel drop on a step",
  highlight: "Achilles tendon (left)",
  summary: "Rise on both feet, then switch to one foot and take 3 s to lower below the step. The Achilles takes load while it lengthens (eccentric): the classic exercise for mid-portion Achilles tendinopathy.",
  dose: "3 × 15 reps, twice a day; one round with the knee straight, one with it bent",
  tempo: "Up 1 s (both feet) · down 3 s (one foot)",
  reps: 15,
  cues: ["Ball of the foot on the edge of the step, heel hanging off", "Rise on both feet, then shift your weight onto the injured side", "On the injured leg alone, take 3 s to lower the heel below the step", "Use the good foot to get back up; the injured side does no pushing up", "Pain ≤ 5/10 is fine to continue; if it's no worse the next day, add weight in a backpack"],
  camera: { az: 100, el: 9, zoom: 1.35, focus: "knL" },
  scene: [
    { type: "step", pos: [0, 0, 0.31], w: 0.66, d: 0.4, h: 0.2 },
    { type: "rail", pos: [0, 0, 0.4], w: 0.84, h: 1.3 },
  ],
  tendons: [achillesL],
  readout: { label: "Ankle", key: "ankleL" },
  pin: TOE_L_STEP(0.2),
  base: { ...STAND, ik: RAIL_HANDS(1.33, 0.38) },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: { ankleL: 0, ankleR: 0 }, load: 0 },
    { label: "Both heels up", dur: 1.2, pose: { ankleL: -40, ankleR: -40 }, load: 0.3 },
    { label: "Shift to left leg", dur: 0.8, pose: { hipR: [22, 0, 0], kneeR: 90, ankleR: -25 }, load: 0.6 },
    { label: "Left leg lowers (eccentric)", dur: 3.0, pose: { ankleL: 26 }, load: 1, linear: true },
    { label: "Right foot back down", dur: 0.9, pose: { hipR: [0, 0, 0], kneeR: 0, ankleR: 26 }, load: 0.15 },
  ],
};

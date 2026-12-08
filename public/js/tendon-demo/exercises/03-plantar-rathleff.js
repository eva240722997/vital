// 03 · Plantar fascia · Rathleff raise
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, TOE_L_STEP, RAIL_HANDS, plantarFasciaL } from "./_shared.js";

export default {
  number: 3,
  id: "plantar-rathleff",
  label: "Plantar fascia · Rathleff raise",
  aliases: ["t_plantar", "Plantar · Toes-Up Raise"],
  en: "High-load heel raise, towel under toes",
  highlight: "Plantar fascia (left)",
  summary: "Put a rolled towel under your toes so they bend up, then do a single-leg heel raise. The raised toes tighten the plantar fascia like a windlass, so the heel raise loads it (Rathleff protocol).",
  dose: "Every other day: 3 sets × 12 reps; as you get stronger, add weight and drop to 8 reps",
  tempo: "Up 3 s · hold 2 s · down 3 s",
  reps: 12,
  cues: ["Rolled towel under the toes so they bend up fully", "Stand on one foot on the step, heel hanging off", "Take 3 s to rise all the way, hold 2 s, then take 3 s to lower all the way", "When it gets easy, add weight in a backpack and drop to 8–10 reps"],
  camera: { az: 104, el: 8, zoom: 1.45, focus: "anL" },
  scene: [
    { type: "step", pos: [0, 0, 0.31], w: 0.66, d: 0.4, h: 0.2 },
    { type: "towel", pos: [0.09, 0.2, 0.2], len: 0.14, r: 0.021 },
    { type: "rail", pos: [0, 0, 0.4], w: 0.84, h: 1.3 },
  ],
  tendons: [plantarFasciaL],
  readout: { label: "Ankle", key: "ankleL" },
  pin: TOE_L_STEP(0.2),
  base: { ...STAND, toeL: 0, ik: RAIL_HANDS(1.33, 0.38) },
  intro: 2,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0 },
    { label: "Lift right foot", dur: 1.0, pose: { hipR: [22, 0, 0], kneeR: 90, ankleR: -20, toeL: 34 }, load: 0.3 },
    { label: "Rise", dur: 3.0, pose: { ankleL: -40, toeL: 62 }, load: 0.9, linear: true },
    { label: "Hold at top", dur: 2.0, load: 1 },
    { label: "Lower", dur: 3.0, pose: { ankleL: 24, toeL: 30 }, load: 0.9, linear: true },
    { label: "Bottom", dur: 0.6, load: 0.4 },
  ],
};

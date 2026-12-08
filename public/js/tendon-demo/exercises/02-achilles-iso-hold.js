// 02 · Achilles · Isometric calf hold
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, TOE_L_FLOOR, RAIL_HANDS, achillesL } from "./_shared.js";

export default {
  number: 2,
  id: "achilles-iso-hold",
  label: "Achilles · Isometric calf hold",
  aliases: ["t_achilles_hold", "Achilles · Calf-Raise Hold"],
  en: "Single-leg heel-raise hold",
  highlight: "Achilles tendon (left)",
  summary: "Rise to half height on one foot and hold still (isometric). A static load works the Achilles without provoking pain; often used when it's painful and as a warm-up before training.",
  dose: "5 × 30–45 s, rest 1–2 min between sets",
  tempo: "Up 1.5 s · hold 30 s · down 1.5 s",
  reps: 5,
  cues: ["Stand on one foot; hold the rail for balance only, don't pull on it", "Rise to about half of your highest point and stop", "Keep the knee straight; don't let the ankle wobble in or out", "Pain should ease or stay the same during the hold"],
  camera: { az: 112, el: 14, zoom: 1.35, focus: "knL" },
  scene: [{ type: "rail", pos: [0, 0, 0.42], w: 0.84, h: 1.1 }],
  tendons: [achillesL],
  readout: { label: "Ankle", key: "ankleL" },
  pin: TOE_L_FLOOR,
  base: { ...STAND, ik: RAIL_HANDS(1.13, 0.4) },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0 },
    { label: "Lift right foot", dur: 1.0, pose: { hipR: [22, 0, 0], kneeR: 90, ankleR: -20 }, load: 0.3 },
    { label: "Left heel up", dur: 1.5, pose: { ankleL: -30 }, load: 0.9 },
    { label: "Hold", dur: 30, holdTimer: true, load: 1 },
    { label: "Lower", dur: 1.5, pose: { ankleL: 0 }, load: 0.3 },
    { label: "Rest", dur: 2.0, pose: { hipR: [0, 0, 0], kneeR: 0, ankleR: 0 }, load: 0 },
  ],
};

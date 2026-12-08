// 11 · Glute med (outer hip) · Banded knee push-out
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { SUPINE, BACK_PIN, ARMS_ON_MAT, gluteMed } from "./_shared.js";

export default {
  number: 11,
  id: "gmed-band-knee",
  label: "Glute med (outer hip) · Banded knee push-out",
  aliases: ["t_glutemed_abd", "Glute Med · Abduction Hold"],
  en: "Banded knee push-out (supine)",
  highlight: "Glute med tendons (both)",
  summary: "Lie on your back, knees bent, a mini band just above the knees; push the knees apart and hold. Low load and easy to control, so it suits early outer-hip (greater trochanter) pain.",
  dose: "3 × 10 reps × 5 s",
  tempo: "Push out 1.2 s · hold 5 s · return 1.5 s",
  reps: 10,
  cues: ["Band around the thighs just above the knees", "Feet together and flat; keep them on the floor", "Slowly push the knees apart and hold 5 s", "Lower back on the floor; don't let the pelvis rock side to side"],
  camera: { az: 28, el: 40 },
  scene: [
    { type: "mat", pos: [0, 0, 0.0], w: 0.62, d: 1.7 },
    { type: "miniband", joints: ["hipL", "hipR"], y: -0.34 },
  ],
  tendons: [...gluteMed("L"), ...gluteMed("R")],
  readout: { label: "Knee gap", unit: " cm", measure: (rig) => { const V = rig.J.knL.position.constructor; return rig.J.knL.getWorldPosition(new V()).distanceTo(rig.J.knR.getWorldPosition(new V())) * 100; } },
  pin: BACK_PIN,
  base: { ...SUPINE, ik: { ...ARMS_ON_MAT, legL: { to: [0.1, 0.083, 0.42], pole: [0.15, 1, 0], end: [0, 0, 0] }, legR: { to: [-0.1, 0.083, 0.42], pole: [-0.15, 1, 0], end: [0, 0, 0] } } },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0.1 },
    { label: "Knees out", dur: 1.2, pose: { ik: { legL: { to: [0.1, 0.083, 0.42], pole: [0.55, 1, 0], end: [0, 0, 0] }, legR: { to: [-0.1, 0.083, 0.42], pole: [-0.55, 1, 0], end: [0, 0, 0] } } }, load: 0.9 },
    { label: "Hold", dur: 5, holdTimer: true, load: 1 },
    { label: "Return", dur: 1.5, pose: { ik: { legL: { to: [0.1, 0.083, 0.42], pole: [0.15, 1, 0], end: [0, 0, 0] }, legR: { to: [-0.1, 0.083, 0.42], pole: [-0.15, 1, 0], end: [0, 0, 0] } } }, load: 0.3 },
    { label: "Pause", dur: 1.0, load: 0.1 },
  ],
};

// 12 · Hip flexor · Banded knee drive
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, iliopsoasL } from "./_shared.js";

export default {
  number: 12,
  id: "hipflexor-ppt-band",
  label: "Hip flexor · Banded knee drive",
  aliases: ["t_hipflexor", "Hip Flexor · Rock-Back"],
  en: "Banded knee drive with posterior pelvic tilt",
  highlight: "Iliopsoas tendon (left)",
  summary: "First tilt the pelvis back (brace the abs, squeeze the glutes). With a band anchored low behind you and looped around the ankle, drive the knee up to hip height against it. The tilt stops the lower back from compensating, so the load lands on the hip flexors.",
  dose: "3 × 8–10 reps, hold 3 s at the top",
  tempo: "Up 2 s · hold 3 s · down 3 s",
  reps: 10,
  cues: ["Band runs from a low anchor behind you to your left ankle", "Brace the abs and squeeze the glutes to tilt the pelvis back slightly; keep it the whole time", "Drive the knee up to hip height and hold 3 s", "Lower slowly; keep the upper body upright, don't lean back"],
  camera: { az: 72, el: 14, zoom: 1.2, focus: "root" },
  scene: [
    { type: "post", pos: [0.09, 0, -0.62], h: 0.6, eyes: [0.14] },
    { type: "cuff", joint: "knL", off: [0, -0.36, 0], r: 0.046, h: 0.055 },
    { type: "cord", a: [0.09, 0.14, -0.59], b: ["knL", [0, -0.36, -0.058]], r: 0.007, tone: "mid" },
  ],
  tendons: [iliopsoasL],
  readout: { label: "Hip flexion", measure: (rig, pose) => pose.hipL[0] + 8 },
  pin: { joint: "toeR", at: [-0.09, 0.015, 0.145] },
  base: { ...STAND, r: [-8, 0, 0], spine: [8], hipL: [-8, 0, 0], hipR: [-8, 0, 0], ik: { armL: { to: [0.22, 0.99, 0.02], pole: [1, 0, -0.6] }, armR: { to: [-0.22, 0.99, 0.02], pole: [-1, 0, -0.6] } } },
  intro: 1,
  keys: [
    { label: "Set up: tilt pelvis back", dur: 1.5, pose: {}, load: 0.1 },
    { label: "Knee drive", dur: 2.0, pose: { hipL: [102, 0, 0], kneeL: 100, ankleL: 8 }, load: 0.9 },
    { label: "Hold at top", dur: 3.0, holdTimer: true, load: 1 },
    { label: "Lower", dur: 3.0, pose: { hipL: [-8, 0, 0], kneeL: 0, ankleL: 0 }, load: 0.6, linear: true },
    { label: "Touch down", dur: 0.6, load: 0.15 },
  ],
};

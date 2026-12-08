// 07 · Hamstring · Heel dig
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { SUPINE, BACK_PIN, ARMS_ON_MAT, hamstring } from "./_shared.js";

export default {
  number: 7,
  id: "hamstring-heel-dig",
  label: "Hamstring · Heel dig",
  aliases: ["t_hamstring_press", "Hamstring · Heel Press"],
  en: "Isometric heel dig",
  highlight: "Hamstring tendon (left)",
  summary: "Lie on your back with the left heel on a pad; press down and pull back slightly, hips staying on the floor. A static load suits early hamstring tendon pain; the pad flattens as you press.",
  dose: "5 × 30 s, building effort from 30% to 70%",
  tempo: "Press 1.5 s · hold 30 s · relax",
  reps: 5,
  cues: ["Heel on a surface about 30 cm high, knee slightly bent, about 30°", "Press the heel down while imagining pulling it toward your butt", "Keep your pelvis and lower back on the floor", "A pulling feeling near the sit bone is normal; sharp pain is not"],
  camera: { az: 68, el: 24 },
  scene: [
    { type: "mat", pos: [0, 0, 0.05], w: 0.62, d: 1.8 },
    { type: "step", pos: [0.1, 0, 0.8], w: 0.32, d: 0.3, h: 0.25 },
    { type: "pad", pos: [0.1, 0.25, 0.8], w: 0.18, d: 0.16, h: 0.05 },
  ],
  tendons: [hamstring("L")],
  readout: { label: "Knee", ik: "legL" },
  pin: BACK_PIN,
  base: { ...SUPINE, fx: { pad: 1 }, ik: { ...ARMS_ON_MAT, legL: { to: [0.1, 0.37, 0.77], pole: [0, 1, 0], end: [-80, 0, 0] }, legR: { to: [-0.12, 0.083, 0.42], pole: [0, 1, 0.2], end: [0, 0, 0] } } },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0 },
    { label: "Heel press", dur: 1.5, pose: { fx: { pad: 0.6 }, ik: { legL: { to: [0.1, 0.345, 0.765], pole: [0, 1, 0], end: [-80, 0, 0] } } }, load: 0.8 },
    { label: "Hold", dur: 30, holdTimer: true, load: 1 },
    { label: "Relax", dur: 1.5, pose: { fx: { pad: 1 }, ik: { legL: { to: [0.1, 0.37, 0.77], pole: [0, 1, 0], end: [-80, 0, 0] } } }, load: 0.1 },
    { label: "Rest", dur: 3.0, load: 0 },
  ],
};

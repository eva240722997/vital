// 18 · Inner elbow / fingers (golfer's elbow · climbing) · Hang + pronation
// One exercise: data only. Mount it with mountExerciseDemo(el, thisObject) or by id.
import { STAND, TOE_L_FLOOR, flexorOrigin, deg } from "./_shared.js";

export default {
  number: 18,
  id: "golfer-elbow-hang-pro",
  label: "Inner elbow / fingers (golfer's elbow · climbing) · Hang + pronation",
  aliases: ["t_golfer", "Golfer's Elbow · Dead Hang"],
  en: "Dead hang + dumbbell pronation",
  highlight: "Common flexor–pronator tendon (medial epicondyle)",
  summary: "First hang from a bar for 10 s, so the fingers and forearm flexors carry your weight; then, back on the floor, hold a dumbbell with the elbow bent and slowly turn the palm down (pronation). Both parts load the common flexor–pronator tendon at the medial epicondyle.",
  dose: "Hang 3–5 × 10 s; pronation 3 × 10–15 reps",
  tempo: "Hang 10 s · pronate 3 s · return 1.5 s",
  reps: 5,
  cues: ["Overhand grip, shoulder-width, arms straight; keep the shoulders slightly engaged, not fully relaxed", "Bend the knees to lift the feet off the floor; hang 10 s", "Back on the floor, left elbow bent 90° at your side, holding a dumbbell", "Start palm up and take 3 s to turn it palm down", "Climbers can use a hangboard instead, with less weight"],
  camera: { az: 34, el: 12 },
  scene: [
    { type: "pullbar", pos: [0, 0, 0.0], w: 1.0, h: 2.08 },
    { type: "dumbbell", joint: "wrL", off: [0, -0.075, 0], rot: [90, 0, 0], len: 0.1, plate: 0.034, fx: "db" },
  ],
  tendons: [flexorOrigin("L"), flexorOrigin("R")],
  readout: { fmt: (p) => (p.shL[0] > 90 ? `Shoulder ${deg(p.shL[0])}°` : `Pronation ${deg(p.proL)}°`) },
  pin: TOE_L_FLOOR,
  base: { ...STAND, fx: { db: 0 }, proL: 0, proR: 0 },
  intro: 1,
  keys: [
    { label: "Set up", dur: 1.0, pose: {}, load: 0 },
    { label: "Grip the bar", dur: 1.6, pose: { shL: [172, 8, 0], shR: [172, 8, 0], elbowL: 4, elbowR: 4, proL: 90, proR: 90, ankleL: -12, ankleR: -12 }, load: 0.3 },
    { label: "Knees up, feet off", dur: 1.4, pose: { kneeL: 80, kneeR: 80, hipL: [12, 0, 0], hipR: [12, 0, 0], ankleL: -20, ankleR: -20 }, pin: { joint: "wrL", at: [0.23, 1.935, 0.0] }, load: 1 },
    { label: "Hang", dur: 10, holdTimer: true, load: 1 },
    { label: "Feet down", dur: 1.4, pose: { kneeL: 0, kneeR: 0, hipL: [0, 0, 0], hipR: [0, 0, 0], ankleL: -12, ankleR: -12 }, pin: TOE_L_FLOOR, load: 0.4 },
    { label: "Let go", dur: 1.4, pose: { shL: [0, 6, 0], shR: [0, 6, 0], elbowL: 10, elbowR: 10, proL: 0, proR: 0, ankleL: 0, ankleR: 0 }, load: 0 },
    { label: "Pick up dumbbell", dur: 0.9, pose: { fx: { db: 1 }, elbowL: 90, proL: -75 }, load: 0.2 },
    { label: "Pronate", dur: 3.0, pose: { proL: 90 }, load: 0.9, linear: true },
    { label: "Rotate back", dur: 1.5, pose: { proL: -75 }, load: 0.3 },
    { label: "Pronate", dur: 3.0, pose: { proL: 90 }, load: 0.9, linear: true },
    { label: "Rotate back", dur: 1.5, pose: { proL: -75 }, load: 0.3 },
    { label: "Put dumbbell down", dur: 0.9, pose: { fx: { db: 0 }, elbowL: 10, proL: 0 }, load: 0 },
  ],
};

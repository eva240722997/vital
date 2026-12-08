// _shared.js — pose vocabulary, common poses, pins and tendon paths shared by the exercise files: labels (matched to the app's chips), dosage,
// cues, equipment and keyframes.
//
// Pose vocabulary (degrees; L = the person's left, the demonstrated side):
//   p:[x,y,z] root (pelvis) position in metres · r:[x,y,z] root rotation (YXZ)
//   spine:[flex, sideBendLeft, twist] · neck:[flex, side, twist]
//   hipL:[flex, abduction, externalRot] · kneeL: flex · ankleL:[dorsiflex(+)/plantarflex(−), inversion] · toeL: extension
//   shL:[flex, abduction, externalRot, plane(+ = forward)] · elbowL: flex · proL: pronation(+)/supination(−)
//   wristL:[extension, radialDeviation]
//   ik:{ legL|legR|armL|armR: { to:[x,y,z] ankle/wrist target, pole:[x,y,z] knee/elbow direction, end?:[x,y,z] world Euler of foot/hand } }
//   fx:{ …named effects read by equipment (stack lift, pad squash, dumbbell visibility) }
// World: metres, y up, the person faces +z on a platform whose top is y = 0.
// A key's pose is merged over the previous key; a key without `pose` holds.
// `pin` keeps one body point fixed in the world (a toe on a step, the back on the mat, hands on a bar).

export const STAND = { p: [0, 0.925, 0], shL: [0, 6, 0], shR: [0, 6, 0], elbowL: 10, elbowR: 10, neck: [4] };
export const TOE_L_FLOOR = { joint: "toeL", at: [0.09, 0.015, 0.145] };
export const TOE_L_STEP = (h) => ({ joint: "toeL", at: [0.09, 0.015 + h, 0.145] });
// lying on the back, head toward −z, legs toward +z; upper back stays on the mat
export const SUPINE = { r: [-90, 0, 0], p: [0, 0.12, 0], neck: [6], shL: [0, 8, 0], shR: [0, 8, 0], elbowL: 8, elbowR: 8 };
export const BACK_PIN = { joint: "chest", off: [0, 0.22, -0.1], at: [0, 0.0, -0.5] };
export const ARMS_ON_MAT = {
  armL: { to: [0.27, 0.04, 0.0], pole: [1, 0.2, 0] },
  armR: { to: [-0.27, 0.04, 0.0], pole: [-1, 0.2, 0] },
};
// seated on a bench end, facing +z, thighs level
export const SEAT = (y = 0.525) => ({ p: [0, y, -0.25], hipL: [90, 4, 0], hipR: [90, 4, 0], kneeL: 90, kneeR: 90, spine: [-4], neck: [8] });

// hands resting on a rail, palms down, fingers forward (wrist targets in world metres)
export const PALM_DOWN_L = [[0, 1, 0], [0, 0, -1]], PALM_DOWN_R = [[0, -1, 0], [0, 0, -1]];
export const RAIL_HANDS = (y, z) => ({ armL: { to: [0.22, y, z], pole: [0.6, -1, -0.5], end: PALM_DOWN_L }, armR: { to: [-0.22, y, z], pole: [-0.6, -1, -0.5], end: PALM_DOWN_R } });
export const tendon = (path, r = 0.0065) => ({ path, r });
export const achillesL = tendon([["knL", [0, -0.2, -0.052]], ["knL", [0, -0.36, -0.042]], ["anL", [0, -0.035, -0.07]]], 0.0068);
export const hamstring = (s) => { const x = s === "L" ? 1 : -1; return tendon([["root", [x * 0.065, -0.045, -0.08]], ["hip" + s, [0, -0.14, -0.072]], ["hip" + s, [x * 0.01, -0.32, -0.06]], ["kn" + s, [x * 0.025, -0.05, -0.04]]], 0.0065); };
export const adductor = (s) => { const x = s === "L" ? 1 : -1; return tendon([["root", [x * 0.03, -0.03, 0.08]], ["hip" + s, [-x * 0.045, -0.12, 0.028]], ["hip" + s, [-x * 0.042, -0.27, 0.01]]], 0.0065); };
export const gluteMed = (s) => { const x = s === "L" ? 1 : -1; return [-0.05, 0.0, 0.05].map((z) => tendon([["root", [x * 0.135, 0.1, z]], ["root", [x * 0.15, 0.03, z * 0.6]], ["hip" + s, [x * 0.07, -0.055, z * 0.25]]], 0.0045)); };
export const patellar = (s) => tendon([["hip" + s, [0, -0.455, 0.052]], ["kn" + s, [0, -0.085, 0.046]]], 0.0075);
export const bicepsLH = (s) => { const x = s === "L" ? 1 : -1; return tendon([["chest", [x * 0.15, 0.215, 0.035]], ["sh" + s, [x * 0.005, -0.03, 0.05]], ["sh" + s, [0, -0.16, 0.05]]], 0.0055); };
export const supraspinatus = (s) => { const x = s === "L" ? 1 : -1; return tendon([["chest", [x * 0.06, 0.215, -0.07]], ["chest", [x * 0.15, 0.255, -0.02]], ["sh" + s, [x * 0.045, -0.015, 0.0]]], 0.006); };
export const infraspinatus = tendon([["chest", [0.06, 0.12, -0.108]], ["chest", [0.15, 0.17, -0.08]], ["shL", [0.02, -0.025, -0.045]]], 0.006);
export const tricepsDistal = (s) => tendon([["sh" + s, [0, -0.16, -0.049]], ["sh" + s, [0, -0.275, -0.04]], ["el" + s, [0, 0.0, -0.034]]], 0.0065);
export const extensorOrigin = tendon([["shL", [0.036, -0.27, 0.0]], ["elL", [0.035, -0.035, 0.004]], ["elL", [0.03, -0.13, 0.012]]], 0.0055);
export const flexorOrigin = (s) => { const x = s === "L" ? 1 : -1; return tendon([["sh" + s, [-x * 0.036, -0.27, 0.0]], ["el" + s, [-x * 0.034, -0.04, 0.01]], ["el" + s, [-x * 0.026, -0.13, 0.018]]], 0.0055); };
export const plantarFasciaL = tendon([["anL", [0, -0.078, -0.045]], ["anL", [0, -0.071, 0.05]], ["anL", [0, -0.079, 0.135]], ["toeL", [0, -0.019, 0.045]]], 0.0055);
export const iliopsoasL = tendon([["lumbar", [0.035, 0.12, 0.03]], ["root", [0.07, 0.0, 0.085]], ["hipL", [-0.02, -0.085, 0.04]]], 0.0065);

export const deg = (v) => Math.round(v);


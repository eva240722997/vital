// index.js — all 18 exercises, in the order of the app's chips.
import ex01 from "./01-achilles-alfredson.js";
import ex02 from "./02-achilles-iso-hold.js";
import ex03 from "./03-plantar-rathleff.js";
import ex04 from "./04-patellar-single-ext.js";
import ex05 from "./05-patellar-iso.js";
import ex06 from "./06-hamstring-long-bridge.js";
import ex07 from "./07-hamstring-heel-dig.js";
import ex08 from "./08-adductor-copenhagen.js";
import ex09 from "./09-adductor-ball.js";
import ex10 from "./10-gmed-sideplank-abduction.js";
import ex11 from "./11-gmed-band-knee.js";
import ex12 from "./12-hipflexor-ppt-band.js";
import ex13 from "./13-biceps-fullcan-front.js";
import ex14 from "./14-rotator-er-band.js";
import ex15 from "./15-supraspinatus-scaption.js";
import ex16 from "./16-triceps-iso-rope.js";
import ex17 from "./17-tennis-elbow-ext-sup.js";
import ex18 from "./18-golfer-elbow-hang-pro.js";

export const EXERCISES = [ex01, ex02, ex03, ex04, ex05, ex06, ex07, ex08, ex09, ex10, ex11, ex12, ex13, ex14, ex15, ex16, ex17, ex18];

export function getExercise(idOrLabel) {
  if (idOrLabel && typeof idOrLabel === "object") return idOrLabel;
  return EXERCISES.find((e) => e.id === idOrLabel) || findExerciseByLabel(idOrLabel);
}
// Matches the app's chip text loosely: ignores case, spaces, middle dots and brackets. Besides `label`,
// each exercise lists `aliases`: the chip's id in content.js (TENDON) and its older English chip name.
export function findExerciseByLabel(label) {
  if (!label) return undefined;
  const norm = (s) => String(s).toLowerCase().replace(/[\s·•()/]/g, "");
  const n = norm(label);
  const names = (e) => [e.label, ...(e.aliases || [])];
  return EXERCISES.find((e) => names(e).some((s) => norm(s) === n)) || EXERCISES.find((e) => n.includes(norm(e.label.split("·").pop())));
}

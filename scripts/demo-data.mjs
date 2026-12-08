#!/usr/bin/env node
// Writes a made-up, six-week dataset to $DATA_DIR/data.json (default ./demo-data) so the app
// can be tried, or screenshotted, without logging anything first. Every number is invented.
//
//   npm run demo          # writes demo-data/data.json, then starts the server on it (port 9999)
//
// The real ./data folder is never touched.
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.env.DATA_DIR || path.join(process.cwd(), 'demo-data');
const DAYS = 42;

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;   // deterministic
const pick = (a) => a[Math.floor(rnd() * a.length)];
const r1 = (x) => Math.round(x * 10) / 10;

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = new Date();
const dayAt = (back) => { const d = new Date(today); d.setDate(d.getDate() - back); return d; };
const start = iso(dayAt(DAYS - 1));

const MEALS = [
  { name: 'Greek yogurt, berries & granola', serving: '1 bowl', kcal: 420, protein_g: 28, carbs_g: 52, fat_g: 10, fiber_g: 6 },
  { name: 'Chicken burrito bowl', serving: '1 bowl', kcal: 690, protein_g: 46, carbs_g: 78, fat_g: 18, fiber_g: 12 },
  { name: 'Salmon, rice & broccoli', serving: '1 plate', kcal: 640, protein_g: 42, carbs_g: 60, fat_g: 22, fiber_g: 6 },
  { name: 'Oatmeal with banana & peanut butter', serving: '1 bowl', kcal: 480, protein_g: 16, carbs_g: 70, fat_g: 16, fiber_g: 9 },
  { name: 'Turkey sandwich & apple', serving: '1 sandwich', kcal: 530, protein_g: 34, carbs_g: 62, fat_g: 14, fiber_g: 8 },
  { name: 'Beef stir-fry with noodles', serving: '1 plate', kcal: 720, protein_g: 40, carbs_g: 80, fat_g: 24, fiber_g: 5 },
  { name: 'Protein shake', serving: '1 shake', kcal: 220, protein_g: 32, carbs_g: 10, fat_g: 4, fiber_g: 1 },
  { name: 'Eggs, toast & avocado', serving: '1 plate', kcal: 510, protein_g: 24, carbs_g: 38, fat_g: 28, fiber_g: 9 },
];

const logs = {};
let weight = 74.2;
for (let back = DAYS - 1; back >= 0; back--) {
  const d = dayAt(back);
  const key = iso(d);
  const wd = (d.getDay() + 6) % 7;   // Mon = 0
  const isToday = back === 0;
  weight += 0.025 + (rnd() - 0.5) * 0.35;   // a slow lean gain with day-to-day noise
  const cardio = wd === 2 || wd === 5;
  const strength = [0, 1, 3, 4].includes(wd);
  const meals = Array.from({ length: isToday ? 2 : 3 + (rnd() < 0.5 ? 1 : 0) }, (_, i) => ({
    id: `demo-${key}-${i}`, time: `${pad(8 + i * 4)}:${pad(Math.floor(rnd() * 59))}`, confidence: 'high', items: [], notes: '',
    ...pick(MEALS),
  }));
  logs[key] = {
    aerobic: cardio && !isToday
      ? { done: true, minutes: wd === 5 ? 75 : 40, avgHR: wd === 5 ? 142 : 136, type: wd === 5 ? 'Ride' : 'Run', km: wd === 5 ? r1(30 + rnd() * 8) : r1(6 + rnd()), kind: wd === 5 ? 'long' : 'easy' }
      : { done: false, minutes: 0, avgHR: null, type: '', km: null, kind: '' },
    strength: { done: strength && !isToday && rnd() < 0.9 },
    sleep: { hours: isToday ? 7.5 : r1(6.4 + rnd() * 2), quality: 3 + Math.floor(rnd() * 3) },
    weight: rnd() < 0.8 ? r1(weight) : null,
    meals,
    water: { cups: isToday ? 5 : 5 + Math.floor(rnd() * 5) },
    mindfulness: rnd() < 0.75
      ? { done: true, minutes: 10, sessions: [{ t: `${key}T07:10:00`, p: pick(['slow', 'box', 'aware']), s: 600 }] }
      : { done: false, minutes: 10, sessions: [] },
    diet: { greens: rnd() < 0.8, fruit: rnd() < 0.8, fish: rnd() < 0.3, nuts: rnd() < 0.6, oliveOil: rnd() < 0.7, wholeGrains: rnd() < 0.7, noSugar: rnd() < 0.6, noProcessed: rnd() < 0.6, alcohol: 0 },
    tendon: { sets: rnd() < 0.4 ? 3 : 0 },
    reps: { pushup: strength ? 60 + Math.floor(rnd() * 40) : 0, squat: 0, pullup: strength ? 12 + Math.floor(rnd() * 8) : 0, nordic: 0 },
    stress: 1 + Math.floor(rnd() * 3),
  };
}

const state = {
  version: 1,
  profile: {
    name: 'Demo', age: 30, sex: 'male', heightCm: 178, weightKg: r1(weight), startWeight: 74.2, goalWeight: 78,
    programStart: start, waterGoalCups: 8, nutritionGoal: 'lean-bulk', theme: 'dark',
    train: { setup: true, start, phaseStart: start, unit: 'lb', restHR: 56, cardioGoal: 150 },
    ride: { ftp: 235, tests: [{ date: start, ftp: 228, src: 'ramp' }, { date: iso(dayAt(10)), ftp: 235, src: 'ramp' }], levels: { z2: 3, z5: 2 }, z2Min: 60 },
  },
  logs,
  updatedAt: new Date().toISOString(),
};

fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'data.json'), JSON.stringify(state, null, 2));
console.log(`Demo data: ${DAYS} days written to ${path.join(DIR, 'data.json')}`);

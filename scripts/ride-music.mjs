#!/usr/bin/env node
// Indoor-trainer beat tracks — instrumental loops made with the ElevenLabs Music API, one pedal
// down-stroke per beat: 180 BPM = 90 rpm (Zone 2 / Tempo), 190 BPM = 95 rpm (Zone 5).
//
//   ELEVENLABS_API_KEY=… node scripts/ride-music.mjs            # make the missing tracks
//   ELEVENLABS_API_KEY=… node scripts/ride-music.mjs neon-180   # (re)make one
//   node scripts/ride-music.mjs --check                         # measure every track's BPM
//
// The key is only read from the environment; it is never written anywhere. Output:
// public/audio/ride/<id>.mp3 plus tracks.json (what the ride screen lists).
//
// The 180 tracks are long (five minutes) and keep developing: one prompt asks the arrangement to
// change every 16 bars over a beat that never does (EVOLVE). A composition plan in ten 32 s sections
// was tried first and is not used: every section came out at its own tempo (173–186 BPM) with a
// jump at each join — one prompt keeps one beat grid. The 190 ones are still two minutes each.
// tracks.json also lists the YouTube mixes (YOUTUBE) — nothing of those is downloaded; the ride
// screen plays them in YouTube's own embedded player.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/audio/ride');
const LEN_MS = 120000;
const LONG_MS = 300000;
// what makes a long track worth its length: the layers keep changing, the beat never does
const EVOLVE = 'This is a long piece whose arrangement keeps developing so it never repeats for long: every 16 bars an instrument joins, drops out or takes over the melody, while the drums and the tempo stay exactly the same from the first second to the last.';
// 180 BPM mixes on YouTube, listed after the 180 tracks. Played by YouTube's embedded player (ride-ui.js);
// this script never fetches them.
const YOUTUBE = [
  { id: 'yt-8z6GKCwHZuE', bpm: 180, zh: 'YouTube · Running Mix Vol. 2 (60 min)', yt: '8z6GKCwHZuE' },
  { id: 'yt-5TziMYg7UeM', bpm: 180, zh: 'YouTube · Running Mix Vol. 9 (60 min)', yt: '5TziMYg7UeM' },
];

// Every prompt asks for the same three things: the exact tempo, a hit on every beat that never
// stops (so a foot can land on each one), and no intro / breakdown / fade, so the file loops.
const KEEP = 'starts on the full beat in the first second and keeps it to the last second — no intro, no breakdown, no slow section, no tempo change, no fade-out. Instrumental only.';
const TRACKS = [
  { id: 'neon-180', bpm: 180, zh: 'Neon Night Ride · Synthwave', ms: LONG_MS, prompt: `Driving synthwave for indoor cycling, exactly 180 BPM, E minor. A punchy four-on-the-floor kick drum hits every single beat, pulsing sixteenth-note analog bass arpeggio, bright synth lead, steady and motivating, a night ride on an empty highway. ${EVOLVE} Along the way: open hi-hats and wide analog pads join, a plucked counter-melody with glassy bells, a lift to G major with big sustained chords, a rising filter sweep into the fullest version of the theme with the lead an octave higher, a lighter stretch of shimmering arpeggios where the kick and bass keep driving, an expressive synth lead solo with pitch bends, and a final and biggest return of the main theme. ${KEEP}` },
  { id: 'rock-180', bpm: 180, zh: 'Left, Right · Rock Drums', ms: LONG_MS, prompt: `High-energy instrumental rock for cycling, exactly 180 BPM, A major. The drums alternate kick and snare on every beat — kick, snare, kick, snare — like left foot, right foot, and that pattern never stops. Driving palm-muted electric guitars, warm bass, an uplifting guitar melody. ${EVOLVE} Along the way: ringing open chords with a second guitar harmonising the melody in thirds, a stretch where the bass guitar takes the tune over muted guitar stabs and hand claps, climbing chords with crash accents, a fast melodic guitar solo with bends and runs, a hammond organ swirling in while the guitars answer, both guitars and bass in one driving unison line, and a final chorus with twin harmonised lead guitars. ${KEEP}` },
  { id: 'sunrise-180', bpm: 180, zh: 'Sunrise · Uplifting Trance', ms: LONG_MS, prompt: `Uplifting euphoric trance for a long endurance ride, exactly 180 BPM, D major. A solid kick on every beat throughout, rolling offbeat bassline, shimmering supersaw chords, soaring melodic lead, bright and hopeful like riding into the sunrise. ${EVOLVE} Along the way: crisp offbeat hi-hats and a climbing plucked arpeggio, a flowing piano melody over soft strings, the lead soaring an octave up over wide detuned supersaws, an acid-style bass line dancing around the kick, a clap on beats two and four under layered leads in harmony, a lighter stretch of bell plucks and breathy pads where the kick and bass keep rolling, a fresh answering melody over a gated pad, and the main melody at its very biggest. ${KEEP}` },
  { id: 'taiko-190', bpm: 190, zh: 'Taiko Sprint', prompt: `Epic taiko drum ensemble for hard cycling intervals, exactly 190 BPM, D minor. Huge taiko hits land on every single beat, fast staccato string ostinato, heroic brass stabs, relentless and powerful, the sound of pushing through the last minute. ${KEEP}` },
  { id: 'race-190', bpm: 190, zh: 'Race Track · 8-bit', prompt: `Fast 8-bit chiptune racing theme, exactly 190 BPM, C major. A hard kick drum on every beat throughout, square-wave lead melody, rapid arpeggios, bouncy bass, triumphant and urgent like the final lap. ${KEEP}` },
];

// ---- tempo check: a 2 ms onset envelope, then a comb over the whole track — for each tempo
// (0.05 BPM steps) and start phase, how much onset energy lands on the beat grid. Over ~360
// beats a 0.5 BPM error drifts a full beat off the grid, so the peak is sharp. Calibrated on
// exact click tracks: 180 → 180.0, 190 → 190.0.
function analyze(file, lo = 165, hi = 205) {
  const SR = 11025, hop = 22;
  const raw = execFileSync('ffmpeg', ['-v', 'quiet', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'], { maxBuffer: 1 << 28 });
  const pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.length >> 1);
  const env = new Float32Array(Math.floor(pcm.length / hop));
  let prev = 0;
  for (let f = 0; f < env.length; f++) {
    let e = 0;
    for (let j = f * hop; j < (f + 1) * hop; j++) e += pcm[j] * pcm[j];
    e = Math.log1p(e / hop);
    env[f] = Math.max(0, e - prev);
    prev = e;
  }
  // smooth a little so a hit that lands one frame early still counts
  const sm = new Float32Array(env.length);
  for (let f = 2; f < env.length - 2; f++) sm[f] = env[f - 2] * 0.25 + env[f - 1] * 0.75 + env[f] + env[f + 1] * 0.75 + env[f + 2] * 0.25;
  const fps = SR / hop;
  let best = { bpm: 0, ph: 0, s: -Infinity };
  for (let bpm = lo; bpm <= hi; bpm += 0.05) {
    const P = (60 / bpm) * fps;
    for (let ph = 0; ph < P; ph += 1) {
      let s = 0, n = 0;
      for (let t = ph; t < sm.length; t += P) { s += sm[Math.round(t)] || 0; n++; }
      s /= n;
      if (s > best.s) best = { bpm, ph, s };
    }
  }
  // a second, finer pass around the peak: over a five-minute track 0.025 BPM is a 45 ms slide by the end
  const score = (bpm, ph, from = 0, to = sm.length) => {
    const P = (60 / bpm) * fps;
    let s = 0, n = 0;
    for (let t = ph + Math.ceil(Math.max(0, from - ph) / P) * P; t < to; t += P) { s += sm[Math.round(t)] || 0; n++; }
    return n ? s / n : 0;
  };
  for (let bpm = best.bpm - 0.06; bpm <= best.bpm + 0.06; bpm += 0.002) {
    const P = (60 / bpm) * fps;
    for (let ph = 0; ph < P; ph += 1) { const s = score(bpm, ph); if (s > best.s) best = { bpm, ph, s }; }
  }
  // does the beat stay on that one grid all the way through? For each 16 s stretch, the start phase that
  // fits it best, as a distance from the whole track's phase — the largest is how far a foot would be off.
  // (One stretch a quarter-beat out, ~80 ms at 180, with its neighbours at 0 is not a slide: its
  // sixteenth notes hit harder than its beats. A slide grows from stretch to stretch.)
  const P0 = (60 / best.bpm) * fps, W = Math.round(16 * fps);
  let drift = 0, driftAt = 0;
  for (let from = 0; from + W <= sm.length; from += W) {
    let b = { ph: 0, s: -Infinity };
    for (let ph = 0; ph < P0; ph += 1) { const s = score(best.bpm, ph, from, from + W); if (s > b.s) b = { ph, s }; }
    // on the half-beat grid: a stretch whose offbeats hit harder than its beats is still in time
    let d = Math.abs(b.ph - best.ph) % (P0 / 2);
    d = Math.min(d, P0 / 2 - d);
    if (d > drift) { drift = d; driftAt = from; }
  }
  // loop points for the player: from the first beat, a whole number of 8-bar phrases (32 beats)
  // that ends before the fade. The fade is read off the low end (kick + bass, one-pole low-pass at
  // 150 Hz), the part a rider follows: loudness per 0.5 s, the end is the last window within 1.5 dB of the median
  const win = Math.floor(SR / 2), db = [], a = (2 * Math.PI * 150) / SR;
  let y = 0;
  for (let i = 0; i + win <= pcm.length; i += win) {
    let e = 0;
    for (let j = i; j < i + win; j++) { y += a * (pcm[j] - y); e += y * y; }
    db.push(10 * Math.log10(e / win + 1));
  }
  const med = db.slice().sort((a, b) => a - b)[db.length >> 1];
  let last = db.length - 1;
  while (last > 0 && db[last] < med - 1.5) last--;
  const beat = 60 / best.bpm, beat0 = best.ph / fps;
  const phrases = Math.floor(((last + 1) * win / SR - beat0) / (32 * beat));
  return {
    bpm: Math.round(best.bpm * 1000) / 1000, beat0: Math.round(beat0 * 1000) / 1000, loopEnd: Math.round((beat0 + phrases * 32 * beat) * 1000) / 1000, bars: phrases * 8,
    sec: Math.round(pcm.length / SR), driftMs: Math.round((drift / fps) * 1000), driftAt: Math.round(driftAt / fps),
  };
}
const bpmOf = (file) => analyze(file).bpm;

async function make(t, key) {
  const res = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: t.prompt, music_length_ms: t.ms || LEN_MS, model_id: 'music_v2_5', force_instrumental: true }),
  });
  if (!res.ok) throw new Error(`${t.id}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(path.join(OUT, `${t.id}.mp3`), buf);
  return buf.length;
}

function writeIndex() {
  // bpm = what was asked (the label); real = measured, so the player can nudge playbackRate to the label
  const made = TRACKS.filter((t) => fs.existsSync(path.join(OUT, `${t.id}.mp3`))).map(({ id, bpm, zh }) => {
    const a = analyze(path.join(OUT, `${id}.mp3`));
    return { id, bpm, rpm: bpm / 2, zh, src: `audio/ride/${id}.mp3`, real: a.bpm, loopStart: a.beat0, loopEnd: a.loopEnd, bars: a.bars };
  });
  const yt = YOUTUBE.map(({ id, bpm, zh, yt }) => ({ id, bpm, rpm: bpm / 2, zh, yt }));
  const list = [...made, ...yt].sort((a, b) => a.bpm - b.bpm);   // stable: made before YouTube at the same tempo
  fs.writeFileSync(path.join(OUT, 'tracks.json'), JSON.stringify(list, null, 2) + '\n');
  return list;
}

const args = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
if (args.includes('--check')) {
  TRACKS.forEach((t) => {
    const f = path.join(OUT, `${t.id}.mp3`);
    if (fs.existsSync(f)) console.log(`${t.id}: asked ${t.bpm} BPM, measured`, analyze(f));
  });
  console.log(`${writeIndex().length} tracks in public/audio/ride/tracks.json`);
  process.exit(0);
}
const key = (process.env.ELEVENLABS_API_KEY || '').trim();
if (!key) { console.error('Set ELEVENLABS_API_KEY in the environment.'); process.exit(1); }
const want = args.length ? TRACKS.filter((t) => args.includes(t.id)) : TRACKS.filter((t) => !fs.existsSync(path.join(OUT, `${t.id}.mp3`)));
for (const t of want) {
  process.stdout.write(`${t.id} (${t.bpm} BPM)… `);
  const n = await make(t, key);
  console.log(`${Math.round(n / 1024)} KB · measured ${bpmOf(path.join(OUT, `${t.id}.mp3`))} BPM`);
}
console.log(`${writeIndex().length} tracks in public/audio/ride/tracks.json`);

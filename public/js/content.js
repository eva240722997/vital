/* ============================================================
   content.js — icons, guide content, plan & roadmap data
   Guide content is distilled from published research (sources cited inline).
   ============================================================ */
(function () {
  'use strict';

  /* --------------------------------- icons --------------------------------- */
  const I = (p, extra) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra || ''}>${p}</svg>`;
  const Icons = {
    today: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    plan: I('<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M8 14l2.5 2.5L16 12" />'),
    stats: I('<path d="M3 3v18h18"/><path d="M7 14l3-4 3 3 4-6"/>'),
    guide: I('<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h7M8 11h7"/>'),
    me: I('<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>'),
    nutrition: I('<path d="M12 2.5C9 6.5 6 9.8 6 13a6 6 0 0 0 12 0c0-3.2-3-6.5-6-10.5z"/><path d="M9.5 13.2a2.5 2.5 0 0 0 2.5 2.3"/>'),

    aerobic: I('<path d="M3 12h4l2-5 4 14 2-7h6"/>'),
    strength: I('<path d="M4 9v6M20 9v6M7 7v10M17 7v10M7 12h10"/>'),
    mind: I('<path d="M12 3c-3 4-6 6-6 10a6 6 0 0 0 12 0c0-4-3-6-6-10z"/>'),
    sleep: I('<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8z"/>'),
    diet: I('<path d="M12 8c0-3 2-5 5-5 0 3-2 5-5 5zM12 8c0-2-1.5-4-4-4M7 8c-2.5 0-4.5 2-4.5 5.5C2.5 18 6 21 9 21c1 0 1.5-.5 3-.5s2 .5 3 .5c3 0 6.5-3 6.5-7.5C21.5 10 19.5 8 17 8c-2.5 0-3 1-5 1s-2.5-1-5-1z"/>'),
    pill: I('<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(45 12 12)"/><path d="M8.5 8.5l7 7"/>'),
    smoke: I('<path d="M3 16h14v3H3zM18 16v3M21 16v3"/><path d="M16 11c0-1.5-1.5-2-1.5-3.5S16 5 16 5M19 11c0-1.5-1.5-2-1.5-3.5S19 5 19 5"/>'),
    weight: I('<path d="M6.5 7h11l2 13H4.5zM9 7a3 3 0 0 1 6 0"/>'),
    heart: I('<path d="M19 14c1.5-1.5 3-3.3 3-5.5A4.5 4.5 0 0 0 12 6 4.5 4.5 0 0 0 2 8.5c0 2.2 1.5 4 3 5.5l7 7z"/>'),
    flame: I('<path d="M12 22c4 0 7-2.7 7-6.5 0-2.5-1.5-4.5-3-6-.5 1.5-1.5 2-2.5 2 .5-2.5-.5-5-3.5-7 0 3-2 4.5-3.5 6.5C5 12 5 13.5 5 15.5 5 19.3 8 22 12 22z"/>'),
    check: I('<path d="M5 12.5l4.5 4.5L19 6.5"/>'),
    plus: I('<path d="M12 5v14M5 12h14"/>'),
    minus: I('<path d="M5 12h14"/>'),
    chev: I('<path d="M9 6l6 6-6 6"/>'),
    chevL: I('<path d="M15 6l-6 6 6 6"/>'),
    alert: I('<path d="M10.3 3.8 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
    moon: I('<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8z"/>'),
    sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    download: I('<path d="M12 3v12M7 11l5 5 5-5M5 21h14"/>'),
    upload: I('<path d="M12 21V9M7 13l5-5 5 5M5 3h14"/>'),
    trash: I('<path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/>'),
    edit: I('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    cloud: I('<path d="M17 18a4 4 0 0 0 0-8 6 6 0 0 0-11.5 2A3.5 3.5 0 0 0 6 18z"/>'),
    cloudOff: I('<path d="M17 18a4 4 0 0 0 1.5-7.7 6 6 0 0 0-9-3.3M3 3l18 18M6 18a3.5 3.5 0 0 1-.5-7"/>'),
    stethoscope: I('<path d="M5 3v6a4 4 0 0 0 8 0V3M5 3H3M5 3h2M11 3h2M13 3h-2M9 17a5 5 0 0 0 10 0v-2"/><circle cx="19" cy="13" r="2"/>'),
    back: I('<path d="M12 3v18"/><circle cx="12" cy="5.5" r="1.3"/><circle cx="12" cy="9.5" r="1.3"/><circle cx="12" cy="13.5" r="1.3"/><circle cx="12" cy="17.5" r="1.3"/><path d="M13.3 7.5h3M13.3 11.5h3M13.3 15.5h3"/>'),
    pushup: I('<circle cx="6.5" cy="8" r="1.7"/><path d="M3 16.5h12.5l3.5-2.5M6 16.5l2-4 4 .5"/>'),
    squat: I('<circle cx="12" cy="4.6" r="1.7"/><path d="M12 6.5v4l-3 4.5M12 10.5l3 4.5M8.5 21h7"/>'),
    pullup: I('<path d="M4 4h16M9 4v4.5a3 3 0 0 0 6 0V4"/><circle cx="12" cy="12.5" r="1.7"/><path d="M12 14.5v5M9.5 19.5h5"/>'),
    neck: I('<circle cx="12" cy="7.5" r="3"/><path d="M7 21c0-3.3 2.2-6 5-6s5 2.7 5 6"/><path d="M4.5 8.5a3.5 3.5 0 0 0 0 4M19.5 8.5a3.5 3.5 0 0 1 0 4"/>'),
    // Nordic curl: kneeling figure leaning forward, ankles anchored on the ground
    nordic: I('<circle cx="6.5" cy="6.2" r="2"/><path d="M8 7.4 15 15M15 15H5.5M6.5 15v2.4M13 15v2.4"/>'),
    // inversion table: a tilted board on a pivot stand, head hanging at the low end
    inversion: I('<path d="M4.5 18.5 19.5 8"/><circle cx="6.8" cy="16.4" r="1.5"/><path d="M12 13.2 9.5 20M12 13.2 14.5 20M3 20.5h18"/>'),
    // legs: hips with two legs + feet — the leg-day circuit
    legs: I('<path d="M9 4h6M10 4l-1.5 16M14 4l1.5 16M7 20h3.5M13.5 20h3.5M9.6 12h4.8"/>'),
    // tendon rehab: two joints linked by a bone / tendon
    tendon: I('<circle cx="6.5" cy="6.5" r="2.2"/><circle cx="17.5" cy="17.5" r="2.2"/><path d="M8 8l8 8"/>'),
    // massage gun: body + handle + round percussion head
    massage: I('<rect x="3" y="8" width="8.5" height="4" rx="1.2"/><path d="M6.5 12v3.5a2 2 0 0 0 2 2h1.5"/><path d="M11.5 10h4"/><circle cx="18.3" cy="10" r="2.4"/>'),
    // runner mid-stride — the always-available GPS run button
    run: I('<circle cx="15" cy="4.5" r="1.9"/><path d="M13.5 8 11 13M11 13l-3 3-3-.6M11 13l2.6 3.4-1.1 4.6M13.5 8l3.6 2.6M13.5 8 10 9l-1.6 2.2"/>'),
  };

  /* ------------------------------ diet data ------------------------------ */
  const DIET = {
    more: [
      { e: '🥬', t: 'Leafy greens', d: 'Spinach, arugula, beetroot — nitrate → NO', freq: '1 serving a day' },
      { e: '🫐', t: 'Berries + citrus + apples / pears', d: 'Flavonoids', freq: '≥3 servings a week' },
      { e: '🐟', t: 'Oily fish', d: 'Salmon, sardines — omega-3', freq: '2× a week' },
      { e: '🥜', t: 'Nuts', d: 'Walnuts, almonds', freq: 'A small handful a day' },
      { e: '🫒', t: 'Olive oil', d: 'Your main cooking oil', freq: 'Daily' },
      { e: '🍠', t: 'Whole grains', d: 'Instead of refined rice and flour', freq: 'Daily' },
    ],
    less: ['Sugary drinks, refined sugar, desserts', 'Processed meat (sausage, bacon), fried food', 'High-sodium processed food (instant noodles, salty snacks)', 'Keep alcohol low — chronic heavy drinking does clear harm'],
    meals: [
      { k: 'Breakfast', v: 'Oats + a handful of berries + walnuts + unsweetened yogurt' },
      { k: 'Lunch', v: 'Salmon / chicken breast + a big leafy salad (olive oil) + brown rice' },
      { k: 'Dinner', v: 'Vegetable and bean / tomato stew + whole-grain staple + a piece of fruit' },
      { k: 'Snack', v: 'Citrus fruit or a small handful of nuts' },
    ],
  };

  const SUPPLEMENTS = [
    { n: 'Vitamin D / Zinc', dose: 'Only if a test shows you\'re low', note: 'If you\'re not deficient, extra does nothing' },
    { n: 'Dietary nitrate', dose: 'Beetroot juice / leafy greens', note: 'Get it from food first' },
  ];

  /* --------------------------- massage-gun recovery (percussive) --------------------------- */
  // Ordered distal→proximal (the recommended flush sequence), then posture muscles.
  // Every cue bakes in the neutral-spine posture + never-gun-the-spine rule. Neck front/sides,
  // scalenes and SCM are intentionally EXCLUDED (arteries / nerves). `cue` = how to do it right.
  const MASSAGE = [
    // —— lower leg ——
    { id: 'm_gastroc', zh: 'Calf · Gastrocnemius', en: 'Calf · Gastrocnemius', cue: 'Sit with the leg out, knee slightly bent; round head, low–medium speed, glide up and down the muscle belly and pause 5–10 s on tight spots. Avoid the back of the knee' },
    { id: 'm_soleus', zh: 'Calf · Soleus', en: 'Calf · Soleus', cue: 'Bend the knee to bias the soleus; round head, low–medium speed on the lower calf near the ankle' },
    { id: 'm_tibant', zh: 'Tibialis Anterior', en: 'Tibialis Anterior', cue: 'Flat / cushion head, low speed, only on the muscle beside the outer edge of the shinbone — never on the bone itself' },
    // —— thigh ——
    { id: 'm_quads', zh: 'Quadriceps', en: 'Quadriceps', cue: 'Seated or side-lying (never half-kneeling / prone); round head, medium speed, glide from above the knee toward the hip, an extra 30 s on the VMO. Avoid the kneecap and hip bones' },
    { id: 'm_hams', zh: 'Hamstrings', en: 'Hamstrings', cue: 'Sit on a table edge with the leg out, or lie on your side; round head, medium speed, sweep from behind the knee to the glute fold' },
    { id: 'm_adductor', zh: 'Adductors (inner thigh)', en: 'Adductors', cue: 'Sit cross-legged to expose the inner thigh; flat / round head, low–medium speed, knee toward hip. Stop before the groin (avoid the femoral triangle, where you can feel a pulse)' },
    // —— glutes / hip (neutral-spine postures only) ——
    { id: 'm_glutemax', zh: 'Glute Max', en: 'Glute Max', cue: 'Seated figure-4 or side-lying (never a bridge / prone with an arched back); round / flat head, medium–high speed, broad sweeps. Relaxed glutes take tension off the low back' },
    { id: 'm_glutemed', zh: 'Glute Med / Min', en: 'Glute Med / Min', cue: 'Side-lying; round / bullet head below and behind the hip bone and along the outer pelvis. Avoid the bony greater trochanter and the iliac crest' },
    { id: 'm_piriformis', zh: 'Piriformis / deep rotators', en: 'Piriformis', cue: 'Seated figure-4 or side-lying; round head over a broad area first, then a little bullet head once tolerated. Sharp or radiating nerve pain → stop at once' },
    { id: 'm_tfl', zh: 'TFL (tensor fasciae latae)', en: 'TFL', cue: 'Side-lying; round head, low–medium speed on the small muscle at the front-pocket spot. Avoid the bony front hip point (ASIS)' },
    { id: 'm_psoas', zh: 'Iliopsoas', en: 'Iliopsoas', cue: 'Side-lying or on your back with knees bent — never half-kneeling! Brace the core and tilt the pelvis back to keep a neutral spine; round head, low speed, light pressure' },
    // —— trunk / posture ——
    { id: 'm_lats', zh: 'Lats', en: 'Lats', cue: 'Side-lying with the arm overhead to open the side and armpit; round / flat head, medium speed. Eases the pull on the low back; keep the spine neutral throughout' },
    { id: 'm_ql', zh: 'Quadratus Lumborum (careful)', en: 'Quadratus Lumborum', cue: 'Side-lying with the target side up, or on your back with knees bent; cushion head, low speed, light pressure (about 5/10) above the iliac crest, below the 12th rib, outside the spinal erectors. Never on the spine / floating ribs; don\'t arch the low back' },
    { id: 'm_thoracic', zh: 'Thoracic Paraspinals', en: 'Thoracic Paraspinals', cue: 'Seated leaning slightly forward, or side-lying; fork head straddling the spine (spine in the groove), or cushion head 1–2 in from the midline. Never on the vertebrae; don\'t arch the spine back' },
    { id: 'm_uppertrap', zh: 'Upper Trapezius', en: 'Upper Trapezius', cue: 'Round / cushion head, low speed, glide from the shoulder toward the base of the neck and pause 15–20 s on knots. Keep the neck neutral or slightly bent forward — never tilted back' },
    { id: 'm_levator', zh: 'Levator Scapulae', en: 'Levator Scapulae', cue: 'Soft head, low speed along the muscle line from the upper inner corner of the shoulder blade toward the neck, 30–45 s per side. Avoid the bony spine' },
  ];

  /* --------------------- muscle target figures (massage-gun map) --------------------- */
  // Coordinate frame: 100 (w) × 220 (h), standing figure symmetric about x=50.
  // Landmarks: shoulder tip y≈34, armpit y≈47.5, waist y≈71, iliac crest y≈87,
  // hip point y≈96, knee y≈148, calf belly y≈163, ankle y≈194.
  const FIG_HEAD = '<circle cx="50" cy="13.5" r="8.3"/>';
  const FIG_HALF = 'M45.8 21.5 C45.4 24.5 44.8 27 43.6 28.6 C39.5 30.5 32.8 31 28.8 34.2 C25.6 37.4 24.6 44 23.6 51 C22.9 56.5 22.5 59.5 22.1 63 C21.4 70 20.6 78 19.9 86 C19.6 90 19.2 94 19 97 C18.6 100.5 18.9 103.5 20 105 C21.4 106.6 23.4 106 24.1 103.8 C24.8 100 25.2 95.5 25.7 91 C26.6 83 27.6 73 28.6 65 C29.6 59 31.2 52.5 33.2 47.5 C34.2 52 36 63 36.8 71 C37.4 77.5 35.4 83.5 33.8 88.5 C33 92.5 33.2 97 34 102 C35.3 116 36.8 132 38.3 147 C39.3 154 40.1 158 40.3 164 C40.5 173 40.3 183 40.3 192 C40.3 197 39 201.5 37.2 204.5 C36.6 206.8 37.6 208.2 40 208.3 C42.6 208.4 45.4 208 46 205.8 C46.5 201.5 46.4 197.5 46.4 194 C46.3 184 45.9 172 45.7 164 C45.5 157 45.7 152 46 148 C46.6 137 47.6 123 48.6 112 C49.2 107.5 49.8 105 50 103.2';
  const FIG_BODY = `${FIG_HEAD}<path d="${FIG_HALF}"/><g transform="translate(100 0) scale(-1 1)"><path d="${FIG_HALF}"/></g>`;
  const FIG_SPINE = '<path d="M50 30 V 96" stroke-dasharray="2 2.4" style="opacity:0.45"/>';   // faint spine hint (back view); inline style so the .mf-body opacity rule can't override it
  const MIRROR = (f) => `${f}<g transform="translate(100 0) scale(-1 1)">${f}</g>`;
  const NOGO_SPINE = (y1, y2) => `<rect x="48.7" y="${y1}" width="2.6" height="${y2 - y1}" rx="1.3"/>`;
  const FIG_CROP = {
    shoulders: [22, 3, 56, 39],
    torso: [24, 26, 52, 62],
    lumbar: [24, 52, 52, 48],
    pelvis: [22, 70, 56, 48],
    thigh: [24, 94, 52, 64],
    lowerleg: [26, 136, 48, 78],
  };
  // per muscle: view (front|back), crop region, deep (dashed = work through overlying tissue),
  // target (cyan) and avoid (red = bone / vessel / spine — never gun) shapes
  const MUSCLE_FIGS = {
    m_gastroc: { view: 'back', crop: FIG_CROP.lowerleg,
      target: MIRROR('<ellipse cx="43" cy="162" rx="2.7" ry="11"/>'),
      avoid: MIRROR('<circle cx="43" cy="147.5" r="2.6"/>') },
    m_soleus: { view: 'back', crop: FIG_CROP.lowerleg, deep: true,
      target: MIRROR('<ellipse cx="43.2" cy="180" rx="2.3" ry="9.5"/>'),
      avoid: MIRROR('<circle cx="43.3" cy="197" r="2"/>') },
    m_tibant: { view: 'front', crop: FIG_CROP.lowerleg,
      target: MIRROR('<ellipse cx="41.9" cy="168" rx="1.8" ry="15"/>'),
      avoid: MIRROR('<path d="M44.6 153 L45.7 190" fill="none"/>') },
    m_quads: { view: 'front', crop: FIG_CROP.thigh,
      target: MIRROR('<ellipse cx="41.3" cy="122" rx="5.2" ry="17.5"/><ellipse cx="44.6" cy="140.5" rx="2.1" ry="3.6"/>'),
      avoid: MIRROR('<circle cx="42.3" cy="150.5" r="2.5"/><circle cx="36.2" cy="98.5" r="2.1"/>') },
    m_hams: { view: 'back', crop: FIG_CROP.thigh,
      target: MIRROR('<ellipse cx="41.8" cy="123" rx="4.9" ry="16.5"/>'),
      avoid: MIRROR('<circle cx="43" cy="147.5" r="2.6"/>') },
    m_adductor: { view: 'front', crop: FIG_CROP.thigh,
      target: MIRROR('<ellipse cx="46.6" cy="123" rx="2.5" ry="13.5" transform="rotate(6 46.6 123)"/>'),
      avoid: MIRROR('<circle cx="46.8" cy="106.5" r="2.9"/>') },
    m_glutemax: { view: 'back', crop: FIG_CROP.pelvis,
      target: MIRROR('<ellipse cx="42" cy="96.5" rx="6.8" ry="8.6"/>'),
      avoid: NOGO_SPINE(84, 101) },
    m_glutemed: { view: 'back', crop: FIG_CROP.pelvis,
      target: MIRROR('<ellipse cx="37.5" cy="90.3" rx="4" ry="4.8" transform="rotate(-18 37.5 90.3)"/>'),
      avoid: MIRROR('<circle cx="34.6" cy="101" r="2.2"/><path d="M34.2 86.5 C38 84.6 42 83.6 45.6 83.3" fill="none"/>') },
    m_piriformis: { view: 'back', crop: FIG_CROP.pelvis, deep: true,
      target: MIRROR('<ellipse cx="40.8" cy="96.3" rx="5.4" ry="2.5" transform="rotate(-12 40.8 96.3)"/>'),
      avoid: NOGO_SPINE(84, 101) },
    m_tfl: { view: 'front', crop: FIG_CROP.pelvis,
      target: MIRROR('<ellipse cx="36" cy="96" rx="2.7" ry="4.9" transform="rotate(14 36 96)"/>'),
      avoid: MIRROR('<circle cx="38.6" cy="89.5" r="1.9"/>') },
    m_psoas: { view: 'front', crop: FIG_CROP.pelvis, deep: true,
      target: MIRROR('<ellipse cx="45.8" cy="92.5" rx="2.4" ry="8.8" transform="rotate(8 45.8 92.5)"/>'),
      avoid: MIRROR('<circle cx="46.8" cy="104" r="2.4"/>') },
    m_lats: { view: 'back', crop: FIG_CROP.torso,
      target: MIRROR('<path d="M34.4 48 C33.6 56 35.2 65 38.2 71.5 C40.8 76.5 44 79.5 46.8 81.5 C47.4 74 46.8 64 44.8 56.5 C43 50.5 38.8 48 34.4 48 Z"/>'),
      avoid: NOGO_SPINE(40, 85) },
    m_ql: { view: 'back', crop: FIG_CROP.lumbar, deep: true,
      target: MIRROR('<rect x="40.8" y="73" width="4.2" height="14" rx="2.1"/>'),
      avoid: NOGO_SPINE(62, 96) + MIRROR('<path d="M43 70.5 C40.5 69.6 38.5 68.2 37 66.4" fill="none"/>') },
    m_thoracic: { view: 'back', crop: FIG_CROP.torso,
      target: MIRROR('<rect x="45.5" y="37" width="2.9" height="33" rx="1.45"/>'),
      avoid: NOGO_SPINE(34, 74) },
    m_uppertrap: { view: 'back', crop: FIG_CROP.shoulders,
      target: MIRROR('<ellipse cx="37.5" cy="31" rx="7.3" ry="2.9" transform="rotate(-14 37.5 31)"/>'),
      avoid: NOGO_SPINE(21, 33) + MIRROR('<circle cx="43.4" cy="24.5" r="1.6"/>') },
    m_levator: { view: 'back', crop: FIG_CROP.shoulders, deep: true,
      target: MIRROR('<ellipse cx="44" cy="34" rx="1.7" ry="6" transform="rotate(20 44 34)"/>'),
      avoid: NOGO_SPINE(21, 33) },
  };
  function muscleFig(id, full) {
    const m = MUSCLE_FIGS[id];
    if (!m) return null;
    const c = full ? [14, 1, 72, 211] : m.crop;
    const svg = `<svg class="mfig" viewBox="${c.join(' ')}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g class="mf-body">${FIG_BODY}${m.view === 'back' ? FIG_SPINE : ''}</g><g class="mf-target${m.deep ? ' deep' : ''}">${m.target}</g><g class="mf-avoid">${m.avoid || ''}</g></svg>`;
    return { svg, view: m.view };
  }

  /* ------------------------------ guide cards ------------------------------ */
  // each: {id, icon, color, title, sub, evi('strong'|'medium'|'weak'), body(html)}
  const RXC = window.Vital.RxCore;   // the clinician-prescribed home program (rx-core.js, loaded before this file)
  const GUIDE = [
    {
      // a sample clinician-prescribed home program for a lumbar disc injury; the warn callout is
      // ours — where the prescription and the training plan's spine rules disagree
      id: 'rx', icon: 'stethoscope', color: '#f87171', title: 'Rehab program · Lumbar disc', sub: 'Clinician-prescribed home program (sample prescription)', evi: 'medium',
      body: `
        <p><b>Diagnosis</b> (from a physical exam; the sheet names no disc level and mentions no imaging):</p>
        <ul>
          <li><b>Lumbar disc injury:</b> the outer fibers of one lumbar disc are strained or worn, and the soft core bulges outward under pressure, like a weakened inner tube. It causes low-back pain; when it presses on a nerve, the pain can radiate into the buttock or leg (sciatica). The sheet notes that about 97% of disc bulges and sciatica can be managed conservatively.</li>
          <li><b>Lower crossed syndrome:</b> tight hip flexors and low-back muscles, weak abs and glutes; the pelvis tips forward and the low back sways. Long hours of sitting are the main driver. Treatment = stretch what's tight, strengthen what's weak, get up often, fix your workstation.</li>
        </ul>
        <h4>Prescription (Today · the "Rehab program" card times and checks off each move)</h4>
        <p>The idea: <b>prone press-ups</b> use repeated extension to pull symptoms toward the middle of the low back; <b>psoas stretch, cat-cow and thoracic rotation</b> loosen what's tight; <b>glute bridge, clamshell, fire hydrant and hip alphabet</b> wake up the weak glute max / glute med.</p>
        <table class="dtable"><thead><tr><th>Move</th><th>Dose</th><th>How often</th></tr></thead><tbody>
          ${RXC.NOW.map((e) => `<tr><td><b>${e.zh}</b></td><td>${e.dose}</td><td>${RXC.freqText(e)}</td></tr>`).join('')}
        </tbody></table>
        <p class="tiny muted">General rules (from the prescription): 4–5 times a week (moves with their own frequency follow the table); do both sides; move slowly, within a fairly comfortable range; keep good posture and breathe normally, no breath-holding; if a move sets off an acute flare → stop it or swap it; stop any move that causes pain or radiating symptoms. The glute bridge is dosed as 3 × 45 s but its notes say 3 × 10 reps; the timer uses the 45 s hold — confirm at your next visit.</p>
        <h4>Is it going the right way?</h4>
        <ul>
          <li class="yes"><b>Leg pain moving toward the middle of the low back</b> (centralization) → a good sign, keep going.</li>
          <li class="no"><b>Pain moving down the leg, or new leg symptoms</b> → stop the press-ups and tell your clinician at the next visit.</li>
          <li>Each day, tap your back pain 0–10 and any leg changes on the card, so you can show your clinician the trend (it's the same record as the "Back flare" card).</li>
        </ul>
        <h4>Next stage (start only when your clinician says so)</h4>
        <p>${RXC.NEXT.map((e) => e.zh).join(', ')}, 5 days a week. Once your clinician clears you, turn on "My clinician cleared me to start" in the card; keep doing the current moves unless your clinician says otherwise.</p>
        <h4>Daily life</h4>
        <ul>
          <li><b>Lying down / getting up:</b> to lie down, sit on the edge of the bed with your arms at your sides, tip your whole body onto your side with knees bent about 45°, then bring your feet up or roll onto your back. To get up, lie on your side with knees bent and push yourself up to sitting with your hands while your legs swing down off the bed.</li>
          <li><b>Lifting:</b> right after getting up, or after long sitting or bending, don't bend to lift anything heavy — move around first. Stand close and square to the object, feet shoulder-width apart; squat with your knees and hips — imagine a fluorescent tube strapped between your head and hips that must not snap; tuck your chin. Drive your hips forward and straighten your legs slowly to stand, keeping the load close (between hips and chest); don't twist — turn by moving your feet. For small items use the "golfer's pick-up": one leg lifts back, back stays straight, body leans forward, one hand on your thigh or something sturdy.</li>
          <li><b>Getting in and out of a car:</b> stand with your back to the seat and your legs close to the car, then lower yourself slowly, holding the door and the frame; head in first, knees together as if taped, abs braced (as if about to take a punch), and turn in as one unit — no twisting or bending at the waist. To get out, slide the seat all the way back and raise the steering wheel, scoot to the edge, swing out as one unit with knees together, feet down shoulder-width apart, hold the door frame, lean forward without bending at the waist, brace, and drive your hips forward to stand. On long drives, stop often for breaks.</li>
          <li><b>Sitting:</b> put a lumbar roll or rolled towel just above your belt line (where the low back curves in most) and sit all the way back in the chair; knees slightly below hips; don't sit on your wallet. If the roll feels wrong, change its thickness / position, or leave it out for now.</li>
          <li><b>Workstation:</b> top line of the screen about 15° below eye level; shoulders relaxed, elbows at 90°, wrists straight, forearms off hard edges; keep things you use often within reach; use a headset for calls. <b>Every 20 minutes, get up and move for 10 seconds</b> (a few steps, a stretch, a "plus sign" with your head). Standing desk: head, neck, trunk and legs in one line, shoes with arch support, and a footrest about 10% of your height to switch feet on. Now and then use the "Brugger relief position": sit on the front edge of the chair, toes turned out, weight on your legs, pelvis tipped forward, chest up, arms hanging with palms turned out, shoulder blades squeezed back, and take a few deep breaths.</li>
          <li><b>Coughing / sneezing:</b> keep your back straight, bend your knees, and brace a hand on a wall or counter.</li>
        </ul>
        <div class="callout warn"><span>${Icons.alert}</span><div><b>Where this differs from the training plan's spine rules (ask your clinician):</b>
          <ul style="margin:6px 0 0">
            <li><b>Press-ups take the low back into full extension, with overpressure.</b> Extension cuts both ways: a bulge at the back of the disc may move back in, but the facet joints behind it get compressed and the foramina (the nerve exits) narrow. If your imaging shows facet degeneration or foraminal narrowing, or leaning back makes your symptoms worse, bring the original radiology report to your clinician and ask: ① Have you seen my imaging? ② With facet degeneration and narrowed foramina, are loaded press-ups OK, or should I start unloaded, or only push up halfway? ③ What do I switch to if extension makes things worse? Until then, follow the prescription and go by your response: back or leg symptoms easing and moving toward the middle → continue; local sharp pain in the back getting worse, or one leg's pain getting worse → stop and tell your clinician.</li>
            <li><b>The relief routine behind the "Back flare" switch is flexion-biased</b> (knee hugs, child's pose) — the opposite direction of press-ups. Ask your clinician before doing both.</li>
            <li>The glute bridge (extension), hip alphabet (straight-leg raise) and the sagging half of cat-cow break the training plan's spine rules. They are prescribed, so follow the prescription; the plan's rules stay as they are and still only govern weekly strength training.</li>
            <li>The program holds bird-dog and dead bug until your clinician gives the go-ahead, yet Lower B includes dead bug (heel taps) and the core circuit has both bird-dog and dead bug; the lower-body days' weighted crunch is loaded lumbar flexion. Ask at the next visit whether these are OK for now.</li>
          </ul></div></div>
        <div class="callout danger"><span>${Icons.stethoscope}</span><div><b>Tell your clinician / get care right away (from the prescription):</b> increasing weakness or numbness in the legs or groin, loss of bladder or bowel control, fever. <b>General advice:</b> no clear improvement after 4–6 weeks, or leg symptoms that won't go away → get re-assessed by orthopedics / sports medicine / a physical therapist.</div></div>`,
    },
    {
      id: 'physique', icon: 'strength', color: 'var(--strength)', title: 'Physique plan · Muscle + thicker abs', sub: 'The reasoning behind the Plan tab', evi: 'medium',
      body: `
        <p><b>The goal is two things:</b> ① build thicker muscle (chest, shoulders, back, arms, legs — and the rectus abdominis itself); ② get body fat low enough to see it. <b>Weighted ab work makes the abs thicker; low body fat reveals them</b> — you need both. Planks and hundreds of bodyweight crunches mostly train endurance.</p>
        <h4>The week (home equipment is enough)</h4>
        <table class="dtable"><tbody>
          <tr><td style="white-space:nowrap"><b>Mon</b></td><td>Upper A · Push: weighted dips, feet-elevated push-ups, weighted pull-ups, pike push-ups, lateral raises, floor skull crushers</td></tr>
          <tr><td style="white-space:nowrap"><b>Tue</b></td><td>Lower A + Core A (isometric legs): wall sit (dumbbells on the thighs), Nordic curl, banded hip-abduction hold, two-leg calf raise; floor weighted crunch + plank, side plank</td></tr>
          <tr><td style="white-space:nowrap"><b>Wed</b></td><td>Easy run, 6 km (Zone 2)</td></tr>
          <tr><td style="white-space:nowrap"><b>Thu</b></td><td>Upper B · Pull: weighted pull-ups (the day's focus), chin-ups, bent-hip inverted rows, weighted push-ups, lateral raises, curls</td></tr>
          <tr><td style="white-space:nowrap"><b>Fri</b></td><td>Lower B + Core B (isometric legs): seated knee-extension hold, wall sit, supine heel press, banded hip-abduction hold, seated calf raise; floor weighted crunch, dead bug (heel taps), McGill curl-up</td></tr>
          <tr><td style="white-space:nowrap"><b>Sat</b></td><td>Long easy run / tempo run (alternating weeks). On the bike, a 6-week cycle: long · tempo · long · Zone 5 intervals · long · deload</td></tr>
          <tr><td style="white-space:nowrap"><b>Sun</b></td><td>Rest</td></tr>
        </tbody></table>
        <p class="tiny muted">Neck, tendon and massage-gun sessions still use the Timer. The old daily 100 push-ups / 20 pull-ups are now an optional challenge (the daily 50 squats are gone): piling on more reps only trains endurance — to get thicker, what counts is "how much stronger have I gotten in the last 3 months".</p>
        <h4>Reps vs. timed: you need both</h4>
        <ul>
          <li><b>Dynamic upper-body and ab moves → weight × reps</b>: 3–4 sets × 6–15 reps, 60–180 s between sets — not 5 s.</li>
          <li><b>Legs → isometric holds, timed</b>: no squats, no lunges, no leg raises. Hold a wall sit for 45–75 s; push into a band / chair seat that doesn't move (knee extension, heel press, knee push-out) for 20–30 s at a time, at 70–80% effort or more. The last 10 s of each set should be clearly hard, or you're just killing time.</li>
          <li><b>Core stability moves → timed</b>: plank and side plank, 2–4 sets × 30–60 s each (down from 5 sets).</li>
        </ul>
        <h4>Can isometric leg work build muscle?</h4>
        <ul>
          <li><b>Yes — if you push hard enough, long enough, with the muscle lengthened.</b> In a review of isometric training (26 studies), muscle grew about 0.8% a week; in a few head-to-head comparisons, quad growth was close to dynamic training (12 weeks: +4.5% vs +5.6%), and in trained people, long-length isometrics did about as well as full-range knee extensions.</li>
          <li><b>Dose:</b> about 70–75% of max force, 20–30 s per hold, 80–150 s total per muscle per session. Sustained holds beat short pulses (4 × 30 s grew quad cross-section by 10%; the same total time as 40 × 3 s did nothing significant).</li>
          <li><b>Angle:</b> training at about 90° of knee bend (muscle lengthened) gives roughly twice the growth of the straight-leg position, and the strength carries over to the whole range — so wall sits go down to thighs parallel, and knee-extension holds are also done at 90°.</li>
          <li><b>Why both kinds:</b> a bodyweight wall sit is estimated at only 35–50% of max quad force (not directly measured; a bit more with two 20 lb dumbbells on the thighs), so it works by "holding long, close to failure"; pushing into a band lets you use as much force as you like, with no dumbbell cap. Both build muscle.</li>
          <li><b>The honest weak spot:</b> the glute max's main job is hip extension (hip thrusts, deadlifts, squats), and those are all gone; glute stimulus now comes from wall sits, knee push-outs, heel presses and cycling, which is on the low side. Evidence for hamstring isometrics is also thinner than for quads, so the Nordic curl stays. Most isometric studies use dynamometers and untrained people; the home version is a reasonable extrapolation.</li>
          <li><b>A side benefit:</b> isometric training lowers blood pressure more than any other type of exercise (pooled from 270 trials, about −8 / −4 mmHg), with the wall sit ranked first. Blood pressure rises briefly while you push: <b>keep breathing, don't hold your breath</b>, and build up force over 1–2 s.</li>
        </ul>
        <h4>Auto-progression (double progression)</h4>
        <ul>
          <li>Hit the top of the rep range on every set → go up one weight step and climb again from the bottom of the range. E.g. 10 lb × 20/20/20 → 15 lb × 12…</li>
          <li>Already on the heaviest dumbbell (20 lb) → <b>3 s eccentric → 2 s pause at bottom → 1½ reps</b>; still progressing on all of those means it's time to buy adjustable dumbbells.</li>
          <li>Isometric moves: full time on every set → +5 s; at the time cap → one dumbbell step up and the time goes back to the bottom; dumbbells maxed out too → a harder variation (e.g. wall sit with 70% of your weight shifted to one side → all of it on one side, both feet still on the floor).</li>
          <li>After each exercise, tap how it felt: <b>Easy / Just right / To failure</b>. Most sets should be "Just right" (1–2 reps left).</li>
          <li>Week 6 of every 6 is a deload; on a WHOOP red day, drop one set and don't add weight.</li>
        </ul>
        <h4>Eating</h4>
        <ul>
          <li>Protein <b>120–160 g</b> a day; calories = maintenance + 200–300 kcal. Add carbs on run / ride days, or the exercise eats the surplus.</li>
          <li>Watch the <b>7-day average morning weight</b>; aim for +0.1–0.2 kg a week (+0.5–0.7 kg a month). Two weeks with no gain → +100–150 kcal; waist growing faster than chest / arms → pull back a little.</li>
          <li>The year: a slow lean bulk for the first 9–10 months, then a 2–3 month cut to lose 2–3 kg and show the abs.</li>
        </ul>
        <h4>Protecting the back (for lumbar stenosis or a disc injury, in a back that gets worse when you lean back)</h4>
        <ul>
          <li class="no"><b>No extension moves at all:</b> Roman-chair back extensions, prone back extensions, arch push-ups, reverse planks, bird-dogs, hip thrusts / glute bridges, deadlifts / hip hinges, overhead triceps extensions, wall handstand push-ups, straight-body inverted rows. Lumbar extension narrows the spinal canal and the foramina — in the published stenosis rehab protocols we found, the only thing explicitly banned is "extension / hyperextension".</li>
          <li class="no"><b>No leg raises at all:</b> straight / bent-knee leg raises, hanging knee raises, reverse crunches, flutter kicks, hollow holds, side-lying leg raises. A leg raise is the iliopsoas pulling on L1–L5 (a hanging knee raise puts about 2,500 N of compression on the lumbar spine).</li>
          <li class="no"><b>No squats / lunges at all:</b> squats, box squats, belt squats, lunges, split squats, step-ups, every single-leg standing move (single-leg squats, single-leg calf raises), and loaded carries. This rule is stricter than the literature: some rehab protocols keep assisted bodyweight squats and lunges; this plan drops them all to stay on the safe side.</li>
          <li class="yes"><b>Legs go isometric:</b> back against a wall (wall sit), back against a chair (seated knee extension), back on the floor (heel press, banded knee push-out) — the trunk is always supported, so the low back never has to hold its position under a moving load. The only dynamic leg move kept is the <b>Nordic curl</b>: of the remaining moves it works the spinal erectors hardest (about 33–65% of max contraction), so keep the hips slightly bent (about 20°), and the rep ends the moment the low back arches.</li>
          <li class="yes"><b>Core:</b> the floor weighted crunch builds a thicker rectus abdominis (feet on the floor, low back on the floor) — it's the only move here that really grows the abs, so do it every Tuesday and Friday: 3–4 sets × 10–15 reps, stopping 0–2 reps short of failure. Once you max out the 20 lb dumbbell, don't add weight — move the dumbbell above your forehead (roughly doubles the lever arm), then add slow lowering and a pause at the top. The top picks on online "best ab exercises" lists (ab-mat crunch, cable crunch facing away from the stack, reverse crunch, Garhammer raise) either start with the low back extended or are leg raises — both are out here; the extra growth from "stretched-position" training is small in studies, and there's no data for abs. No crunches within 1–2 hours of getting up; after long sitting, walk 5 minutes first. Do planks in the "posterior pelvic tilt" version — the tilt roughly doubles upper-ab activation (27→55%) while the spinal erectors stay at just 5–7%; add McGill curl-ups, side planks and dead bugs (heel taps / floor slides only). Brace by "tightening all the way around", not by "sucking in".</li>
          <li><b>The three guided circuits are exceptions:</b> the three rules above govern the 4 weekly strength sessions. The guided circuits on Today keep their original moves, and you pick which ones to do each day: the "Core endurance circuit" is the original 19 (prone back extension, arch push-up, reverse plank, bird-dog and donkey kick are extension moves; lying leg raise, flutter kicks, hollow hold and hanging knee raise are leg raises); "Guided legs" and "Tendon rehab" are the original moves plus new isometric versions (slider bridge and long-lever bridge are extension moves, farmer's carry and backward sled drag are loaded carries, the side-plank leg lift is a leg raise). While the Back flare switch is on, the moves in the core and leg circuits that load the back are locked.</li>
          <li><b>The Rehab program is an exception:</b> the "Rehab program" on Today is a clinician-prescribed home program (sample prescription) that includes press-ups (full extension), glute bridges (extension) and the hip alphabet (straight-leg raise). Follow the prescription — the three rules above only govern strength training; the differences, and questions for your clinician, are in "Rehab program · Lumbar disc".</li>
          <li class="yes"><b>Upper body:</b> do pull-ups and dips in a "hollow body" position (pelvis tucked, legs slightly in front, don't hook your legs behind you). A pull-up is not traction — at the top the lumbar spine takes about 2,700–2,900 N of compression, so not arching matters more than anything. For push-ups, wear the backpack high (load the shoulder blades, not the low back) and stop as soon as the low back sags. Do inverted rows with the hips bent, and train triceps lying down.</li>
          <li class="yes">Low back / leg discomfort after a run → swap in the same time on the bike or walking uphill (flexed postures are friendlier).</li>
        </ul>
        <h4>Back flare mode (the switch on Today / Plan)</h4>
        <ul>
          <li>When it's on: standing loaded holds (wall sit), Nordic curls, standing calf raises, weighted crunches, plank / full side plank, and moves with weight hung on the body all come out — replaced by versions done lying / seated: seated knee-extension hold, supine heel press, banded hip-abduction hold, seated calf raise, McGill curl-up, dead bug, bent-knee side plank, incline push-ups; pull-ups / dips lose the added weight; cardio becomes 10–20 min of easy cycling or a few 5–10 min walks. Upper-body moves that don't load the back keep progressing as normal.</li>
          <li>Each day, tap your back pain 0–10 and leg symptoms on the card → traffic light: 🟢 OK to add · 🟡 hold · 🔴 back off to just the Relief routine for 2–3 days.</li>
          <li>3 days in a row at ≤ 2/10 with no leg symptoms, and you can walk 30 min and sit 30–45 min without leg symptoms → switch it off. Back-loading moves come back in two steps: first unweighted with one set fewer; then at the pre-flare weight; after that, progress as usual.</li>
          <li class="no">Numbness in the saddle area, trouble urinating / with bowel movements, weakness in both legs, or a foot that's getting harder to lift → go straight to the ER.</li>
        </ul>
        <div class="callout info"><span>${Icons.info}</span><div><b>Realistic expectations:</b> after a year, clearly visible abs, noticeably bigger shoulders and arms and an overall "trained" look are very likely; the thick chest and wide upper body of a typical goal photo usually take 2–3 years. The number of ab segments, their symmetry and where the lines fall are genetic. Track progress with three strength benchmarks: <b>weighted pull-up +20 kg × 5 · weighted dip +30 kg × 8 · weighted push-up +20 kg × 12</b>.</div></div>`,
    },
    {
      id: 'aerobic', icon: 'aerobic', color: 'var(--move)', title: 'Cardio', sub: 'The core engine for healthy blood vessels', evi: 'strong',
      body: `
        <p><b>Why:</b> aerobic exercise directly improves the lining of your blood vessels (endothelial function) and nitric oxide (NO), which keep blood flowing well.</p>
        <h4>The exact prescription (copy it)</h4>
        <ul>
          <li><b>Frequency:</b> 4× a week · <b>Each session:</b> 40 min · <b>Total:</b> about 160 min/week</li>
          <li><b>Intensity:</b> moderate to vigorous — "you can talk but not sing", or 70–85% of max heart rate</li>
          <li><b>Type (rotate freely):</b> brisk walking, jogging, swimming, elliptical, jump rope, rowing machine</li>
        </ul>
        <div class="callout info"><span>${Icons.heart}</span><div>Your target heart-rate zone is calculated automatically from your age on the Me tab.</div></div>
        <h4>Making it happen</h4>
        <ul>
          <li>No exercise habit yet? Start with brisk walking — in week 1, just reaching the bottom of your zone is enough. Don't jump straight into running.</li>
          <li>Check your heart rate with a watch / phone to make sure you're really in the zone.</li>
          <li>Book a fixed time slot and treat it like a meeting you can't cancel. The current version: runs on Wednesday and Saturday + any rides / brisk walks, adding up to about 150 min a week (see the Plan tab).</li>
        </ul>`,
    },
    {
      id: 'diet', icon: 'diet', color: 'var(--diet)', title: 'Diet', sub: 'Mediterranean diet + nitric-oxide foods', evi: 'strong',
      body: `
        <p><b>Why:</b> the Mediterranean diet is backed by RCTs; it works by lowering inflammation, improving blood-vessel health and raising arginine / NO. It's a slow lever — give it 8–12 weeks alongside exercise.</p>
        <h4>Eat more</h4>
        <ul>
          ${DIET.more.map((m) => `<li class="yes"><b>${m.e} ${m.t}</b> — ${m.d} · <span style="color:var(--good)">${m.freq}</span></li>`).join('')}
        </ul>
        <h4>Eat less / avoid</h4>
        <ul>${DIET.less.map((x) => `<li class="no">${x}</li>`).join('')}</ul>
        <h4>A sample day (copy it as is)</h4>
        <table class="dtable"><tbody>
          ${DIET.meals.map((m) => `<tr><td style="white-space:nowrap"><b>${m.k}</b></td><td>${m.v}</td></tr>`).join('')}
        </tbody></table>`,
    },
    {
      id: 'sleep', icon: 'sleep', color: 'var(--sleep)', title: 'Sleep', sub: 'The hidden recovery switch', evi: 'strong',
      body: `
        <p><b>Why:</b> muscle grows while you recover — sleeping enough is part of training, and it's free.</p>
        <p><b>Exact target:</b> <b>7–8 hours</b> a night (more isn't better; over 9 hours is actually worse).</p>
        <h4>Checklist</h4>
        <ul>
          <li>Keep a fixed <b>wake-up</b> time (it matters more than a fixed bedtime), and keep weekends within 1 hour of it.</li>
          <li>No phone / computer / bright light in the last hour before bed.</li>
          <li>Bedroom: <b>dark, quiet, cool</b> (18–20 °C / 64–68 °F).</li>
          <li>No caffeine in the 6 hours before bed; don't use alcohol to fall asleep (it wrecks deep sleep).</li>
          <li>Those 160 minutes of weekly cardio improve sleep too — a virtuous cycle.</li>
        </ul>
        <div class="callout warn"><span>${Icons.alert}</span><div><b>Check for sleep apnea (OSA):</b> loud snoring, waking up gasping, daytime sleepiness, a partner noticing pauses in your breathing → get a sleep study; if it's confirmed, CPAP treatment helps.</div></div>`,
    },
    {
      id: 'strength', icon: 'strength', color: 'var(--strength)', title: 'Strength training + weight loss', sub: 'The supporting engine', evi: 'medium',
      body: `
        <p><b>Why strength training:</b> training the big muscle groups improves body composition — more muscle, less fat.</p>
        <h4>How</h4>
        <ul>
          <li>Follow the <b>4-day upper / lower split</b> on the Plan tab (4 sessions a week — more than the old 2–3, because the goal is building muscle)</li>
          <li>3–4 sets of 6–15 reps per exercise; the app decides when to add weight / reps / sets</li>
        </ul>
        <h4>Weight loss (only if you're overweight)</h4>
        <ul>
          <li>Aim to lose <b>5–10%</b> of your current weight</li>
          <li>How = a moderate calorie deficit from diet + exercise, not crash dieting</li>
          <li>Pace: 0.25–0.5 kg a week, slow and steady</li>
        </ul>`,
    },
    {
      id: 'stress', icon: 'mind', color: 'var(--mind)', title: 'Quit smoking + manage stress', sub: 'Take your foot off the brake', evi: 'strong',
      body: `
        <p><b>Why quit smoking:</b> smoking directly damages your blood vessels, and they start to recover soon after you quit.</p>
        <ul>
          <li>Set a quit date; use nicotine replacement, or ask a doctor for stop-smoking medication.</li>
          <li class="no">E-cigarettes are harmful too — they're not a substitute.</li>
        </ul>
        <p><b>Why manage stress:</b> chronic stress keeps cortisol up and the fight-or-flight system switched on, which works against recovery.</p>
        <h4>How</h4>
        <ul>
          <li>10 minutes of mindfulness / breathing a day (it interrupts fight-or-flight arousal) — on Today, tap <b>Mindfulness / Breathing</b> and follow along: slow 4-6 breathing during the day, box breathing to steady yourself, 4-7-8 or a body scan at bedtime. Short on time? Do 3 minutes — log whatever you do.</li>
          <li>Regular exercise is itself the strongest stress reliever.</li>
        </ul>`,
    },
    {
      id: 'tendon', icon: 'tendon', color: 'var(--strength)', title: 'Tendon rehab principles', sub: 'Time · Tension · Frequency', evi: 'medium',
      body: `
        <p><b>Why:</b> tendons don't heal with rest, stretching, massage guns or ice — they heal with <b>heavy, sustained mechanical load</b>, which drives collagen remodeling.</p>
        <h4>The general protocol (copy it)</h4>
        <table class="dtable"><tbody>
          <tr><td><b>Time</b></td><td><b>30 s</b> per isometric hold / slow full-range rep (up to 45 s, but never drop the weight just to last longer)</td></tr>
          <tr><td><b>Tension</b></td><td>Load ≥ <b>70%</b> of max strength (about 7/10 effort); too light won't drive healing</td></tr>
          <tr><td><b>Sets</b></td><td><b>3–6 sets</b> per target area · <b>60–90 s</b> rest between sets</td></tr>
          <tr><td><b>Frequency</b></td><td><b>Every other day / 3× a week</b> — tendons need 36–48 hours to build collagen, so don't train them daily</td></tr>
        </tbody></table>
        <h4>Making it happen</h4>
        <ul>
          <li><b>Timing:</b> do these sets at the <b>very start</b> of your regular session.</li>
          <li><b>Nutrition hack:</b> <b>30–60 min</b> before (at most 1–2 hours), take <b>15 g of collagen / gelatin + vitamin C</b>.</li>
          <li><b>Train only the target joints:</b> in the guided session, switch off the moves you don't need and keep only your problem areas.</li>
        </ul>
        <div class="callout warn"><span>${Icons.alert}</span><div><b>Stick with it for at least 3 months</b> to see full remodeling; many people quit in month 1–2 because progress feels slow, and lose everything they'd gained. Once the pain is gone, move to <b>maintenance</b>: 3 sets × 30 s, 1–2 times a week (about 5 minutes) is enough to prevent a relapse.</div></div>`,
    },
    {
      id: 'massage', icon: 'massage', color: 'var(--sleep)', title: 'Massage gun: full-body map', sub: 'Adapted for a back that doesn\'t tolerate extension', evi: 'weak',
      body: `
        <p><b>In one line:</b> almost every big muscle can be loosened safely, but three rules are unbreakable. A massage gun is a <b>recovery aid</b> (eases soreness / DOMS and improves mobility); <b>it can't fix a structural spine problem</b> — it supplements strength and mobility work, it doesn't replace it.</p>
        <div class="callout danger"><span>${Icons.alert}</span><div><b>Three unbreakable rules</b>
          <ul style="margin:6px 0 0">
            <li class="no">Never on the lumbar spine, spinous processes or vertebrae — only the muscles on either side (cushion head first choice around the low back)</li>
            <li class="no">Never on the front / sides of the neck (carotid and vertebral arteries, airway, nerves) — only the back of the neck and the top of the shoulders</li>
            <li class="no">If your lower back doesn't tolerate extension: for the iliopsoas / quads / glutes / QL, use <b>neutral-spine</b> positions (side-lying, seated, on your back with knees bent) — <b>never half-kneeling or lying flat on your stomach</b></li>
          </ul></div></div>
        <h4>Dose</h4>
        <table class="dtable"><tbody>
          <tr><td><b>Per spot</b></td><td>15–30 s (neck / beside the spine: ≤ 20 s per spot)</td></tr>
          <tr><td><b>Per muscle</b></td><td>1–2 min</td></tr>
          <tr><td><b>Before training</b></td><td>About 30 s per muscle, low–medium speed to wake it up, then dynamic moves</td></tr>
          <tr><td><b>After training / recovery</b></td><td>Up to 2 min per muscle, slower and gentler</td></tr>
          <tr><td><b>Frequency</b></td><td>≤ 2–3 times a day, ≤ about 15 min per session</td></tr>
        </tbody></table>
        <p class="tiny muted">Let the gun "float" on the surface — don't press hard; start every new area on the lowest speed. Glide along the muscle fibers about an inch per second, pausing briefly on sore spots.</p>
        <h4>Heads</h4>
        <p><b>Round</b> (all-purpose) · <b>Flat</b> (dense large muscles / near the ribs) · <b>Bullet / cone</b> (trigger points, ≤ 15–30 s per spot) · <b>Fork</b> (straddling the spine / either side of the Achilles) · <b>Cushion / soft</b> (bony / sensitive areas — first choice for the low back and thoracic spine).</p>
        <h4>Routines for riding and running</h4>
        <ul>
          <li><b>Pre-ride activation (~5–8 min · low–medium speed, 30 s per area):</b> quads (seated) → glutes (figure-4) → iliopsoas / TFL (side-lying) → calves, then dynamic moves.</li>
          <li><b>Pre-run activation:</b> calves → hamstrings → glutes → quads.</li>
          <li><b>Post-training / evening recovery (~10–15 min · 2 min per area · far to near):</b> calves → quads → hamstrings → glutes → iliopsoas / TFL, then upper traps + thoracic paraspinals to undo the riding posture.</li>
        </ul>
        <h4>Body map notes (by region · text version, including areas not on the map)</h4>
        <ul>
          <li><b>Neck:</b> only the back of the neck + upper traps / levator scapulae, low speed, soft head; <span class="no">scalenes, SCM and the front of the neck — hands only, never the gun</span>.</li>
          <li><b>Shoulders / upper back:</b> all three deltoid heads, infraspinatus / teres minor (either side of the scapular spine, not on the bony ridge), mid / lower traps and rhomboids (1–2 in from the spine); supraspinatus sits close to bone — light sweeps with the cushion head.</li>
          <li><b>Chest:</b> sweep the pecs from the breastbone out toward the shoulder, the pec minor gently; avoid the breastbone, collarbone and nipple tissue.</li>
          <li><b>Arms:</b> biceps / brachialis / triceps in circular sweeps, avoiding the elbow and the humerus; forearm flexors and extensors with the flat / cushion head, avoiding the wrist and elbow bones.</li>
          <li><b>Core / trunk:</b> lats (side-lying, arm overhead, to ease the pull on the low back), serratus anterior (light pressure, lower ribs), <b>QL</b> (side-lying / on your back with knees bent, light pressure, never on the spine / floating ribs); abs are low priority and can be skipped.</li>
          <li><b>Glutes / hips:</b> all done in a seated figure-4 / side-lying / on your back with knees bent — <span class="no">never in a bridge or prone with an arched back</span>. Glute max / glute med and min / piriformis (stop if pain radiates) / TFL.</li>
          <li><b>Thighs:</b> quads (seated / side-lying), hamstrings, adductors (stop before the groin); <b>don't hammer the IT band directly</b> — work the TFL / glutes / vastus lateralis instead.</li>
          <li><b>Lower legs / feet:</b> gastrocnemius / soleus / tibialis anterior (not on the shinbone) / peroneals; for the sole, loosen the calves first, then the arch (avoid the heel bone).</li>
        </ul>
        <div class="callout danger"><span>${Icons.stethoscope}</span><div><b>Absolute no-go zones / contraindications:</b> the front and sides of the neck, anywhere over a pulse / major artery, directly on the vertebrae, bony joints, acute injury / inflammation / bruising / broken skin, varicose veins, numb areas. With a history of DVT / blood clots, on blood thinners, or pregnant — get a doctor's OK first.
          <p style="margin:8px 0 0">"More is better" has a real injury record: someone who massaged both legs for nearly 10 minutes after riding every day developed severe <b>rhabdomyolysis</b> (Chen 2021); repeated use on the neck caused a <b>vertebral artery dissection</b> stroke (Sulkowski 2022). <b>Tingling / numbness / radiating pain in the leg → stop at once</b>; low-back pain lasting 5–7 days, or getting worse with rest → see a physical therapist first.</p>
        </div></div>
        <h4>Target-area map <span class="tiny muted" style="font-weight:400">cyan = target · dashed = deep · red = no-go / bony point</span></h4>
        <div class="mfig-grid">${MASSAGE.map((m) => { const f = muscleFig(m.id); return f ? `<div class="mfig-cell">${f.svg}<div class="nm">${f.view === 'back' ? 'Back' : 'Front'} · ${m.zh}</div></div>` : ''; }).join('')}</div>
        <p class="tiny muted">💡 Go to "Today · Massage gun" to time each muscle; the screen shows technique and safe-position tips for each one.</p>`,
    },
    {
      id: 'decomp', icon: 'inversion', color: '#2dd4bf', title: 'Spine decompression', sub: 'Dead hang · Inversion table · Decompression table — short-term relief, not treatment', evi: 'weak',
      body: `
        <p><b>In one line:</b> these 12 minutes are a <b>short-acting symptom-relief aid</b>; they can't replace flexion-based exercise and walking. If your back doesn't tolerate extension, or you have mild spinal stenosis: extension and axial loading narrow the spinal canal, so decompressing in <b>flexed, unloaded</b> positions makes mechanical sense — but the effect is short-lived: the height gained from 20 minutes of inversion is basically gone after 30–40 minutes of standing (Boocock 1990).</p>
        <h4>Prescription (defaults, adjustable in the guided session)</h4>
        <table class="dtable dc-table"><tbody>
          <tr><td><b>Dead hang</b></td><td>Hang 60 s / rest 60 s × 3 = <b>5 min</b>; come off the bar with 5–10 s of grip left each time (hanging 75% of the target counts); not enough grip → half-hang with your feet on a box</td></tr>
          <tr><td><b>Inversion table</b></td><td><b>2 min</b>; start at 20–30° and build up over weeks to <b>about 60° at most</b> — no need to hang fully upside down at 90°</td></tr>
          <tr><td><b>Decompression table</b></td><td><b>5 min</b> (up to 10 if tolerated); lie on your back with hips and knees bent; on a motorized table, start the pull at about 1/4 of body weight and never go past about half</td></tr>
          <tr><td><b>Order</b></td><td>Hang → invert → decompression table: finishing lying down makes it easy to roll onto your side to get up; doing it after training works well too</td></tr>
        </tbody></table>
        <h4>Doing it without hurting your back</h4>
        <ul>
          <li><b>Dead hang:</b> use a box to get on and off the bar — don't jump down; let the shoulders sink slightly, no shrugging; <b>knees slightly bent and a little forward, pelvis slightly tucked</b> — legs hanging straight pull the pelvis forward and arch the low back. On flare days, do the whole set as a half-hang with your feet on the box.</li>
          <li><b>Inversion table:</b> <span class="no">remove the "lumbar bridge" pad (it's built to push out the low-back curve)</span>; don't do sit-ups / back extensions or any other moves while inverted; breathe deeply and don't hold your breath (that pushes eye pressure up even more); when coming back up, pause near horizontal for a few breaths, and only unlock the ankles once you're steady. <b>Have someone with you the first time</b> — there are cases of cervical spinal cord injury from falling off an inversion table.</li>
          <li><b>Decompression table:</b> lie on your back with your knees propped up so the low back rests on the table; set the lumbar air cushion / support flat so it doesn't push into your back; buckle the pelvic belt at the top of the hip bones; don't grip the handles to fight the pull. At the end, release the pull and lie still for 1–2 minutes, then <b>roll onto your side and push up with your hands</b> — don't sit straight up.</li>
          <li class="no"><b>Stop immediately:</b> leg numbness / tingling getting worse or shooting down the leg, new weakness, sharp shoulder pain; while inverted: headache, eye pressure, blurred vision, dizziness / a racing heart, flashes or dark spots in your vision.</li>
        </ul>
        <h4>How strong is the evidence?</h4>
        <ul>
          <li><b>Traction overall (moderate quality; conclusion: basically ineffective):</b> a 2013 Cochrane review of 32 RCTs (2,762 people) found manual or mechanical traction had almost no effect on pain or function in low-back pain (including sciatica); "decompression tables" were no better than ordinary motorized traction.</li>
          <li><b>Inversion (weak):</b> Prasad 2012, a pilot RCT of only 24 people (disc herniation awaiting surgery): 77% of the inversion group avoided surgery vs 22%, but pain and function scores didn't differ — and the subjects didn't have spinal stenosis.</li>
          <li><b>Blood pressure / eye pressure when inverted (moderate; several small studies agree):</b> full inversion raises blood pressure by about 15–20 mmHg, <b>measurable within 2 minutes</b>; eye pressure roughly doubles (about 14 → 36 mmHg, into the glaucoma range). Shorter sessions don't avoid it — screening, controlling the angle and not holding your breath do.</li>
          <li><b>Bar hanging (no controlled studies):</b> the closest review, on "vertical traction", found only 3 low-quality RCTs.</li>
          <li><b>Specific to spinal stenosis (weak):</b> NASS guidelines rate traction as "insufficient evidence to recommend for or against"; only multimodal programs of manual therapy + exercise have moderate evidence (Ammendolia 2022).</li>
        </ul>
        <div class="callout danger"><span>${Icons.stethoscope}</span><div><b>Don't invert with:</b> high blood pressure (especially uncontrolled), glaucoma / high eye pressure, a history of retinal detachment or retinal vascular disease, macular degeneration, conjunctivitis, a history of raised intracranial pressure, heart / circulatory disease, a recent stroke or TIA, hiatal hernia / abdominal wall hernia, pregnancy, osteoporosis / a recent fracture / spinal injury, orthopedic hardware or intramedullary rods (including in the legs), blood thinners, a middle-ear infection.
          <p style="margin:8px 0 0"><b>Don't use traction / a decompression table with:</b> a spinal tumor or infection, osteoporosis, an acute fracture or spinal instability, spinal cord compression, acute inflammatory arthritis. <b>Ask a doctor first with:</b> pregnancy, an abdominal / inguinal hernia, aortic aneurysm, spondylolisthesis or past spine surgery.</p>
          <p style="margin:8px 0 0"><b>Emergency signs:</b> numbness in the saddle area or buttocks, loss of bladder / bowel control or unusual sensation there → go to the ER now.</p>
        </div></div>
        <p class="tiny muted">💡 Go to "Today · Spine decompression" to time each station: the timer pauses before each one while you get on the equipment, and the screen stays on while the in-app timer runs.</p>`,
    },
    {
      id: 'supp', icon: 'pill', color: 'var(--signal)', title: 'Supplements', sub: 'Extras, not the foundation', evi: 'medium',
      body: `
        <p><b>Supplements (moderate evidence; a nice-to-have):</b></p>
        <table class="dtable"><thead><tr><th>Supplement</th><th>Dose</th><th>Notes</th></tr></thead><tbody>
          ${SUPPLEMENTS.map((s) => `<tr><td><b>${s.n}</b></td><td>${s.dose}</td><td>${s.note}</td></tr>`).join('')}
        </tbody></table>
        <div class="callout warn"><span>${Icons.alert}</span><div><b>Tell your doctor before taking supplements</b>, especially if you take blood-pressure medication — the blood-pressure-lowering effects can add up.</div></div>`,
    },
  ];

  const QUOTES = [
    'Don\'t take on everything at once — it all collapses. Build the frame first, then add slowly.',
    'Today\'s cardio session is an investment in you, 6–8 weeks from now.',
    'A fixed wake-up time matters more than a fixed bedtime.',
    'Able to talk but not sing — that\'s your cardio intensity.',
    'Train abs like chest: get stronger and thicker, not hundreds of reps.',
    '"How much stronger am I than 3 months ago?" matters more than "How many did I do today?"',
    'Muscle grows while you recover — enough sleep and food is training too.',
    'Watch the 7-day average weight, not a single day.',
  ];

  /* --------------------------- core circuit (abs / obliques / lower-back / anti-rotation) --------------------------- */
  // The user's own list — the 19 moves this circuit has had since the first version. It was rewritten
  // twice in 2026-10 (spine-safe rebuilds) and put back on 2026-10-12 at the user's request: do not
  // swap, drop or reorder these because of the stenosis rules that govern the training plan.
  // `risk` (training.js RISK keys) is the only addition: it does nothing day to day, and locks the
  // move while the Back flare switch is on.
  const CORE = [
    { id: 'plank', zh: 'Plank', en: 'Plank', risk: ['ext'] },
    { id: 'reverseplank', zh: 'Reverse Plank', en: 'Reverse Plank', risk: ['ext'] },
    { id: 'glute', zh: 'Glute Squeeze', en: 'Pinch Butt' },
    { id: 'curlreach', zh: 'Curly Reach', en: 'Curly Reach' },
    { id: 'archpush', zh: 'Arch Push-up', en: 'Arch Push-up', risk: ['ext'] },
    { id: 'hollow', zh: 'Hollow Body Hold', en: 'Hollow Body Hold', risk: ['psoas'] },
    { id: 'sidetouch', zh: 'Side Touch', en: 'Side Touch' },
    { id: 'legraise', zh: 'Lying Leg Raise', en: 'Lying Leg Raise', risk: ['psoas'] },
    { id: 'flutter', zh: 'Flutter Kicks', en: 'Flutter Kicks', risk: ['psoas'] },
    { id: 'backext', zh: 'Prone Back Extension', en: 'Back Extension', risk: ['ext'] },
    // anti-rotation / diagonal stability
    { id: 'pallof', zh: 'Pallof Press', en: 'Pallof Press', risk: ['rot'] },
    { id: 'birddog', zh: 'Bird-Dog', en: 'Bird-Dog' },
    { id: 'deadbug', zh: 'Dead Bug', en: 'Dead Bug' },
    // glute activation, quadruped — one merged slot: 10 sets by default (sets override),
    // alternating Left/Right each set (alt), so 5 per side without two list entries
    { id: 'donkeykick', zh: 'Donkey Kick', en: 'Donkey Kick', sets: 10, alt: ['Left', 'Right'], risk: ['ext'], cue: 'On all fours, spine neutral; drive with the glute to kick back and up without letting the low back sag. Switch sides each set' },
    // lateral core + glute medius
    { id: 'sideplankL', zh: 'Side Plank + Clam · Left', en: 'Side Plank + Clam · L', risk: ['rot'] },
    { id: 'sideplankR', zh: 'Side Plank + Clam · Right', en: 'Side Plank + Clam · R', risk: ['rot'] },
    // decompression / gentle traction
    { id: 'hangingknee', zh: 'Hanging Knee Raise', en: 'Hanging Knee Raise', risk: ['psoas'] },
    { id: 'trunkrot', zh: 'Lower Trunk Rotation', en: 'Lower Trunk Rotation', risk: ['rot'] },
    { id: 'nineties', zh: '90/90 Hip Switch', en: '90/90 Hip Switch', risk: ['rot'], cue: 'Sit on the floor with both knees bent 90° and your torso tall; swing both knees together from side to side. The turn comes from the hips, not from rounding the back; you can prop lightly on your hands behind you' },
  ];

  /* --------------------------- back-flare relief routine (Relief routine) --------------------------- */
  // Shown while the Back flare switch is on: flexion-biased and unloaded, the stenosis rehab basics
  // (posterior pelvic tilt, knee-to-chest, child's pose, a nerve slider) plus low-effort holds.
  // Everything is done lying down; no bridge and no leg raise. Every move stays inside the pain-free range.
  const FLARE = [
    { id: 'rest9090', zh: '90/90 Supported Rest', en: '90/90 Supported Rest', cue: 'Lie on your back with your calves fully resting on a chair / sofa, hips and knees both about 90°; let the low back relax onto the floor and breathe slowly into your belly. The most relaxed position for the low back — two sets, about 1 minute in total' },
    { id: 'ppt', zh: 'Posterior Pelvic Tilt', en: 'Posterior Pelvic Tilt', cue: 'On your back, knees bent; as you breathe out, gently press the low back toward the floor (tailbone curls up slightly), hold 3 s, then relax. Don\'t lift your hips or hold your breath' },
    { id: 'kneechest', zh: 'Single Knee-to-Chest', en: 'Single Knee-to-Chest', alt: ['Left', 'Right'], cue: 'Hug one knee and slowly pull it toward your chest (the hands do the work, the leg stays relaxed), other knee bent with the foot on the floor; hold and breathe. If one side hurts, start with the other side' },
    { id: 'dkneechest', zh: 'Double Knee-to-Chest', en: 'Double Knee-to-Chest', cue: 'Hug both knees to your chest and let the low back stretch passively; you can rock gently back and forth' },
    { id: 'rockback', zh: 'Quadruped Rock-back', en: 'Quadruped Rock-back', cue: 'On all fours, slowly sit your hips back toward your heels with your hands staying put; hold 10 s (child\'s pose), then come back. Stop at a flat back on the way forward — don\'t let the low back sag' },
    { id: 'curlup', zh: 'McGill Curl-up', en: 'McGill Curl-up', cue: 'One knee bent, the other leg straight, hands under your low back; lift your head and shoulders just slightly off the floor, hold 7–8 s, lower and repeat' },
    { id: 'hipabd', zh: 'Hip-Abduction Hold', en: 'Hip-Abduction Hold', cue: 'On your back, knees bent, a belt / resistance band just above the knees; gently press the knees outward for 5–10 s, then relax. Only 50–60% effort' },
    { id: 'clam', zh: 'Clamshell', en: 'Clamshell', alt: ['Left', 'Right'], cue: 'Lie on your side with hips and knees bent and heels together; open the top knee, then close it. Don\'t let the pelvis roll back' },
    { id: 'heeldig', zh: 'Supine Heel-Press Hold', en: 'Supine Heel-Press Hold', cue: 'On your back with your calves on a sofa / chair seat (hips and knees about 90°); gently press the heels down and pull them toward your hips for 5–10 s, then relax. Keep your hips on the floor; only 50–60% effort' },
    { id: 'heeltap', zh: 'Dead Bug Heel Taps', en: 'Dead Bug Heel Taps', off: true, cue: 'On your back, hips and knees bent 90°, low back lightly on the floor; slowly lower one heel to tap the floor, then bring it back, alternating sides. Skip it if lifting the leg bothers the hip crease / front of the thigh' },
    { id: 'squeeze', zh: 'Pillow Squeeze', en: 'Pillow Squeeze', cue: 'On your back, knees bent, a pillow between your knees; squeeze hard for 5–10 s, then relax. Don\'t hold your breath' },
    // nerve sliders are optional (off by default): sliding, not stretching — stop if symptoms travel down the leg
    { id: 'slider', zh: 'Sciatic Nerve Slider (lying)', en: 'Sciatic Nerve Slider', alt: ['Left', 'Right'], off: true, cue: 'On your back, hold one thigh with both hands so the hip is bent 90°; straighten the knee as you look up at the ceiling, bend it as you tuck your chin — both ends move together, with only a mild pull. Stop if numbness / burning travels down the leg' },
    { id: 'femslider', zh: 'Femoral Nerve Slider (side-lying)', en: 'Femoral Nerve Slider', alt: ['Left', 'Right'], off: true, cue: 'Lie on your side with the working leg on top, hip in line with your body (don\'t push it back or arch the low back); bend the knee as you lift your head, straighten it as you lower your head, sliding slowly back and forth. Stop if tingling shoots down the front of the thigh' },
  ];

  /* --------------------------- legs circuit (the original five + isometric holds) --------------------------- */
  // Two lists merged on 2026-10-12 at the user's request: the five moves this circuit had from the first
  // version, then the holds added with the isometric leg days (training.js). Keep both halves.
  // `risk` uses training.js RISK keys — those moves are locked while the Back flare switch is on.
  const LEGS = [
    { id: 'sliderbridge', zh: 'Slider Leg Curl', en: 'Slider Leg Curl' },
    { id: 'wallsit', zh: 'Wall Sit', en: 'Wall Sit', risk: ['stand'], cue: 'Whole back against the wall, low back lightly pressing into it too; thighs level, knees about 90° (sit higher if it\'s too hard). Breathe slowly; stop if the low back comes off the wall' },
    // loaded carry — full-body deep stability
    { id: 'farmercarry', zh: "Farmer's Carry", en: "Farmer's Carry", risk: ['axial'] },
    // leg pump — knee & lower-back friendly locomotion
    { id: 'sledwalk', zh: 'Backward Sled Drag', en: 'Backward Sled Drag', risk: ['load'] },
    { id: 'uphillback', zh: 'Uphill Backward Walk', en: 'Uphill Backward Walk' },
    // isometric holds — push into something that does not move, the trunk propped by a chair back or the floor
    { id: 'kneeext', zh: 'Seated Knee-Extension Hold', en: 'Seated Knee-Extension Hold', cue: 'Sit firmly with your low back against the chair back; loop a strap around your ankle and the chair\'s back leg (or cross your ankles and push them against each other), knee bent about 90°, and push forward without moving' },
    { id: 'heeldig', zh: 'Supine Heel-Press Hold', en: 'Supine Heel-Press Hold', cue: 'On your back with your calves on a sofa / chair seat (hips and knees about 90°), low back on the floor; press the heels down hard while pulling them toward your hips. Keep your hips on the floor' },
    { id: 'hipabd', zh: 'Hip-Abduction Hold', en: 'Hip-Abduction Hold', cue: 'On your back, knees bent, a belt / resistance band just above the knees; press the knees outward and hold still. Pelvis stays put; don\'t lift your hips' },
    { id: 'squeeze', zh: 'Pillow Squeeze', en: 'Pillow Squeeze', cue: 'On your back, knees bent, a pillow between your knees; squeeze hard and hold. Don\'t hold your breath' },
    { id: 'calfhold', zh: 'Seated Calf-Raise Hold', en: 'Seated Calf-Raise Hold', cue: 'Sit on a chair with the balls of your feet on a book / step and a dumbbell resting just above the knees; first half: heels all the way down, hold there; second half: rise as high as you can and hold' },
  ];

  /* --------------------------- tendon rehab (heavy isometrics) --------------------------- */
  // Time · Tension · Volume — 30s hold @ ~70% max, 3–6 sets, rest 60–90s, every other day.
  // Only train your target joint(s); toggle the rest off. `cue` = the one key to do it right.
  // Lower body: five tendons have two entries since 2026-10-12 (merged at the user's request) — the
  // original move, then the propped-trunk hold added on 2026-10-11 under its own id. Keep both.
  // `zh` is the chip text: app.js counts body areas by the part before " · " and finds each move's
  // 3D demo by it (tendon-demo/exercises/*.js `label`, matched by findExerciseByLabel) — keep them in sync.
  const TENDON = [
    // —— lower body ——
    { id: 't_achilles', zh: 'Achilles · Johnson Raise', en: 'Achilles · Johnson Raise', cue: 'Balls of the feet firmly on a box, heels dropped to about 15° of dorsiflexion, a barbell for load; build force slowly and hold 30 s' },
    { id: 't_achilles_hold', zh: 'Achilles · Calf-Raise Hold', en: 'Achilles · Calf-Raise Hold', cue: 'Balls of both feet firmly on a step, one hand on the wall; hold with the heels dropped to about 15° of dorsiflexion, a dumbbell in the other hand for load; build force slowly and hold 30 s' },
    { id: 't_plantar', zh: 'Plantar · Toes-Up Raise', en: 'Plantar · Toes-Up Raise', cue: 'Toes propped up on a wedge / rolled towel; rise onto the balls of your feet and hold, so the tension lands on the sole' },
    { id: 't_patellar', zh: 'Patellar · Single-Leg Ext', en: 'Patellar · Single-Leg Ext', cue: 'Knee locked halfway between straight and 90°; push isometrically on one leg (or do a single-leg wall sit)' },
    { id: 't_patellar_seat', zh: 'Patellar · Knee-Ext Hold', en: 'Patellar · Knee-Ext Hold', cue: 'Sit back firmly against the chair, strap around the ankle and the chair\'s back leg, knee halfway between straight and 90°; push forward isometrically (or do a wall sit)' },
    { id: 't_hamstring', zh: 'Hamstring · Long-Lever Bridge', en: 'Hamstring · Long-Lever Bridge', cue: 'Walk the heels far out, away from your hips, lift the hips and hold; progress to single-leg, then heels raised' },
    { id: 't_hamstring_press', zh: 'Hamstring · Heel Press', en: 'Hamstring · Heel Press', cue: 'On your back with your calves on a sofa / chair seat (hips and knees about 90°), press the heels down hard while pulling them toward your hips; keep your hips on the floor' },
    { id: 't_adductor', zh: 'Adductor · Copenhagen', en: 'Adductor · Copenhagen', cue: 'Top leg on a bench, side plank with hips lifted, squeezing with the inner thigh; too hard → do it from your knees' },
    { id: 't_adductor_squeeze', zh: 'Adductor · Ball Squeeze', en: 'Adductor · Ball Squeeze', cue: 'On your back, knees bent, squeeze a ball / pillow hard between your knees; once that\'s easy, switch to the straight-leg version (ball between the ankles, legs on the floor)' },
    { id: 't_glutemed', zh: 'Glute Med · Side-Plank Lift', en: 'Glute Med · Side-Plank Lift', cue: 'Side plank while lifting the top leg, toes pointing slightly forward and down — that way it works the glute, not the hip flexors' },
    { id: 't_glutemed_abd', zh: 'Glute Med · Abduction Hold', en: 'Glute Med · Abduction Hold', cue: 'On your back, knees bent, a belt / resistance band just above the knees; press the knees outward. Pelvis stays put; don\'t lift your hips' },
    { id: 't_hipflexor', zh: 'Hip Flexor · Rock-Back', en: 'Hip Flexor · Rock-Back', cue: 'Feet anchored under something heavy; lean the trunk back slowly against the resistance and hold the tension' },
    // —— upper body ——
    { id: 't_biceps', zh: 'Biceps · Open-Can Raise', en: 'Biceps · Open-Can Raise', cue: 'Arm raised forward about 30°, thumb pointing out (open-can position), holding a dumbbell or pushing a fist into a wall; hold still' },
    { id: 't_cuff', zh: 'Rotator Cuff · Ext Rotation', en: 'Rotator Cuff · Ext Rotation', cue: 'Elbow tucked against your side and bent 90°; push the back of your hand out into a wall — an isometric external rotation' },
    { id: 't_supra', zh: 'Supraspinatus · Iso Lateral', en: 'Supraspinatus · Iso Lateral', cue: 'Straight arm pushing out sideways into a wall; keep pushing outward and hold' },
    { id: 't_triceps', zh: 'Triceps · Press-Down Hold', en: 'Triceps · Press-Down Hold', cue: 'Press the handle down and stop with the elbow at 90°; hold still while keeping the force on' },
    { id: 't_tennis', zh: 'Tennis Elbow · Wrist Ext', en: 'Tennis Elbow · Wrist Ext', cue: 'Forearm supported, palm down holding a dumbbell, hold a wrist extension; also twist a bar / club outward (supination)' },
    { id: 't_golfer', zh: "Golfer's Elbow · Dead Hang", en: "Golfer's Elbow · Dead Hang", cue: 'Hang and hold from a pull-up bar / hangboard; also twist a club inward (pronation)' },
  ];

  /* ------------------------------ neck (isometric) ------------------------------ */
  const NECK = [
    { id: 'nfwd', zh: 'Forward', en: 'Forward' },
    { id: 'nback', zh: 'Backward', en: 'Backward' },
    { id: 'nleft', zh: 'Left', en: 'Left' },
    { id: 'nright', zh: 'Right', en: 'Right' },
    { id: 'nup', zh: 'Up', en: 'Up' },
    { id: 'ndown', zh: 'Down', en: 'Down' },
    { id: 'ntwl', zh: 'Twist Left', en: 'Twist Left' },
    { id: 'ntwr', zh: 'Twist Right', en: 'Twist Right' },
  ];

  /* ------------- spine decompression (dead hang → inversion table → decompression table) ------------- */
  // Fixed order; durations live in profile.decomp. Cues are written for an extension-intolerant,
  // mild-stenosis lower back: slight posterior pelvic tilt, never arch / hyperextend the low back.
  // hint = config-row subtitle · setup = shown before the station starts · cue = during the hold ·
  // rest = between hangs · after = how to come off safely (shown at the next gate / the end)
  const DECOMP = [
    { id: 'hang', zh: 'Dead Hang', en: 'Dead Hang',
      hint: 'Hanging 75% of the target counts · come off early when your grip is nearly gone',
      setup: 'Step up from a box onto the bar, hands slightly wider than your shoulders; when you finish, step back onto the box — don\'t jump down',
      cue: 'Let the shoulders sink slightly, no shrugging; knees slightly bent and a little forward, pelvis slightly tucked, don\'t arch your back; breathe slowly, don\'t hold your breath. Grip nearly gone → step back onto the box',
      rest: 'Shake out your forearms and relax your shoulders; if your grip is nearly gone, do the next one as a half-hang with your feet on the box',
      after: 'Hang done — shake out your forearms and relax your shoulders' },
    { id: 'inv', zh: 'Inversion Table', en: 'Inversion Table',
      hint: 'Start at 20–30°, build up over weeks to about 60° at most',
      setup: 'Remove the lumbar bridge pad and lock the ankle clamps; have someone with you the first time, and try a small angle first to make sure you can get back up on your own',
      cue: 'Knees relaxed, not locked; don\'t arch your back or do any moves; breathe slowly and deeply, don\'t hold your breath. Headache, eye pressure, blurred vision or flashes, dizziness or a racing heart → come back up',
      rest: '',
      after: 'Inversion done — on the way back up, pause near horizontal for a few breaths, and get off only once you\'re steady' },
    { id: 'table', zh: 'Decompression Table', en: 'Decompression Table',
      hint: 'On your back, hips and knees bent · start with a light pull',
      setup: 'Lie on your back with your knees propped up so the low back rests on the table; set the lumbar air cushion / support flat, and buckle the pelvic belt at the top of the hip bones',
      cue: 'Relax all over and breathe slowly, don\'t hold your breath; don\'t grip the handles to fight the pull. Leg numbness or pain getting worse or shooting down → release the pull at once',
      rest: '',
      after: 'Decompression table done — release the pull and lie still for 1–2 minutes, then roll onto your side and push up with your hands; don\'t sit straight up' },
  ];
  const DECOMP_WARN = '<b>Don\'t invert with:</b> high blood pressure, glaucoma / high eye pressure / retinal disease, heart disease / a recent stroke, a hernia, pregnancy, osteoporosis / a recent fracture, orthopedic hardware, blood thinners. <b>Ask a doctor before using the decompression table with:</b> spondylolisthesis, spinal instability or past spine surgery. Leg numbness / radiating pain getting worse, or headache / eye pressure → stop at once; numbness in the saddle area / buttocks or loss of bladder / bowel control → go to the ER now.';

  window.Vital = window.Vital || {};
  Object.assign(window.Vital, { Icons, DIET, SUPPLEMENTS, GUIDE, QUOTES, CORE, FLARE, LEGS, TENDON, MASSAGE, NECK, DECOMP, DECOMP_WARN, muscleFig });
})();

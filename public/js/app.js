/* ============================================================
   app.js — SPA controller: router, views, sheets, interactions
   ============================================================ */
(function () {
  'use strict';

  const V = window.Vital;
  const { Store, Icons, Charts } = V;
  const { todayISO, addDays, humanDate, weekDates } = V;
  const TR = V.Training;

  const App = {
    tab: 'today',
    viewDate: todayISO(),
    statRange: 30,
    microView: 'week',   // 'week' (7-day avg, default) | 'day'
    _animateRings: true,
  };

  /* ------------------------------- helpers ------------------------------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const haptic = (ms = 8) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function legacyCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function toast(msg, kind = 'ok') {
    const host = $('#toastHost');
    const ico = kind === 'ok' ? Icons.check : kind === 'warn' ? Icons.alert : Icons.info;
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `<span class="t-ico" style="color:${kind === 'warn' ? 'var(--warn)' : 'var(--good)'}">${ico}</span>`;
    t.appendChild(document.createTextNode(String(msg)));   // text, never HTML: error strings from remote endpoints land here
    host.appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity .3s, transform .3s'; t.style.opacity = '0'; t.style.transform = 'translateY(8px)'; setTimeout(() => t.remove(), 300); }, 1700);
  }

  function runSheetCleanup() {
    if (App._sheetCleanup) { try { App._sheetCleanup(); } catch (e) {} App._sheetCleanup = null; }
  }
  // opts.cls: extra sheet class ('tall' = near full-height, for the workout logger)
  function openSheet(html, afterMount, opts) {
    runSheetCleanup();
    clearTimeout(App._sheetCloseTimer);
    const host = $('#sheetHost'), sheet = $('#sheet');
    host.classList.remove('closing');
    sheet.className = 'sheet' + (opts && opts.cls ? ' ' + opts.cls : '');
    sheet.innerHTML = `<div class="sheet-grip"></div>${html}`;
    host.classList.add('open');
    document.body.style.overflow = 'hidden';
    if (afterMount) afterMount(sheet);
  }
  function closeSheet() {
    runSheetCleanup();
    const host = $('#sheetHost');
    if (!host.classList.contains('open') || host.classList.contains('closing')) return;
    host.classList.add('closing');   // slide-down, then hide
    clearTimeout(App._sheetCloseTimer);
    App._sheetCloseTimer = setTimeout(() => {
      host.classList.remove('open', 'closing');
      document.body.style.overflow = '';
    }, 220);
  }

  /* ============================ TOP BAR ============================ */
  const TAB_META = {
    today: { kicker: 'Vital · Health Tracker', title: 'Today' },
    nutrition: { kicker: 'Calories · Macros · Water', title: 'Nutrition' },
    plan: { kicker: 'Playbook', title: 'Plan' },
    stats: { kicker: 'Trends & consistency', title: 'Stats' },
    guide: { kicker: 'Evidence-based guide', title: 'Guide' },
    me: { kicker: 'Settings', title: 'Me' },
  };
  function renderTopbar() {
    const m = TAB_META[App.tab];
    const mode = Store.syncMode();
    const syncMeta = {
      server: { ico: Icons.cloud, color: 'var(--text-2)', title: 'Connected to server · synced' },
      standalone: { ico: Icons.cloudOff, color: 'var(--text-3)', title: 'Standalone · data stays on this phone' },
      offline: { ico: Icons.cloudOff, color: 'var(--warn)', title: 'Offline · local cache only' },
    }[mode];
    $('#topbar').innerHTML = `
      <div class="tb-title">
        <span class="tb-kicker">${m.kicker}</span>
        <h1>${m.title}</h1>
      </div>
      <div class="tb-actions">
        <button class="icon-btn run-top ${V.RunUI && V.RunUI.isActive() ? 'live' : ''}" data-action="run-open" title="${V.RunUI && V.RunUI.isActive() ? 'Run in progress · tap to return' : 'Start a run / ride (GPS)'}" aria-label="Start run">${Icons.run}</button>
        <button class="icon-btn" data-action="theme" title="Toggle theme" aria-label="Toggle theme">${Store.profile.theme === 'light' ? Icons.moon : Icons.sun}</button>
        <button class="icon-btn" data-action="sync-status" title="${syncMeta.title}" aria-label="Sync status" style="color:${syncMeta.color}">${syncMeta.ico}</button>
      </div>`;
  }

  /* ============================ TAB BAR ============================ */
  function renderTabbar() {
    const tabs = [
      ['today', 'Today', Icons.today],
      ['nutrition', 'Nutrition', Icons.nutrition],
      ['plan', 'Plan', Icons.plan],
      ['stats', 'Stats', Icons.stats],
      ['guide', 'Guide', Icons.guide],
      ['me', 'Me', Icons.me],
    ];
    $('#tabbar').innerHTML = tabs.map(([id, label, ico]) =>
      `<button class="tab ${App.tab === id ? 'active' : ''}" data-tab="${id}">
        <span class="tab-ico">${ico}</span><span>${label}</span></button>`).join('');
  }

  /* ============================ TODAY ============================ */
  // guided-circuit / trainer card on Today (all share the same shape)
  function trainerCard(key, ico, color, bg, title, sub, count, unit) {
    const closed = isClosed(key, App._todayLog);
    return `
      <div class="habit ${closed ? 'closed' : ''}" data-habit="${key}" data-action="open-sheet" data-sheet="${key}">
        <div class="habit-ico" style="background:${bg};color:${color}">${ico}</div>
        <div class="habit-body">
          <div class="h-title">${title} <span class="mini-play" style="color:${color};background:${bg}">▶ Guided</span>${closed ? ' <span class="done-tag">✓ Done today</span>' : ''}</div>
          <div class="h-sub">${sub}</div>
        </div>
        <div class="habit-right">
          <div style="text-align:right"><div style="font-weight:800;font-size:17px;line-height:1">${count}</div><div class="tiny muted">${unit}</div></div>
        </div>
      </div>`;
  }

  function viewToday() {
    const iso = App.viewDate;
    const log = Store.getLog(iso);
    App._todayLog = log;
    const isToday = iso === todayISO();
    const tr = V.TrainUI.todayHTML(iso);
    const dp = tr.dp;

    // rings: program sessions this week · protein today · sleep last night
    const ws = TR.weekStatus(Store.state.logs, iso, Store.profile);
    const T = Store.nutritionTargets(iso);
    const dn = Store.dayNutrition(iso);
    const sleepH = log.sleep.hours || 0;
    const ringList = [
      { pct: ws.pct, grad: 'grad-move', color: 'var(--move)', t: 'Training', s: 'this week', val: ws.done, goal: ws.planned, u: '' },
      { pct: Math.min(1, dn.protein / (T.protein || 1)), grad: 'grad-amber', color: 'var(--strength)', t: 'Protein', s: 'today', val: Math.round(dn.protein), goal: T.protein, u: 'g' },
      { pct: Math.min(1, sleepH / 8), grad: 'grad-sleep', color: 'var(--sleep)', t: 'Sleep', s: 'last night', val: sleepH, goal: 8, u: 'h' },
    ];
    const legend = ringList.map((x) => `
      <div class="legend-row">
        <span class="legend-dot" style="background:${x.color}"></span>
        <span class="legend-txt"><b>${x.t}</b><span>${x.s}</span></span>
        <span class="legend-val">${fmtNum(x.val)}<span class="muted" style="font-weight:500">/${x.goal}${x.u}</span></span>
      </div>`).join('');

    const setsOf = (k) => (log[k] && log[k].sets) || 0;
    const coreCard = trainerCard('lowerback', Icons.back, '#fb923c', 'rgba(249,115,22,0.16)', 'Core endurance circuit',
      `${V.CORE.length}-move library · weighted abs are on lower-body day; this is optional extra work · 30s × 3 sets`, setsOf('lowerback'), 'sets');
    const legsCard = trainerCard('legs', Icons.legs, '#34d399', 'rgba(16,185,129,0.16)', 'Guided legs',
      `${V.LEGS.length} moves · posterior chain / walking + isometric holds · optional · 30s × 3 sets`, setsOf('legs'), 'sets');
    const tendonCard = trainerCard('tendon', Icons.tendon, '#94a3b8', 'rgba(148,163,184,0.18)', 'Tendon rehab',
      `${new Set(V.TENDON.map((e) => e.zh.split(' · ')[0])).size} areas · 30s isometrics @ 70% · target joints only · every other day, at the start of a session`, setsOf('tendon'), 'sets');
    const neckCard = trainerCard('neck', Icons.neck, '#a78bfa', 'rgba(167,139,250,0.16)', 'Neck isometrics',
      '6 directions + rotations · hand-resisted holds · default 30s on / 5s off · 5 sets', setsOf('neck'), 'sets');
    const massageCard = trainerCard('massage', Icons.massage, '#22d3ee', 'rgba(34,211,238,0.16)', 'Massage gun',
      `${V.MASSAGE.length} muscles · timed one by one, with technique · muscle only; avoid the spine and front of the neck`, setsOf('massage'), 'muscles');

    // spine decompression — guided: dead hang → inversion table → decompression table
    const dcPlan = decompPlan(), dc = decompStatus(log, dcPlan);
    const dcPill = (on, txt) => `<span class="dc-pill ${on ? 'on' : ''}">${on ? '✓ ' : ''}${txt}</span>`;
    const decompCard = `
      <div class="habit ${dc.n === 3 ? 'done' : ''} ${isClosed('decomp', log) ? 'closed' : ''}" data-habit="decomp" data-action="open-sheet" data-sheet="decomp">
        <div class="habit-ico" style="background:rgba(45,212,191,0.14);color:#2dd4bf">${Icons.inversion}</div>
        <div class="habit-body">
          <div class="h-title">Spine decompression <span class="mini-play" style="color:#2dd4bf;background:rgba(45,212,191,0.14)">▶ Guided</span>${isClosed('decomp', log) ? ' <span class="done-tag">✓ Done today</span>' : ''}</div>
          <div class="h-sub">Dead hang → inversion table → decompression table · ~${Math.round(decompTotalSec(dcPlan) / 60)} min</div>
          <div class="dc-prog">
            ${dcPill(dc.met.hang, `Hang ${dc.hang}/${dcPlan.hangReps}`)}
            ${dcPill(dc.met.inv, `Inversion ${dc.inv || !dc.met.inv ? fmtClock(dc.inv) : 'logged'}`)}
            ${dcPill(dc.met.table, `Table ${fmtClock(dc.table)}`)}
          </div>
        </div>
        <div class="habit-right">
          <div style="text-align:right"><div style="font-weight:800;font-size:17px;line-height:1">${dc.n}<span class="muted" style="font-size:12px;font-weight:600">/3</span></div><div class="tiny muted">steps</div></div>
        </div>
      </div>`;
    const mindCard = V.MindUI.cardHTML(iso, isClosed('mind', log));
    const rxCard = V.RxUI.cardHTML(iso, isClosed('rx', log));

    // metric tiles
    const wAvg = TR.weightAvg(Store.state.logs, iso);
    const ci = TR.checkin(Store.state.logs, Store.profile, iso);
    const waistM = TR.measureDelta(Store.state.logs, 'waist', iso);
    const tiles = `
      <div class="tiles">
        ${tile('sleep', Icons.sleep, 'Sleep', log.sleep.hours != null ? log.sleep.hours : '—', log.sleep.hours != null ? 'h' : '', log.sleep.quality ? 'Quality ' + '★'.repeat(log.sleep.quality) : 'Goal 7–9 h', 'var(--sleep)')}
        ${tile('weight', Icons.weight, 'Weight', log.weight != null ? log.weight : (Store.latestWeight() ?? '—'), 'kg', wAvg ? `7-day avg ${wAvg.avg}${ci.r1 != null ? ' · ' + TR.fmtRate(ci.r1) + '/wk' : ''}` : weightDelta(), 'var(--strength)')}
        ${tile('waist', Icons.weight, 'Waist', waistM ? waistM.now : '—', waistM ? 'cm' : '', waistM && waistM.d != null ? `2 wk ${waistM.d > 0 ? '+' : ''}${waistM.d} cm` : 'Measure weekly', '#fb7185')}
        ${tile('cardio', Icons.aerobic, 'Cardio', ws.cardioMin, 'min', `This week · goal ${ws.goalMin}`, 'var(--move)')}
        ${tile('mood', Icons.heart, 'Mood', log.stress ? log.stress : '—', log.stress ? '/5' : '', 'Stress / anxiety', 'var(--mind)')}
      </div>`;

    // nutrition summary — full calorie/macro/water/diet tracking lives on the Nutrition tab
    const waterCups = (log.water && log.water.cups) || 0;
    const waterGoal = Store.profile.waterGoalCups || 8;

    // smoke-free check (only for smokers / people who set a quit date)
    const smokeChip = (Store.profile.smoker || Store.profile.quitDate)
      ? `<button class="chip ${log.smokeFree ? 'on' : ''}" data-action="smoke">🚭 Smoke-free today</button>` : '';

    // calisthenics daily counters — now an optional endurance challenge, collapsed by default
    const reps = log.reps || { pushup: 0, squat: 0, pullup: 0, nordic: 0 };
    const goals = Store.profile.repGoals || { pushup: 100, squat: 50, pullup: 20, nordic: 10 };
    const calRow = (k, zh, ico, color) => {
      const v = reps[k] || 0, g = goals[k] || 1;
      const pct = Math.min(100, Math.round((v / g) * 100));
      const done = v >= g;
      return `
        <div class="cal-row ${done ? 'met' : ''}">
          <div class="cal-head">
            <div class="cal-ico" style="background:${color}22;color:${color}">${ico}</div>
            <div class="cal-name">${zh}${done ? '<span class="cal-done">✓ Goal met</span>' : ''}</div>
            <div class="cal-count"><b style="color:${done ? 'var(--good)' : 'var(--text)'}">${v}</b><span class="muted"> / ${g}</span></div>
          </div>
          <div class="bar" style="margin:9px 0 11px"><i style="width:${pct}%;background:${color}"></i></div>
          <div class="cal-adds">
            <button class="chip" data-action="rep" data-k="${k}" data-d="-5">−5</button>
            <button class="chip" data-action="rep" data-k="${k}" data-d="1">+1</button>
            <button class="chip" data-action="rep" data-k="${k}" data-d="5">+5</button>
            <button class="chip" data-action="rep" data-k="${k}" data-d="10">+10</button>
            <button class="chip" data-action="rep" data-k="${k}" data-d="20">+20</button>
            <button class="chip" data-action="rep-custom" data-k="${k}">Custom</button>
          </div>
        </div>`;
    };
    // no squat row: squats / lunges are off the plan for a back with lumbar stenosis (old counts stay in the logs)
    const calTotal = ['pushup', 'pullup', 'nordic'].map((k) => reps[k] || 0).reduce((a, b) => a + b, 0);
    const calCard = App.showChallenge ? `
      <div class="card">
        <div class="card-head"><h2>Endurance challenge</h2><button class="chip" data-action="challenge-toggle">Hide</button></div>
        ${calRow('pushup', 'Push-ups', Icons.pushup, '#34d399')}
        ${calRow('pullup', 'Pull-ups', Icons.pullup, '#60a5fa')}
        ${calRow('nordic', 'Nordic curls', Icons.nordic, '#c084fc')}
        <p class="tiny muted" style="margin-top:14px;text-align:center">An optional challenge, no longer the main course for muscle: no need to chase numbers on strength days. The weighted training above is what builds size.</p>
      </div>` : `
      <div class="card challenge-mini" data-action="challenge-toggle" role="button">
        <span>🏅 Endurance challenge <span class="muted">· Push-ups ${reps.pushup || 0}/${goals.pushup} · Pull-ups ${reps.pullup || 0}/${goals.pullup}${calTotal ? '' : ' · optional'}</span></span>
        <span class="nutri-strip-go">Show ${Icons.chev}</span>
      </div>`;

    const quote = V.QUOTES[(parseInt(iso.replace(/-/g, ''), 10)) % V.QUOTES.length];

    $('#view').innerHTML = `
      <div class="day-nav row-between" style="margin:2px 2px 14px">
        <button class="icon-btn" data-action="day-prev" aria-label="Previous day">${Icons.chevL}</button>
        <div style="text-align:center">
          <div class="d-label" style="font-size:15px;font-weight:750">${humanDate(iso)}</div>
          <div class="tiny muted">${V.TrainUI.weekLabel(dp.bi, true)} · ${weekProgress(iso)}</div>
        </div>
        <button class="icon-btn" data-action="day-next" aria-label="Next day" ${isToday ? 'style="opacity:.35;pointer-events:none"' : ''}>${Icons.chev}</button>
      </div>

      <div class="card rings-card">
        <div class="rings-wrap">
          ${Charts.rings(ringList.map((x) => ({ pct: x.pct, grad: x.grad })))}
          <div class="ring-legend">${legend}</div>
        </div>
        ${V.TrainUI.weekStripHTML(iso)}
        <div class="greeting-quote" style="margin-top:12px;border-top:1px solid var(--border);padding-top:12px">“${quote}”</div>
      </div>

      ${isToday ? V.RunUI.bannerHTML() : ''}
      ${isToday && dp.type !== 'cardio' && !V.RunUI.isActive() ? `
      <div class="card run-quick" data-action="run-start" role="button">
        <span class="rq-ico">${Icons.run}</span>
        <div class="rq-body"><b>Start a run / ride anytime</b><span>GPS route · pace · splits · keeps recording when locked</span></div>
        <span class="rq-go">▶</span>
      </div>` : ''}
      ${isToday ? V.RideUI.bannerHTML() : ''}
      ${isToday && dp.type !== 'cardio' ? V.RideUI.cardHTML() : ''}
      ${tr.top}

      <div class="section-label">Today's training</div>
      ${tr.flare}
      <div class="stack">${tr.card}</div>

      ${rxCard ? `<div class="section-label">Rehab program · lower back</div>
      <div class="stack">${rxCard}</div>` : ''}

      <div class="section-label">Daily · rehab & recovery</div>
      <div class="stack">${tendonCard}${neckCard}${massageCard}${decompCard}${mindCard}</div>
      <p class="tiny muted" style="margin:9px 4px 0">Tip: <b>double-tap</b> a card to mark it "done today" and dim it; double-tap again to undo.</p>

      <div class="section-label">Body metrics</div>
      ${tiles}

      <div class="section-label">Nutrition · today</div>
      <div class="card nutri-strip" data-tab="nutrition" role="button" tabindex="0">
        <span class="nutri-strip-item">🍽️ <b>${dn.kcal}</b><span class="muted">/${T.kcal}</span></span>
        <span class="nutri-strip-item">🥩 <b>${Math.round(dn.protein)}</b><span class="muted">/${T.protein} g</span></span>
        <span class="nutri-strip-item">💧 <b>${waterCups}</b><span class="muted">/${waterGoal}</span></span>
        <span class="nutri-strip-go">${Icons.chev}</span>
      </div>

      <div class="section-label">Optional extras</div>
      <div class="stack">${coreCard}${legsCard}${calCard}</div>

      <div class="section-label">Habits</div>
      <div class="card"><div class="chips">${smokeChip}
        <button class="chip" data-action="open-sheet" data-sheet="notes">📝 Notes</button>
      </div></div>

      <p class="disclaimer">For health education and self-tracking only; not a substitute for personalized medical advice. See a doctor if symptoms persist or are severe.</p>
    `;

    if (App._animateRings) { animateRings(); App._animateRings = false; }
  }

  /* ============================ NUTRITION ============================ */
  // tier 2 — high-value micros (goal type). conf = estimate trustworthiness.
  const TIER2 = [
    { k: 'calcium_mg', zh: 'Calcium', unit: 'mg', target: 1000, conf: 'high' },
    { k: 'iron_mg', zh: 'Iron', unit: 'mg', target: 8, conf: 'high' },
    { k: 'magnesium_mg', zh: 'Magnesium', unit: 'mg', target: 450, conf: 'med', musc: true },
    { k: 'zinc_mg', zh: 'Zinc', unit: 'mg', target: 12, conf: 'med', musc: true },
    { k: 'potassium_mg', zh: 'Potassium', unit: 'mg', target: 3500, conf: 'med', musc: true },
    { k: 'vit_d_iu', zh: 'Vitamin D', unit: 'IU', target: 1000, conf: 'low', musc: true },
    { k: 'vit_a_ug', zh: 'Vitamin A', unit: 'µg', target: 900, conf: 'med' },
    { k: 'vit_c_mg', zh: 'Vitamin C', unit: 'mg', target: 120, conf: 'high', musc: true },
    { k: 'vit_b12_ug', zh: 'Vitamin B12', unit: 'µg', target: 2.4, conf: 'med' },
    { k: 'folate_ug', zh: 'Folate', unit: 'µg', target: 400, conf: 'med' },
    { k: 'vit_b6_mg', zh: 'Vitamin B6', unit: 'mg', target: 1.7, conf: 'med', musc: true },
    { k: 'vit_e_mg', zh: 'Vitamin E', unit: 'mg', target: 15, conf: 'med' },
    { k: 'epa_dha_mg', zh: 'EPA+DHA', unit: 'mg', target: 1000, conf: 'low', musc: true, full: true },
  ];
  // tier 3 — daily upper LIMITS (reverse-tracked: remaining quota, not progress)
  const TIER3 = [
    { k: 'sodium_mg', zh: 'Sodium', unit: 'mg', conf: 'high' },
    { k: 'added_sugar_g', zh: 'Added sugar', unit: 'g', conf: 'med' },
    { k: 'saturated_fat_g', zh: 'Saturated fat', unit: 'g', conf: 'med' },
    { k: 'alcohol', zh: 'Alcohol', unit: 'drinks', conf: 'manual', manual: true },
  ];
  // tier 4 — optional, off by default (rarely deficient / lower-confidence estimate)
  const TIER4 = [
    { k: 'iodine_ug', zh: 'Iodine', unit: 'µg', target: 150, conf: 'low' },
    { k: 'selenium_ug', zh: 'Selenium', unit: 'µg', target: 55, conf: 'low' },
    { k: 'vit_k_ug', zh: 'Vitamin K', unit: 'µg', target: 120, conf: 'med' },
    { k: 'choline_mg', zh: 'Choline', unit: 'mg', target: 550, conf: 'med' },
    { k: 'thiamin_mg', zh: 'Vitamin B1', unit: 'mg', target: 1.2, conf: 'med' },
    { k: 'riboflavin_mg', zh: 'Vitamin B2', unit: 'mg', target: 1.3, conf: 'med' },
    { k: 'niacin_mg', zh: 'Vitamin B3', unit: 'mg', target: 16, conf: 'med' },
  ];
  const CONF_LABEL = { high: 'Fairly accurate estimate', med: 'Moderate estimate', low: 'Rough estimate', manual: 'Logged manually' };

  function fmtMicro(v) { v = Number(v) || 0; return v >= 10 ? Math.round(v) : Math.round(v * 10) / 10; }
  function confDot(conf) { return `<span class="conf-dot ${conf}" title="${CONF_LABEL[conf] || ''}"></span>`; }

  // a goal nutrient (tier 2 / 4): fill toward target, green when met
  function nutRowGoal(d, value) {
    const met = value >= d.target, pct = Math.min(100, Math.round(value / (d.target || 1) * 100));
    return `<div class="micro ${met ? 'met' : ''}${d.full ? ' full' : ''}">
      <div class="micro-top"><span class="micro-name">${confDot(d.conf)}${d.zh}${d.musc ? ' <span class="musc">💪</span>' : ''}</span><span class="micro-val">${fmtMicro(value)}<span class="muted">/${fmtMicro(d.target)} ${d.unit}</span></span></div>
      <div class="bar sm"><i style="width:${pct}%;background:${met ? 'var(--good)' : 'var(--accent)'}"></i></div></div>`;
  }
  // a limit nutrient (tier 3): show remaining quota, red when over
  function nutRowLimit(d, value, limit) {
    const over = value > limit, ratio = value / (limit || 1), pct = Math.min(100, Math.round(ratio * 100));
    const col = over ? '#f87171' : ratio > 0.8 ? 'var(--warn)' : 'var(--good)';
    const remain = limit - value;
    return `<div class="micro ${over ? 'over' : ''}">
      <div class="micro-top"><span class="micro-name">${confDot(d.conf)}${d.zh}</span><span class="micro-val">${fmtMicro(value)}<span class="muted">/${fmtMicro(limit)} ${d.unit}</span> · ${over ? `<span style="color:#f87171">${fmtMicro(-remain)} over</span>` : `<span style="color:var(--good)">${fmtMicro(remain)} left</span>`}</span></div>
      <div class="bar sm"><i style="width:${pct}%;background:${col}"></i></div></div>`;
  }

  function openGoalSettings() {
    const p = Store.profile;
    const kg = Store.latestWeight() || p.weightKg || 68;
    const goals = [['lean-bulk', 'Lean bulk'], ['recomp', 'Maintain / recomp'], ['cut', 'Cut']];
    const acts = [[14, 'Light'], [15, 'Moderate'], [16, 'High'], [17.5, 'Very high']];
    openSheet(`
      <h3>Nutrition goals</h3>
      <div class="sheet-sub">Used to set your daily calorie, protein and water targets</div>
      <label class="fld"><span>Weight (kg)</span><input id="g-weight" type="number" inputmode="decimal" value="${kg}"></label>
      <div class="fld"><span>Strategy</span><div class="seg" id="g-goal">${goals.map(([v, t]) => `<button class="seg-b ${(p.nutritionGoal || 'lean-bulk') === v ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}</div></div>
      <div class="fld"><span>Daily activity (excluding runs / rides — cardio days are added on top)</span><div class="seg" id="g-act">${acts.map(([v, t]) => `<button class="seg-b ${(p.activityFactor || 16) === v ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}</div></div>
      <label class="fld"><span>Water goal (cups · 250 ml each)</span><input id="g-water" type="number" inputmode="numeric" value="${p.waterGoalCups || 12}"></label>
      <div class="row-between" style="margin-top:12px"><span class="tiny muted">Weekly check-in adjustment so far: <b style="color:var(--text)">${(Number(p.kcalAdjust) || 0) > 0 ? '+' : ''}${Number(p.kcalAdjust) || 0} kcal</b></span>${Number(p.kcalAdjust) ? '<button class="lnk" id="g-adj0">Reset</button>' : ''}</div>
      <div class="btn-row" style="margin-top:18px"><button class="btn btn-block" data-action="close">Cancel</button><button class="btn btn-primary btn-block" id="g-save">Save ✓</button></div>`,
      (sheet) => {
        let goal = p.nutritionGoal || 'lean-bulk', act = p.activityFactor || 16;
        $$('#g-goal .seg-b', sheet).forEach((b) => b.addEventListener('click', () => { goal = b.dataset.v; $$('#g-goal .seg-b', sheet).forEach((x) => x.classList.toggle('on', x === b)); }));
        $$('#g-act .seg-b', sheet).forEach((b) => b.addEventListener('click', () => { act = Number(b.dataset.v); $$('#g-act .seg-b', sheet).forEach((x) => x.classList.toggle('on', x === b)); }));
        const adj0 = $('#g-adj0', sheet);
        if (adj0) adj0.addEventListener('click', () => { Store.setProfile({ kcalAdjust: 0 }); closeSheet(); toast('Calorie adjustment reset'); });
        $('#g-save', sheet).addEventListener('click', () => {
          const w = Number($('#g-weight', sheet).value) || kg;
          const wc = Math.max(1, Math.min(20, Math.round(Number($('#g-water', sheet).value) || 12)));
          Store.setProfile({ weightKg: w, startWeight: Store.profile.startWeight == null ? w : Store.profile.startWeight, nutritionGoal: goal, activityFactor: act, waterGoalCups: wc });
          closeSheet(); toast('Nutrition goals updated');
        });
      });
  }

  function viewNutrition() {
    const iso = App.viewDate;
    const isToday = iso === todayISO();
    const log = Store.getLog(iso);
    const dn = Store.dayNutrition(iso);
    const kcal = dn.kcal || 0;
    const meals = log.meals || [];

    // macro energy split (protein/carbs 4 kcal·g, fat 9)
    const pK = dn.protein * 4, cK = dn.carbs * 4, fK = dn.fat * 9;
    const macTot = pK + cK + fK || 1;
    const macroBar = (label, grams, energy, color) => `
      <div class="mb">
        <div class="mb-top"><span>${label}</span><span class="mb-v">${Math.round(grams)} g <span class="muted">· ${Math.round(energy / (kcal || 1) * 100)}%</span></span></div>
        <div class="bar"><i style="width:${(energy / macTot * 100).toFixed(0)}%;background:${color}"></i></div>
      </div>`;

    // water — 250 ml per cup, goal in profile
    const goalCups = Store.profile.waterGoalCups || 8;
    const cups = (log.water && log.water.cups) || 0;
    const cupBtns = Array.from({ length: Math.max(cups, goalCups) }, (_, i) =>
      `<button class="cup ${i < cups ? 'full' : ''}${i >= goalCups ? ' bonus' : ''}" data-action="water-set" data-cup="${i}" aria-label="Cup ${i + 1}">${i < cups ? '🥛' : '◯'}</button>`).join('');
    const waterPct = Math.min(100, Math.round((cups / goalCups) * 100));

    // ---- personalized daily targets to "close" (includes run-day carbs + weekly check-in adjustments) ----
    const T = Store.nutritionTargets(iso);
    const headline = [
      { ico: '🔥', zh: 'Calories', cur: dn.kcal, tgt: T.kcal, unit: 'kcal', color: '#fb7185' },
      { ico: '🥩', zh: 'Protein', cur: Math.round(dn.protein), tgt: T.protein, unit: 'g', color: '#34d399', musc: true },
      { ico: '💧', zh: 'Water', cur: cups, tgt: T.waterCups, unit: 'cups', color: '#38bdf8', musc: true },
      { ico: '🌾', zh: 'Fiber', cur: Math.round(dn.fiber), tgt: T.fiber, unit: 'g', color: '#f59e0b' },
    ];
    const metCount = headline.filter((g) => g.cur >= g.tgt).length;
    const goalRows = headline.map((g) => {
      const met = g.cur >= g.tgt, pct = Math.min(100, Math.round(g.cur / (g.tgt || 1) * 100));
      return `<div class="goal-row ${met ? 'met' : ''}">
        <span class="goal-ico">${g.ico}</span>
        <div class="goal-main">
          <div class="goal-top"><span class="goal-name">${g.zh}${g.musc ? ' <span class="musc">💪</span>' : ''}</span><span class="goal-val">${g.cur} / ${g.tgt} ${g.unit}${met ? ' <span class="goal-check">✓</span>' : ''}</span></div>
          <div class="bar"><i style="width:${pct}%;background:${met ? 'var(--good)' : g.color}"></i></div>
        </div></div>`;
    }).join('');
    const tgtKg = Store.latestWeight() || Store.profile.weightKg || 68;
    const goalLabel = ({ 'lean-bulk': 'lean bulk', recomp: 'maintain / recomp', cut: 'cut' })[Store.profile.nutritionGoal || 'lean-bulk'];

    // ---- micronutrients: tier 2 goals / tier 3 limits / tier 4 optional ----
    const weekly = App.microView !== 'day';
    const days7 = []; for (let i = 0; i < 7; i++) days7.push(Store.dayNutrition(addDays(iso, -i)).micros);
    const valOf = (k) => weekly ? days7.reduce((s, m) => s + (m[k] || 0), 0) / 7 : (dn.micros[k] || 0);
    const tier2Met = TIER2.filter((d) => valOf(d.k) >= d.target).length;
    const tier2Rows = TIER2.map((d) => nutRowGoal(d, valOf(d.k))).join('');
    const tier3Rows = TIER3.map((d) => d.manual
      ? nutRowLimit(d, (log.diet && log.diet.alcohol) || 0, T.limits.alcohol)
      : nutRowLimit(d, dn.micros[d.k] || 0, T.limits[d.k] || 1)).join('');
    const showOpt = !!Store.profile.showOptionalNutrients;
    const tier4Rows = TIER4.map((d) => nutRowGoal(d, valOf(d.k))).join('');
    const microToggle = `<span class="view-toggle"><button class="vt ${!weekly ? 'on' : ''}" data-action="micro-view" data-v="day">Today</button><button class="vt ${weekly ? 'on' : ''}" data-action="micro-view" data-v="week">7-day avg</button></span>`;

    // favorite presets — one tap logs a copy, no photo / no AI call needed
    const presets = Store.presets || [];
    const presetChips = presets.map((p) =>
      `<button class="preset-chip" data-action="preset-add" data-id="${p.id}" title="Tap to log this meal">⭐ ${esc(p.name)}<span class="pc-k">${p.kcal}</span></button>`).join('');

    // meal rows (☆ saves the meal as a favorite preset; ★ = already saved)
    const mealRows = meals.map((m) => {
      const starred = Store.isPreset(m.name);
      return `
      <div class="meal-row">
        <div class="meal-info" data-action="meal-edit" data-id="${m.id}" role="button" title="Tap to edit">
          <div class="meal-name">${m.slot ? `<span class="meal-slot">${slotLabel(m.slot)}</span>` : ''}${esc(m.name)}${m.confidence != null ? `<span class="meal-conf ${m.confidence >= 0.66 ? 'hi' : m.confidence >= 0.4 ? 'mid' : 'lo'}">${Math.round(m.confidence * 100)}%</span>` : ''}</div>
          <div class="meal-sub">Protein ${Math.round(Number(m.protein_g) || 0)} g${m.serving ? ' · ' + esc(m.serving) : ''}${m.items && m.items.length ? ` · ${m.items.length} item${m.items.length === 1 ? '' : 's'}` : ''}</div>
        </div>
        <div class="meal-kcal"><b>${m.kcal}</b> kcal</div>
        <button class="meal-star ${starred ? 'on' : ''}" data-action="meal-star" data-id="${m.id}" aria-label="Save as favorite" title="${starred ? 'Favorite · tap to remove' : 'Save as favorite'}">${starred ? '★' : '☆'}</button>
        <button class="meal-del" data-action="meal-del" data-id="${m.id}" aria-label="Delete">✕</button>
      </div>`;
    }).join('');

    // 7-day calorie trend
    const wkc = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const trendData = [];
    for (let i = 6; i >= 0; i--) { const d = addDays(iso, -i); trendData.push({ value: Store.dayNutrition(d).kcal, label: wkc[V.weekdayMon(d)] }); }
    const trend = Charts.barChart(trendData, { height: 132, goal: T.kcal });

    // mediterranean diet checklist (moved from Today, draft+submit model preserved)
    const dietDefs = [['greens', '🥬', 'Leafy greens'], ['fruit', '🫐', 'Berries / citrus'], ['fish', '🐟', 'Oily fish'], ['nuts', '🥜', 'Nuts'], ['oliveOil', '🫒', 'Olive oil'], ['wholeGrains', '🍠', 'Whole grains'], ['noSugar', '🚫', 'No sugary drinks'], ['noProcessed', '🙅', 'No processed food']];
    const savedDiet = log.diet;
    const dietDraft = (App.dietDraft && App.dietDraft[iso]) || null;
    const dietState = dietDraft || savedDiet;
    const dietDirty = !!dietDraft && DIET_KEYS.some((k) => !!dietDraft[k] !== !!savedDiet[k]);
    const dietChips = dietDefs.map(([k, e, t]) =>
      `<button class="chip ${dietState[k] ? 'on' : ''}" data-action="diet" data-k="${k}"><span class="chip-emoji">${e}</span>${t}${dietState[k] ? '<span class="chip-tick">✓</span>' : ''}</button>`).join('');
    const dietCount = countDiet(dietState);
    const dietPct = Math.round((dietCount / 8) * 100);
    const dietStr = Store.streak((l) => countDiet(l.diet) >= 3);
    const dietGraph = Charts.contribGraph(contribDays(13, (l) => { const c = countDiet(l.diet); return { level: c === 0 ? 0 : c <= 2 ? 1 : c <= 4 ? 2 : c <= 6 ? 3 : 4, label: c + '/8' }; }), 'var(--diet)');

    $('#view').innerHTML = `
      <div class="day-nav row-between" style="margin:2px 2px 14px">
        <button class="icon-btn" data-action="day-prev" aria-label="Previous day">${Icons.chevL}</button>
        <div style="text-align:center">
          <div class="d-label" style="font-size:15px;font-weight:750">${humanDate(iso)}</div>
          <div class="tiny muted">${kcal} kcal · ${cups} cups of water</div>
        </div>
        <button class="icon-btn" data-action="day-next" aria-label="Next day" ${isToday ? 'style="opacity:.35;pointer-events:none"' : ''}>${Icons.chev}</button>
      </div>

      <div class="section-label">Today's targets</div>
      <div class="card goals-card ${metCount === 4 ? 'all-met' : ''}">
        <div class="card-head">
          <h2>${metCount === 4 ? 'All core targets hit today 🎉' : `Core targets ${metCount}/4`}</h2>
          <button class="chip" data-action="goal-settings">⚙️ Adjust</button>
        </div>
        ${goalRows}
        ${proteinTip(T.protein - dn.protein)}
        <p class="tiny muted" style="margin-top:10px"><span class="musc">💪</span> = raised for muscle gain · targets based on ${Math.round(tgtKg)} kg · ${goalLabel}${T.cardioBonus ? ` · <b style="color:var(--text)">cardio today +${T.cardioBonus} kcal (added to carbs)</b>` : ''}${T.kcalAdjust ? ` · weekly check-in adjustment ${T.kcalAdjust > 0 ? '+' : ''}${T.kcalAdjust}` : ''}</p>
      </div>

      <div class="section-label">Macros</div>
      <div class="card">
        <div class="kcal-hero" style="margin:6px 0 2px"><b>${kcal}</b> <span>/ ${T.kcal} kcal · ${dn.count} meal${dn.count === 1 ? '' : 's'}</span></div>
        ${kcal ? `
          <div class="macro-bars">
            ${macroBar('Protein', dn.protein, pK, '#34d399')}
            ${macroBar('Carbs', dn.carbs, cK, '#f59e0b')}
            ${macroBar('Fat', dn.fat, fK, '#f472b6')}
          </div>
          <div class="tiny muted" style="text-align:center;margin-top:10px">Fiber ${Math.round(dn.fiber)} g</div>`
        : `<p class="food-empty" style="margin-top:6px">Nothing logged yet — add a meal with 📷 below</p>`}
      </div>

      <div class="section-label row-between"><span>Minerals · vitamins · ${tier2Met}/13 ${weekly ? '(7-day avg)' : 'met'}</span>${microToggle}</div>
      <div class="card">
        <div class="micro-grid">${tier2Rows}</div>
        <p class="tiny muted" style="margin-top:12px"><span class="conf-dot high"></span>fairly accurate <span class="conf-dot med"></span>moderate <span class="conf-dot low"></span>rough · <span class="musc">💪</span> raised for muscle gain · Micronutrients don't need to hit target every day; the <b>7-day average</b> is the better measure. Vitamin D is almost always low at northern latitudes in autumn/winter, so a supplement plus a blood test is the better bet.</p>
      </div>

      <div class="section-label">Daily limits · remaining</div>
      <div class="card">
        <div class="micro-grid limits">${tier3Rows}</div>
        <div class="row-between" style="margin-top:12px">
          <span class="tiny muted">🍺 Alcohol today (drinks) · manual</span>
          <div class="stepper"><button data-action="alcohol" data-d="-1" aria-label="Remove a drink">−</button><span class="val">${(log.diet && log.diet.alcohol) || 0}</span><button data-action="alcohol" data-d="1" aria-label="Add a drink">+</button></div>
        </div>
        <p class="tiny muted" style="margin-top:12px">These are <b>limits</b>, not goals: less is better. <span style="color:var(--good)">Green</span> = safe, <span style="color:var(--warn)">yellow</span> = close, <span style="color:#f87171">red</span> = over.</p>
      </div>

      <div class="section-label">Optional tracking</div>
      <div class="card">
        ${showOpt
          ? `<div class="micro-grid">${tier4Rows}</div><button class="btn btn-block" data-action="toggle-optional" style="margin-top:14px">Hide optional</button>`
          : `<p class="tiny muted" style="margin:2px 0 12px">Iodine · selenium · vitamin K · choline · B1/B2/B3 — turn on if you skip seafood / iodized salt or want the full picture (rough estimates; usually not worth watching).</p><button class="btn btn-block" data-action="toggle-optional">Show optional</button>`}
      </div>

      <div class="section-label">Water 💧</div>
      <div class="card water-card">
        <div class="card-head"><h2>${cups} / ${goalCups} cups</h2><span class="sub">${cups * 250} / ${goalCups * 250} ml</span></div>
        <div class="cups">${cupBtns}</div>
        <div class="bar" style="margin-top:14px"><i style="width:${waterPct}%;background:linear-gradient(90deg,#38bdf8,#22d3ee)"></i></div>
        <div class="row-between" style="margin-top:14px">
          <div class="water-step"><button class="rnd" data-action="water-sub" aria-label="Remove a cup">−</button><span class="tiny muted">1 cup = 250 ml</span><button class="rnd" data-action="water-add" aria-label="Add a cup">+</button></div>
          <div class="tiny muted">Goal <button class="lnk" data-action="water-goal" data-d="-1" aria-label="Lower goal by one cup">−</button> <b>${goalCups}</b> <button class="lnk" data-action="water-goal" data-d="1" aria-label="Raise goal by one cup">+</button></div>
        </div>
      </div>

      <div class="section-label">Meals</div>
      <div class="card food-card">
        ${presets.length ? `
        <div class="preset-wrap">
          <div class="preset-head"><span class="tiny muted">⭐ Favorites · tap to log</span><button class="lnk" data-action="preset-manage">Manage</button></div>
          <div class="preset-chips">${presetChips}</div>
        </div>` : ''}
        ${meals.length ? `<div class="meal-list">${mealRows}</div>` : `<div class="food-empty">📷 Photo · ✏️ type it in · or one tap from Favorites above</div>`}
        <div class="btn-row" style="margin-top:${meals.length || presets.length ? '12' : '10'}px">
          ${V.Native.isNative
            ? `<button class="btn btn-primary btn-block" data-action="food-camera">📷 Photo</button>
               <button class="btn btn-block" data-action="food-photo">🖼 Library</button>`
            : `<button class="btn btn-primary btn-block" data-action="food-photo">📷 Photo</button>`}
          <button class="btn btn-block" data-action="food-text">✏️ Type</button>
        </div>
        <p class="tiny muted" style="margin-top:9px;text-align:center">${aiHint()}</p>
      </div>

      <div class="section-label">Calories · last 7 days</div>
      <div class="card">${trend}</div>

      <div class="section-label">Mediterranean diet · check-in</div>
      <div class="card">
        <div class="card-head"><h2>${dietCount}/8</h2><span class="sub" style="${dietDirty ? 'color:var(--warn)' : ''}">${dietDirty ? 'Unsaved changes' : 'Pick, then submit'}</span></div>
        <div class="chips">${dietChips}</div>
        <button class="btn ${dietDirty ? 'btn-primary' : ''} btn-block" data-action="diet-submit" ${dietDirty ? '' : 'disabled'} style="margin-top:14px">${dietDirty ? 'Submit ✓' : 'Submitted · no changes'}</button>
        <div class="bar" style="margin-top:16px"><i style="width:${dietPct}%;background:linear-gradient(90deg,var(--diet),var(--move))"></i></div>
        <div class="tiny muted" style="margin-top:12px">🔥 <b style="color:var(--text)">${dietStr}</b>-day streak (≥3 items)</div>
        ${dietGraph}
      </div>

      <p class="disclaimer">Calories and nutrients are AI estimates for reference only, not a substitute for professional nutrition or medical advice.</p>
    `;
  }

  // "45 g protein to go ≈ …" — the protein target is the one the physique plan cares about most
  function proteinTip(gap) {
    gap = Math.round(gap);
    if (gap < 10) return '';
    // single foods only while the amount is a normal serving; a big gap gets split across meals
    const opts = [
      [gap / 0.31, 300, (x) => `${Math.round(x / 10) * 10} g chicken breast`],
      [gap / 24, 2, (x) => { const n = Math.max(1, Math.round(x * 2) / 2); return `${n} scoop${n === 1 ? '' : 's'} of whey`; }],
      [gap / 17, 2, (x) => { const n = Math.max(1, Math.round(x * 2) / 2); return `${n} cup${n === 1 ? '' : 's'} of Greek yogurt`; }],
      [gap / 6, 4, (x) => { const n = Math.max(1, Math.round(x)); return `${n} egg${n === 1 ? '' : 's'}`; }],
    ].filter(([amt, max]) => amt <= max).map(([amt, , fmt]) => fmt(amt));
    const h = new Date().getHours();
    const mealsLeft = h < 10 ? 3 : h < 15 ? 2 : 1;
    const body = opts.length ? `≈ ${opts.join(' · ')}`
      : `split over the ${mealsLeft} meal${mealsLeft === 1 ? '' : 's'} left, ~${Math.round(gap / mealsLeft)} g each (a palm-sized piece of meat ≈ 25–30 g · a scoop of whey ≈ 24 g)`;
    return `<div class="protein-tip">🥩 <b>${gap} g</b> protein to go ${body}</div>`;
  }

  function isClosed(key, log) { return !!(log.closed && log.closed[key]); }

  function tile(sheet, ico, label, val, unit, foot, color) {
    return `
      <div class="tile" data-action="open-sheet" data-sheet="${sheet}">
        <div class="t-label" style="color:${color}">${ico}${label}</div>
        <div class="t-val">${val}${unit ? `<small> ${unit}</small>` : ''}</div>
        <div class="t-foot">${foot}</div>
      </div>`;
  }

  const DIET_KEYS = ['greens', 'fruit', 'fish', 'nuts', 'oliveOil', 'wholeGrains', 'noSugar', 'noProcessed'];
  function countDiet(d) { return DIET_KEYS.reduce((s, k) => s + (d[k] ? 1 : 0), 0); }
  function goalsMet(l) {
    const r = l.reps || {}, g = Store.profile.repGoals || { pushup: 100, pullup: 20 };
    let m = 0;
    ['pushup', 'pullup'].forEach((k) => { if ((r[k] || 0) >= (g[k] || Infinity)) m++; });
    return m;
  }
  // build a Monday-aligned chronological day array for the contribution graph
  function contribDays(weeks, fn) {
    const t = todayISO();
    const curMon = addDays(t, -V.weekdayMon(t));
    const start = addDays(curMon, -(weeks - 1) * 7);
    const end = addDays(curMon, 6);
    const days = [];
    let cur = start;
    while (cur <= end) {
      const r = fn(Store.getLog(cur), cur);
      days.push({ date: cur, level: r.level, label: r.label, future: cur > t, today: cur === t });
      cur = addDays(cur, 1);
    }
    return days;
  }

  function fmtNum(n) { return Number.isInteger(n) ? n : Math.round(n * 10) / 10; }
  function weekProgress(iso) {
    const ws = TR.weekStatus(Store.state.logs, iso, Store.profile);
    return `Strength ${ws.strength}/${ws.planStrength} · Cardio ${ws.cardioMin}/${ws.goalMin} min`;
  }
  function weightDelta() {
    const start = Store.profile.startWeight, now = Store.latestWeight();
    if (start == null || now == null) return 'Weigh in fasted, mornings';
    const d = Math.round((now - start) * 10) / 10;
    if (d === 0) return 'Same as start';
    return d < 0 ? `↓ ${Math.abs(d)} kg from start` : `↑ ${d} kg from start`;
  }

  function animateRings() {
    $$('.ring-bar').forEach((bar) => {
      const target = bar.getAttribute('stroke-dashoffset');
      const dash = parseFloat(bar.getAttribute('stroke-dasharray'));
      bar.style.transition = 'none';
      bar.setAttribute('stroke-dashoffset', dash);
      bar.getBoundingClientRect();
      requestAnimationFrame(() => {
        bar.style.transition = 'stroke-dashoffset 1s cubic-bezier(.22,1,.36,1)';
        bar.setAttribute('stroke-dashoffset', target);
      });
    });
  }

  /* ============================ SHEETS ============================ */
  function ratingRow(name, val, max = 5, labels) {
    let b = '';
    for (let i = 1; i <= max; i++) {
      b += `<button type="button" class="${val === i ? 'on' : ''}" data-rate="${name}" data-v="${i}">${labels ? labels[i - 1] : i}</button>`;
    }
    return `<div class="rating" data-rating="${name}">${b}</div>`;
  }
  function wireRatings(sheet, store) {
    $$('[data-rate]', sheet).forEach((btn) => btn.addEventListener('click', () => {
      const name = btn.dataset.rate;
      store[name] = Number(btn.dataset.v);
      $$(`[data-rate="${name}"]`, sheet).forEach((b) => b.classList.toggle('on', b === btn));
      haptic();
    }));
  }

  /* --------------------------- AI food estimator -------------------------- */
  // The analyze endpoint lives on a user-configured server (untrusted input on
  // native) — coerce every field to its expected type before it reaches
  // innerHTML templates or synced storage.
  function sanitizeNutrition(n) {
    n = n && typeof n === 'object' ? n : {};
    const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
    const str = (v, len) => String(v == null ? '' : v).slice(0, len);
    const out = {};
    ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'].concat(Store.microKeys()).forEach((k) => { out[k] = num(n[k]); });
    out.confidence = Math.max(0, Math.min(1, num(n.confidence)));
    out.name = str(n.name, 80);
    out.serving = str(n.serving, 80);
    out.notes = str(n.notes, 300);
    out.items = Array.isArray(n.items) ? n.items.slice(0, 20).map((it) => ({
      name: str(it && it.name, 60), kcal: num(it && it.kcal),
      protein_g: num(it && it.protein_g), carbs_g: num(it && it.carbs_g), fat_g: num(it && it.fat_g),
    })) : [];
    return out;
  }
  // Downscale + JPEG-encode client-side so uploads stay ~100-250 KB and fast.
  function compressImage(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) { reject(new Error('bad image')); return; }
        const scale = Math.min(1, maxDim / Math.max(w, h));
        w = Math.round(w * scale); h = Math.round(h * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        try { resolve(canvas.toDataURL('image/jpeg', quality)); } catch (e) { reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image load failed')); };
      img.src = url;
    });
  }

  async function onFoodPhoto(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';              // allow re-picking the same file later
    if (!file) return;
    const iso = App.viewDate;
    let dataUrl;
    try { dataUrl = await compressImage(file, 1024, 0.82); }
    catch (err) { toast("Couldn't read this image", 'warn'); return; }
    openFoodDescribe(dataUrl, iso);
  }

  // optional portion/description step — the text is sent to the AI as a hint so it can
  // size the estimate correctly (e.g. "300ml" for milk, "2 slices" for bread).
  function openFoodDescribe(dataUrl, iso) {
    openSheet(`
      <h3>Portion / notes <span class="tiny muted">(optional)</span></h3>
      <div class="sheet-sub">Add portions the AI can't judge for a better estimate, e.g. "300 ml milk", "2 slices of bread", "half a bowl of rice", "fist-sized"</div>
      <img class="food-preview" src="${dataUrl}" alt="Preview">
      <input id="food-hint" class="text-input" type="text" enterkeyhint="go" placeholder="e.g. 300 ml / 2 slices / a big bowl (optional)" autocomplete="off">
      <div class="btn-row" style="margin-top:16px">
        <button class="btn btn-block" data-action="close">Cancel</button>
        <button class="btn btn-primary btn-block" id="food-analyze">Analyze ✓</button>
      </div>`, (sheet) => {
      const input = $('#food-hint', sheet);
      const go = () => analyzeFoodPhoto(dataUrl, input.value.trim(), iso);
      $('#food-analyze', sheet).addEventListener('click', go);
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
      setTimeout(() => { try { input.focus(); } catch (e) {} }, 60);
    });
  }

  // Where 📷 / ✏️ estimates come from: 'direct' = this device calls the cloud endpoint saved
  // in Me → AI food estimates (no Mac server needed); 'server' = the Mac server's /api/analyze-food;
  // 'none' = neither is configured (⭐ Favorites still work).
  // per-provider defaults: any OpenAI-compatible endpoint (nutrition-ai.js), or Claude through the
  // official Anthropic SDK (claude-ai.js)
  const AI_DEFAULTS = {
    openai: { base: 'https://api.openai.com', model: 'gpt-6-luna', key: 'sk-…' },
    anthropic: { base: 'https://api.anthropic.com', model: 'claude-sonnet-5-5', key: 'sk-ant-…' },
  };
  const aiDefaults = (provider) => AI_DEFAULTS[provider === 'anthropic' ? 'anthropic' : 'openai'];
  // the one entry point for device-direct estimates, whichever provider is configured
  function analyzeDirect(cfg, input, timeoutMs) {
    const d = aiDefaults(cfg.provider);
    const opts = Object.assign({ baseUrl: cfg.baseUrl || d.base, apiKey: cfg.apiKey, model: cfg.model || d.model, timeoutMs }, input);
    return cfg.provider === 'anthropic' ? V.ClaudeAI.analyze(opts) : V.NutritionAI.analyze(opts);
  }
  function aiMode() {
    if (V.Native.getAiConfig().apiKey) return 'direct';
    return V.Native.apiUrl('/api/analyze-food') == null ? 'none' : 'server';
  }
  function aiHint() {
    const m = aiMode();
    if (m === 'direct') { const ai = V.Native.getAiConfig(); return `📷 / ✏️ estimated directly by ${esc(ai.model || aiDefaults(ai.provider).model)} (no computer needed) · ⭐ Favorites use saved values and work offline`; }
    if (m === 'server') return V.Native.isNative
      ? '📷 / ✏️ AI estimates via your computer server · ⭐ Favorites use saved values and work offline'
      : '📷 / ✏️ AI estimates via the server proxy · ⭐ Favorites use saved values and work offline';
    return '📷 / ✏️ add an API key in "Me → AI food estimates" or connect to a computer server first · ⭐ Favorites work offline';
  }

  // meal slots — the app picks one from the clock, the user can change it before / after saving
  const MEAL_SLOTS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['snack', 'Snack'], ['dinner', 'Dinner']];
  const slotLabel = (k) => (MEAL_SLOTS.find((x) => x[0] === k) || [null, ''])[1];
  function slotByClock(d) {
    const h = (d || new Date()).getHours();
    return h < 10 ? 'breakfast' : h < 14 ? 'lunch' : h < 17 ? 'snack' : h < 21 ? 'dinner' : 'snack';
  }
  // portion correction: scale every amount of an estimate (macros, micros, items) by f
  function scaleNutrition(n, f) {
    const r1 = (x) => Math.round((Number(x) || 0) * f * 10) / 10;
    const out = Object.assign({}, n);
    ['protein_g', 'carbs_g', 'fat_g', 'fiber_g'].concat(Store.microKeys()).forEach((k) => { out[k] = r1(n[k]); });
    out.kcal = Math.round((Number(n.kcal) || 0) * f);
    out.items = (n.items || []).map((it) => Object.assign({}, it, { kcal: Math.round((Number(it.kcal) || 0) * f), protein_g: r1(it.protein_g), carbs_g: r1(it.carbs_g), fat_g: r1(it.fat_g) }));
    return out;
  }
  const PORTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  // "1 bowl ~600 g ×1.5" scaled by 0.5 → "1 bowl ~600 g ×0.75" (one combined factor, dropped at ×1)
  function servingTimes(serving, f) {
    const m = /^(.*?)\s*×([\d.]+)$/.exec(String(serving || ''));
    const base = m ? m[1] : String(serving || '');
    const total = Math.round((m ? Number(m[2]) : 1) * f * 100) / 100;
    return total === 1 ? base : `${base} ×${total}`.trim();
  }

  // 📷 and ✏️ both end here. A run id lets Cancel drop a result that arrives after the user gave up.
  async function runFoodAnalysis(input, iso) {
    const mode = aiMode();
    if (mode === 'none') { openFoodError('standalone'); return; }
    const ai = V.Native.getAiConfig();
    const run = (App._aiRun = (App._aiRun || 0) + 1);
    const ctrl = new AbortController();
    openFoodAnalyzing(input.hint || '', mode === 'direct' ? (ai.model || aiDefaults(ai.provider).model) : 'AI', () => { App._aiRun++; ctrl.abort(); });
    try {
      let n;
      if (mode === 'direct') {
        n = await analyzeDirect(ai, { image: input.image, text: input.text, hint: input.hint, signal: ctrl.signal }, 60000);
      } else {
        const t = setTimeout(() => ctrl.abort(), 70000);
        try {
          const r = await fetch(V.Native.apiUrl('/api/analyze-food'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: input.image, text: input.text, hint: input.hint || undefined }),
            signal: ctrl.signal,
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.ok) throw new Error(j.error || ('HTTP ' + r.status));
          n = j.nutrition;
        } finally { clearTimeout(t); }
      }
      if (run !== App._aiRun) return;   // cancelled meanwhile
      openFoodResult(sanitizeNutrition(n), iso, input);
    } catch (err) {
      if (run !== App._aiRun) return;
      openFoodError(err, mode, input, iso);
    }
  }
  function analyzeFoodPhoto(dataUrl, hint, iso) { return runFoodAnalysis({ image: dataUrl, hint }, iso); }

  function openFoodAnalyzing(hint, who, onCancel) {
    openSheet(`
      <div class="food-analyzing">
        <div class="spinner"></div>
        <h3 style="margin-top:18px">Analyzing food…</h3>
        <div class="sheet-sub" style="margin-bottom:0">${esc(who || 'AI')} is identifying the food and estimating portions and calories, usually 5–20 s${hint ? `<br><span class="muted">Note: ${esc(hint)}</span>` : ''}</div>
        <button class="btn btn-block" id="food-cancel" style="margin-top:18px">Cancel</button>
      </div>`, (sheet) => {
      $('#food-cancel', sheet).addEventListener('click', () => { if (onCancel) onCancel(); closeSheet(); });
    });
  }

  function openFoodError(err, mode, input, iso) {
    const msg = err === 'standalone' ? 'standalone' : String((err && err.message) || err);
    const status = err && err.status;
    let friendly = msg;
    if (/OAuth|access token has expired|re-?authenticate/i.test(msg)) {
      friendly = 'The Claude login of the AI proxy (CLIProxyAPI) on your computer has expired. In a terminal on the computer, cd to your CLIProxyAPI folder and run: ./cli-proxy-api -claude-login -config config.yaml , then try again. Or add an API key in "Me → AI food estimates" so the phone calls Claude directly.';
    } else if (msg === 'standalone') {
      friendly = 'AI estimates aren\'t set up yet. Add an API key in "Me → AI food estimates" and the phone calls the AI directly (no computer needed), or connect to the Vital server on your computer in "Me → Data sync". You can also log in one tap with "⭐ Favorites".';
    } else if (mode === 'direct') {
      const claude = V.Native.getAiConfig().provider === 'anthropic';
      if (err && err.code === 'refusal') friendly = 'Claude declined this estimate (safety policy). Try a clearer photo, or describe the meal in words with ✏️.';
      else if (status === 401 || status === 403) friendly = `The AI endpoint rejected the API key (HTTP ${status}). Check in "Me → AI food estimates" that the key is correct and hasn't expired.`;
      else if (status === 404) friendly = 'Endpoint URL or model not found (HTTP 404). Check the endpoint URL and model name in "Me → AI food estimates".';
      else if (status === 429) friendly = 'The AI endpoint is rate-limiting you or the quota is used up (HTTP 429). Try again later.';
      else if (status === 400) friendly = !claude && /reasoning/i.test(msg)
        ? `This model doesn't support a parameter direct mode needs (reasoning_effort "none"): ${msg.slice(0, 120)}. Use ${AI_DEFAULTS.openai.model} or gpt-6-sol instead.`
        : `The AI endpoint rejected the request parameters (HTTP 400): ${msg.slice(0, 160)}`;
      else if (err && err.code === 'timeout') friendly = 'AI request timed out. Check your connection and try again.';
      else if (err && err.code === 'network') friendly = 'Can\'t reach the AI endpoint. Check the phone\'s network, or the endpoint URL in "Me → AI food estimates".';
    } else if (V.Native.isNative && /Failed to fetch|NetworkError|connection failed|503|ECONNREFUSED|abort|not connected|Load failed|timed out|timeout/i.test(msg)) {
      friendly = 'Can\'t reach the Vital server. Make sure the server and the AI proxy are running on your computer and the phone is on the same Wi-Fi, or add an API key in "Me → AI food estimates" so the phone connects directly.';
    } else if (/connection failed|503|ECONNREFUSED|no response|returned no|abort|not connected|timed out|timeout/i.test(msg)) {
      friendly = 'AI service not connected. Make sure the server\'s AI proxy (CLIProxyAPI by default, port 8317) is running, then try again.';
    }
    openSheet(`
      <h3>Analysis failed</h3>
      <div class="sheet-sub" style="user-select:text">${esc(friendly)}</div>
      <div class="btn-row">
        <button class="btn btn-block" data-action="close">OK</button>
        ${input && err !== 'standalone' ? '<button class="btn btn-primary btn-block" id="food-retry">Retry</button>' : ''}
      </div>`, (sheet) => {
      const rt = $('#food-retry', sheet);
      if (rt) rt.addEventListener('click', () => runFoodAnalysis(input, iso));
    });
  }

  // review before saving: portion correction, meal slot, protein context, or "Not right? Re-estimate"
  function openFoodResult(n0, iso, input) {
    input = input || {};
    const hint = input.hint || '';
    const notFood = /not\s*food|no\s*food|unrecogni[sz]ed/i.test(n0.name || '') || (n0.kcal === 0 && n0.confidence === 0);
    const conf = Math.round((n0.confidence || 0) * 100);
    const confCls = n0.confidence >= 0.66 ? 'hi' : n0.confidence >= 0.4 ? 'mid' : 'lo';
    const st = { f: 1, slot: slotByClock() };
    const T = Store.nutritionTargets(iso);
    const eaten = Store.dayNutrition(iso).protein;
    const body = () => {
      const n = scaleNutrition(n0, st.f);
      const left = Math.max(0, Math.round(T.protein - eaten - n.protein_g));
      const itemRows = (n.items || []).map((it) => `<tr><td>${esc(it.name)}</td><td>${it.kcal} kcal${it.protein_g ? ` · ${it.protein_g} g protein` : ''}</td></tr>`).join('');
      return `
        <div class="kcal-hero"><b>${n.kcal}</b> <span>kcal</span></div>
        <div class="macro-grid">
          <div><b>${n.protein_g}</b><span>Protein g</span></div>
          <div><b>${n.carbs_g}</b><span>Carbs g</span></div>
          <div><b>${n.fat_g}</b><span>Fat g</span></div>
          <div><b>${n.fiber_g}</b><span>Fiber g</span></div>
        </div>
        <p class="tiny muted" style="text-align:center;margin:8px 0 0">With this meal, today's protein: ${left ? `<b style="color:var(--text)">${left} g</b> to go` : '<b style="color:var(--good)">target met ✓</b>'} (goal ${T.protein} g)</p>
        ${itemRows ? `<table class="item-table">${itemRows}</table>` : ''}`;
    };
    openSheet(`
      <h3>${esc(n0.name)}</h3>
      <div class="sheet-sub">${esc(n0.serving || 'Estimate')} · confidence <span class="meal-conf ${confCls}">${conf}%</span></div>
      ${hint ? `<div class="hint-chip">📝 Your note: ${esc(hint)}</div>` : ''}
      ${notFood ? `<p class="food-warn">No food detected. Try a clearer photo, or describe it in words with ✏️.</p>` : `
        <div id="fr-body">${body()}</div>
        ${n0.notes ? `<p class="tiny muted" style="margin-top:10px">💡 ${esc(n0.notes)}</p>` : ''}
        <div class="fld"><span>Wrong portion? Adjust to what you ate</span><div class="seg" id="fr-portion">${PORTIONS.map((f) => `<button type="button" class="seg-b ${f === 1 ? 'on' : ''}" data-v="${f}">×${f}</button>`).join('')}</div></div>
        <div class="fld"><span>Meal</span><div class="seg" id="fr-slot">${MEAL_SLOTS.map(([k, t]) => `<button type="button" class="seg-b ${k === st.slot ? 'on' : ''}" data-v="${k}">${t}</button>`).join('')}</div></div>
        <label class="preset-save"><input type="checkbox" id="food-preset" ${Store.isPreset(n0.name) ? 'checked' : ''}><span>⭐ Also save as a Favorite · one tap next time, no photo</span></label>`}
      <div id="fr-fix" hidden>
        <textarea id="fr-fix-text" class="text-input food-textarea" rows="2" placeholder="What's off? e.g. &quot;only half a bowl of rice&quot;, &quot;it was sugar-free&quot;, &quot;plus a fried egg&quot;"></textarea>
        <button class="btn btn-primary btn-block" id="fr-fix-go" style="margin-top:10px">Re-estimate with correction</button>
      </div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn btn-block" id="fr-redo">${notFood ? 'Add a note and retry' : 'Not right? Re-estimate'}</button>
        ${notFood ? '<button class="btn btn-block" data-action="close">Close</button>' : `<button class="btn btn-primary btn-block" id="food-save">Save ✓</button>`}
      </div>`, (sheet) => {
      const seg = (id, fn) => sheet.querySelectorAll('#' + id + ' .seg-b').forEach((b) => b.addEventListener('click', () => {
        sheet.querySelectorAll('#' + id + ' .seg-b').forEach((x) => x.classList.toggle('on', x === b)); fn(b.dataset.v); haptic();
      }));
      seg('fr-portion', (v) => { st.f = Number(v); $('#fr-body', sheet).innerHTML = body(); });
      seg('fr-slot', (v) => { st.slot = v; });
      $('#fr-redo', sheet).addEventListener('click', () => { const fx = $('#fr-fix', sheet); fx.hidden = false; $('#fr-fix-text', sheet).focus(); });
      $('#fr-fix-go', sheet).addEventListener('click', () => {
        const fix = $('#fr-fix-text', sheet).value.trim();
        if (!fix) { toast("Say what's off first", 'warn'); return; }
        const prev = `previous estimate was "${n0.name}" ${n0.kcal} kcal${n0.serving ? ' (' + n0.serving + ')' : ''}`;
        const next = input.image
          ? Object.assign({}, input, { hint: `${hint ? hint + '; ' : ''}Correction: ${fix} (${prev}; please re-estimate with this correction)` })
          : Object.assign({}, input, { text: `${input.text}. Correction: ${fix} (${prev}; please re-estimate with this correction)` });
        runFoodAnalysis(next, iso);
      });
      const save = $('#food-save', sheet);
      if (save) save.addEventListener('click', () => {
        const n = scaleNutrition(n0, st.f);
        const list = (Store.getLog(iso).meals || []).slice();
        list.push(Object.assign({
          id: 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36),
          time: new Date().toISOString(),
          hint: hint || '',
          slot: st.slot,
        }, n, { serving: servingTimes(n.serving, st.f) }));
        Store.setLog(iso, { meals: list });
        const pc = $('#food-preset', sheet);
        const asPreset = pc && pc.checked;
        if (asPreset) Store.addPreset(n);
        haptic([10, 30]);
        closeSheet();
        toast(`Logged · ${slotLabel(st.slot)} · ${n.kcal} kcal · protein ${Math.round(n.protein_g)} g` + (asPreset ? ' · saved as Favorite ⭐' : ''));
      });
    });
  }

  // edit a saved meal: name, meal slot, portion (relative to what was saved), delete
  function openMealEdit(iso, id) {
    const meals = Store.getLog(iso).meals || [];
    const m0 = meals.find((m) => m.id === id);
    if (!m0) return;
    const st = { f: 1, slot: m0.slot || slotByClock(m0.time ? new Date(m0.time) : new Date()) };
    const preview = () => { const n = scaleNutrition(m0, st.f); return `<b>${n.kcal}</b> kcal · protein ${n.protein_g} g · carbs ${n.carbs_g} g · fat ${n.fat_g} g`; };
    openSheet(`
      <h3>Edit meal</h3>
      <div class="sheet-sub">${esc(m0.serving || '')}${m0.time ? ' · ' + new Date(m0.time).toTimeString().slice(0, 5) : ''}</div>
      <div class="field"><label>Name</label><input id="me-name" value="${esc(m0.name)}" maxlength="80"></div>
      <div class="fld"><span>Meal</span><div class="seg" id="me-slot">${MEAL_SLOTS.map(([k, t]) => `<button type="button" class="seg-b ${k === st.slot ? 'on' : ''}" data-v="${k}">${t}</button>`).join('')}</div></div>
      <div class="fld"><span>Portion (relative to saved)</span><div class="seg" id="me-portion">${PORTIONS.map((f) => `<button type="button" class="seg-b ${f === 1 ? 'on' : ''}" data-v="${f}">×${f}</button>`).join('')}</div></div>
      <p class="tiny muted" id="me-prev" style="text-align:center;margin:12px 0 0">${preview()}</p>
      <div class="btn-row" style="margin-top:16px">
        <button class="btn btn-danger btn-block" id="me-del">Delete</button>
        <button class="btn btn-primary btn-block" id="me-save">Save ✓</button>
      </div>`, (sheet) => {
      const seg = (sid, fn) => sheet.querySelectorAll('#' + sid + ' .seg-b').forEach((b) => b.addEventListener('click', () => {
        sheet.querySelectorAll('#' + sid + ' .seg-b').forEach((x) => x.classList.toggle('on', x === b)); fn(b.dataset.v); haptic();
      }));
      seg('me-slot', (v) => { st.slot = v; });
      seg('me-portion', (v) => { st.f = Number(v); $('#me-prev', sheet).innerHTML = preview(); });
      $('#me-del', sheet).addEventListener('click', () => {
        Store.setLog(iso, { meals: (Store.getLog(iso).meals || []).filter((m) => m.id !== id) });
        closeSheet(); toast('Meal deleted');
      });
      $('#me-save', sheet).addEventListener('click', () => {
        const name = $('#me-name', sheet).value.trim() || m0.name;
        const list = (Store.getLog(iso).meals || []).map((m) => (m.id !== id ? m : Object.assign({}, scaleNutrition(m, st.f), {
          name, slot: st.slot, serving: servingTimes(m.serving, st.f),
        })));
        Store.setLog(iso, { meals: list });
        closeSheet(); toast('Updated');
      });
    });
  }

  // type-it-in: describe a meal in words; the text is sent to the same local Claude
  // estimator (so micros still get tracked) and flows into the normal result sheet.
  function openFoodText(iso) {
    openSheet(`
      <h3>Type a meal <span class="tiny muted">(AI estimates nutrition)</span></h3>
      <div class="sheet-sub">Describe the meal in words; the more specific, the better. e.g. "a bowl of beef noodle soup + a fried egg", "200 g grilled chicken breast + half a bowl of rice", "a latte and a croissant"</div>
      <textarea id="food-text" class="text-input food-textarea" rows="3" enterkeyhint="go" placeholder="e.g. two boiled eggs, an ear of corn, a glass of soy milk" autocomplete="off"></textarea>
      <div class="btn-row" style="margin-top:16px">
        <button class="btn btn-block" data-action="close">Cancel</button>
        <button class="btn btn-primary btn-block" id="food-text-go">Analyze ✓</button>
      </div>`, (sheet) => {
      const input = $('#food-text', sheet);
      const go = () => { const t = input.value.trim(); if (!t) { toast('Type a meal first', 'warn'); return; } analyzeFoodText(t, iso); };
      $('#food-text-go', sheet).addEventListener('click', go);
      // ⌘/Ctrl+Enter submits; plain Enter stays as a newline in the textarea
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); go(); } });
      setTimeout(() => { try { input.focus(); } catch (e) {} }, 60);
    });
  }

  function analyzeFoodText(text, iso) { return runFoodAnalysis({ text }, iso); }

  // Favorites · manage saved presets (rename via re-star; here you can delete them)
  function openPresetManage() {
    const presets = Store.presets || [];
    const rows = presets.length ? presets.map((p) => `
      <div class="meal-row">
        <div class="meal-info">
          <div class="meal-name">⭐ ${esc(p.name)}</div>
          ${p.serving ? `<div class="meal-sub">${esc(p.serving)}</div>` : ''}
        </div>
        <div class="meal-kcal"><b>${p.kcal}</b> kcal</div>
        <button class="meal-del" data-action="preset-del" data-id="${p.id}" aria-label="Delete">✕</button>
      </div>`).join('') : `<div class="food-empty">No Favorites yet. Tap ☆ next to any meal, or tick "Also save as a Favorite" on a photo or typed result.</div>`;
    openSheet(`
      <h3>Favorites</h3>
      <div class="sheet-sub">Your quick foods: one tap on the Nutrition tab logs a meal, no photo needed.</div>
      <div class="meal-list">${rows}</div>
      <div class="btn-row" style="margin-top:16px"><button class="btn btn-primary btn-block" data-action="close">Done</button></div>`);
  }

  function openLogSheet(which) {
    if (which === 'lowerback') return openLowerBackTrainer();
    if (which === 'flarecare') return openCircuitTrainer(CIRCUIT.flarecare);
    if (which === 'legs') return openLegTrainer();
    if (which === 'tendon') return openTendonTrainer();
    if (which === 'massage') return openMassageTrainer();
    if (which === 'neck') return openNeckTrainer();
    if (which === 'decomp') return openDecompTrainer();
    if (which === 'mind') return V.MindUI.open();
    if (which === 'rx') return V.RxUI.open();
    if (which === 'aerobic' || which === 'cardio') return V.TrainUI.openRunLog(App.viewDate);
    if (which === 'waist') return V.TrainUI.openCheckin(App.viewDate);

    const iso = App.viewDate;
    const log = Store.getLog(iso);
    const dateLbl = humanDate(iso);

    if (which === 'sleep') {
      const tmp = { quality: log.sleep.quality || 0 };
      openSheet(`
        <h3>Sleep</h3><div class="sheet-sub">${dateLbl} · goal 7–9 h · you can copy the duration from WHOOP</div>
        <div class="field"><label>Duration (hours)</label><input type="number" inputmode="decimal" step="0.5" id="f-h" value="${log.sleep.hours ?? ''}" placeholder="e.g. 7.5"></div>
        <div class="field"><label>Sleep quality</label>${ratingRow('quality', tmp.quality)}</div>
        <div class="callout info" style="margin-bottom:14px"><span>${Icons.info}</span><div>Loud snoring, waking up gasping, sleepy during the day? Consider a sleep study to rule out OSA.</div></div>
        <div class="btn-row"><button class="btn btn-block" data-action="close">Cancel</button><button class="btn btn-primary btn-block" id="f-save">Save ✓</button></div>`, (sheet) => {
        wireRatings(sheet, tmp);
        $('#f-save', sheet).addEventListener('click', () => {
          const h = $('#f-h', sheet).value ? Number($('#f-h', sheet).value) : null;
          Store.setLog(iso, { sleep: { hours: h, quality: tmp.quality } });
          closeSheet(); toast('Sleep logged');
        });
      });
    }

    else if (which === 'weight') {
      openSheet(`
        <h3>Weight</h3><div class="sheet-sub">${dateLbl}${Store.profile.goalWeight ? ' · goal ' + Store.profile.goalWeight + ' kg' : ''}</div>
        <div class="field"><label>Weight (kg)</label><input type="number" inputmode="decimal" step="0.1" id="f-w" value="${log.weight ?? (Store.latestWeight() ?? '')}"></div>
        <div class="callout info" style="margin-bottom:14px"><span>${Icons.info}</span><div>Weigh in after waking and using the bathroom, before eating. At least 3 times a week: the app uses the <b>7-day average</b> to judge your rate of gain (target +0.1–0.2 kg a week), so ignore day-to-day swings.</div></div>
        <div class="btn-row"><button class="btn btn-block" data-action="close">Cancel</button><button class="btn btn-primary btn-block" id="f-save">Save ✓</button></div>`, (sheet) => {
        $('#f-save', sheet).addEventListener('click', () => {
          const w = $('#f-w', sheet).value ? Number($('#f-w', sheet).value) : null;
          Store.setLog(iso, { weight: w });
          if (w != null && Store.profile.startWeight == null) Store.setProfile({ startWeight: w });
          closeSheet(); toast('Weight logged');
        });
      });
    }

    else if (which === 'mood') {
      const tmp = { stress: log.stress || 0 };
      openSheet(`
        <h3>Mood / stress</h3><div class="sheet-sub">${dateLbl} · 1 = tense, anxious · 5 = relaxed, calm</div>
        <div class="field">${ratingRow('stress', tmp.stress, 5, ['😣', '😟', '😐', '🙂', '😌'])}</div>
        <div class="callout info" style="margin-bottom:14px"><span>${Icons.info}</span><div>Chronic stress keeps cortisol up and gets in the way of sleep and recovery. 10 minutes of mindfulness a day helps break the cycle.</div></div>
        <div class="btn-row"><button class="btn btn-block" data-action="close">Cancel</button><button class="btn btn-primary btn-block" id="f-save">Save ✓</button></div>`, (sheet) => {
        wireRatings(sheet, tmp);
        $('#f-save', sheet).addEventListener('click', () => { Store.setLog(iso, { stress: tmp.stress }); closeSheet(); toast('Logged'); });
      });
    }

    else if (which === 'notes') {
      openSheet(`
        <h3>Today's notes</h3><div class="sheet-sub">${dateLbl}</div>
        <div class="field"><textarea id="f-notes" rows="5" placeholder="Anything worth noting: how you feel, training details…">${(log.notes || '').replace(/</g, '&lt;')}</textarea></div>
        <div class="btn-row"><button class="btn btn-block" data-action="close">Cancel</button><button class="btn btn-primary btn-block" id="f-save">Save ✓</button></div>`, (sheet) => {
        $('#f-save', sheet).addEventListener('click', () => { Store.setLog(iso, { notes: $('#f-notes', sheet).value }); closeSheet(); toast('Notes saved'); });
      });
    }
  }

  /* ============ GUIDED TRAINERS · shared audio + haptic cues ============ */
  let _audioCtx = null;
  // Unlock WebAudio from a user gesture (tap). iOS/Chrome keep a context created
  // outside a gesture 'suspended', so the timer-driven beeps stay silent. Creating +
  // resuming it here, plus a silent 1-frame buffer, unlocks audio for the session.
  function unlockAudio() {
    try {
      // iOS 16.4+: route through the 'playback' session so the hardware mute/ring
      // switch does NOT silence the trainer beeps.
      if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch (e) {} }
      _audioCtx = _audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (_audioCtx.state === 'suspended') _audioCtx.resume();
      const src = _audioCtx.createBufferSource();
      src.buffer = _audioCtx.createBuffer(1, 1, 22050);
      src.connect(_audioCtx.destination); src.start(0);
    } catch (e) {}
  }
  // Re-wake WebAudio after the app is backgrounded. Switching to another app (or
  // locking the phone) suspends the AudioContext — on iOS it can go to a non-standard
  // 'interrupted' state. Without an explicit resume the trainer beeps stay silent
  // until the next tap, which is exactly the "sound disappears after switching apps"
  // bug. Called on every return-to-foreground and on any tap, and is a no-op when
  // the context is already running.
  function resumeAudio() {
    try {
      if (!_audioCtx) return;
      if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch (e) {} }
      // resume() returns a promise — swallow a blocked/rejected resume so it doesn't
      // surface as an unhandled rejection (the next tap's resume will retry anyway).
      if (_audioCtx.state !== 'running') { const p = _audioCtx.resume(); if (p && p.catch) p.catch(() => {}); }
    } catch (e) {}
  }
  // the shared AudioContext, for screens that synthesize their own cues (mind-ui.js)
  function audioCtx() {
    try {
      _audioCtx = _audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (_audioCtx.state === 'suspended') _audioCtx.resume();
      return _audioCtx;
    } catch (e) { return null; }
  }
  function ktBeep(phase) {
    if (!App._sound) return;
    try {
      _audioCtx = _audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (_audioCtx.state === 'suspended') _audioCtx.resume();
      const freq = { contract: 660, relax: 392, rest: 330, ready: 520, done: 880 }[phase];
      if (!freq) return;
      const t = _audioCtx.currentTime;
      const o = _audioCtx.createOscillator(), g = _audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); g.connect(_audioCtx.destination);
      o.start(t); o.stop(t + 0.24);
      if (phase === 'done') { // little chord
        [660, 990].forEach((f, i) => { const o2 = _audioCtx.createOscillator(), g2 = _audioCtx.createGain(); o2.frequency.value = f; g2.gain.setValueAtTime(0.0001, t + 0.12 + i * 0.1); g2.gain.exponentialRampToValueAtTime(0.05, t + 0.14 + i * 0.1); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.34 + i * 0.1); o2.connect(g2); g2.connect(_audioCtx.destination); o2.start(t + 0.12 + i * 0.1); o2.stop(t + 0.36 + i * 0.1); });
      }
    } catch (e) {}
  }
  function ktVibrate(phase) {
    try {
      const v = { contract: [45], relax: [14], rest: [25, 30, 25], ready: [12], done: [70, 50, 70, 50, 120] }[phase];
      if (v && navigator.vibrate) navigator.vibrate(v);
    } catch (e) {}
  }

  // short blip for the last-5-seconds countdown
  function ktTick() {
    if (!App._sound) return;
    try {
      _audioCtx = _audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (_audioCtx.state === 'suspended') _audioCtx.resume();
      const t = _audioCtx.currentTime;
      const o = _audioCtx.createOscillator(), g = _audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = 740;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      o.connect(g); g.connect(_audioCtx.destination);
      o.start(t); o.stop(t + 0.13);
    } catch (e) {}
  }
  // rising two-tone "go" played at the start of each new round / set
  function ktStart() {
    if (!App._sound) return;
    try {
      _audioCtx = _audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (_audioCtx.state === 'suspended') _audioCtx.resume();
      const t = _audioCtx.currentTime;
      [[523, 0], [880, 0.13]].forEach(([f, dt]) => {
        const o = _audioCtx.createOscillator(), g = _audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + dt);
        g.gain.exponentialRampToValueAtTime(0.08, t + dt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.18);
        o.connect(g); g.connect(_audioCtx.destination);
        o.start(t + dt); o.stop(t + dt + 0.2);
      });
    } catch (e) {}
  }

  /* ============ GENERIC CIRCUIT TRAINER (lower-back / neck) ============ */
  const CIRCUIT = {
    lowerback: {
      title: 'Core endurance circuit',
      sub: 'Optional extra work — weighted abs are already on lower-body day. Pick a few moves; 2–3 sets each is plenty. Circle grows = hold the effort, shrinks = rest. Stop right away if your back hurts.',
      exercises: () => V.CORE, color: '#fb923c', workClass: 'lb-work',
      defaults: { work: 30, rest: 5, sets: 3 }, logField: 'lowerback', exLabel: 'Move',
      tip: 'Keep your core braced · go at your own pace; stop if your back hurts', done: 'Core circuit done ✓',
    },
    flarecare: {
      title: 'Back flare · Relief routine',
      sub: 'During a flare, 1–2 times a day: flexion-biased, all lying down, no load, about 15 min. Stay in a pain-free range; skip any move that sends numbness / burning further down the leg. The nerve slider is optional; tap it to add it.',
      exercises: () => V.FLARE, color: '#fb923c', workClass: 'lb-work',
      defaults: { work: 30, rest: 10, sets: 2 }, logField: 'flarecare', exLabel: 'Move',
      tip: 'Slow, within a pain-free range · stop if leg symptoms get worse', done: 'Relief routine done ✓',
    },
    legs: {
      title: 'Guided legs',
      sub: 'Optional extra work — isometric leg work is already on lower-body day. The first 5 are the original posterior-chain / walking moves, the last 5 are isometric holds; pick a few. Circle grows = effort, shrinks = rest. Keep a neutral spine throughout and stop right away if a knee or your back complains.',
      exercises: () => V.LEGS, color: '#34d399', workClass: 'leg-work',
      defaults: { work: 30, rest: 5, sets: 3 }, logField: 'legs', exLabel: 'Move',
      tip: 'Neutral spine · slow and controlled; stop if a knee or your back complains', done: 'Leg workout done ✓',
    },
    tendon: {
      title: 'Tendon rehab (heavy isometrics)',
      sub: 'Time · tension · frequency: 30 s isometric holds at ~70% of max effort. Switch off the areas you are not training and keep only the target joints. Five lower-body areas list two options each (the original move + a chair-supported / lying isometric version); keep one.',
      exercises: () => V.TENDON, color: '#94a3b8', workClass: 'tendon-work',
      defaults: { work: 30, rest: 60, sets: 3 }, logField: 'tendon', exLabel: 'Move',
      tip: 'Heavy load, build force slowly · every other day · stop at any sharp pain', done: 'Tendon rehab done ✓',
      demo: true,   // every chip has a 3D how-to (TendonDemo below)
    },
    massage: {
      title: 'Guided massage gun',
      sub: 'Timed muscle by muscle, with the technique on screen. Muscle only — avoid the spine, the front / sides of the neck and any pulse point; always keep a neutral spine for the low back and hips. Let the gun float on the surface; don\'t press hard.',
      exercises: () => V.MASSAGE, color: '#22d3ee', workClass: 'massage-work',
      defaults: { work: 60, rest: 5, sets: 1 }, logField: 'massage', exLabel: 'Muscle',
      tip: 'Before training 30 s at low speed to wake up / after training 2 min slow to relax · stop at stinging, numbness or radiating pain', done: 'Massage done ✓',
    },
    neck: {
      title: 'Neck isometrics',
      sub: 'Your hand provides the resistance the whole time while your head stays still (isometric). Push gently, don\'t hold your breath, and stop right away if you feel dizzy or tingling.',
      exercises: () => V.NECK, color: '#a78bfa', workClass: 'neck-work',
      defaults: { work: 30, rest: 5, sets: 5 }, logField: 'neck', exLabel: 'Direction',
      tip: 'Hand provides the resistance · hold still, breathe slowly', done: 'Neck workout done ✓',
    },
  };
  /* ============ TENDON DEMOS (3D how-to, Three.js) ============ */
  // public/js/tendon-demo: one animated demo per Tendon rehab chip, found by its TENDON id (findExerciseByLabel also accepts the chip text).
  // The module and three.js (~670 KB) load on first use. Each mounted demo owns a WebGL
  // context, so at most one is mounted; it is disposed when the sheet closes or the view changes.
  const TendonDemo = {
    lib: null, cur: null, host: null, token: 0,
    load() {
      return this.lib || (this.lib = import('/js/tendon-demo/exercise-demo.js').catch((e) => { this.lib = null; throw e; }));
    },
    // mount (or switch) the demo for `label` (a TENDON id or chip text) inside `host`; `opts` go to mountExerciseDemo
    async show(host, label, opts) {
      const tok = ++this.token;
      let lib;
      try { lib = await this.load(); } catch (e) {
        if (tok === this.token) host.innerHTML = '<p class="tiny muted td-msg">Demo failed to load, try again later</p>';
        return;
      }
      if (tok !== this.token) return;   // hidden or re-targeted while loading
      const ex = lib.findExerciseByLabel(label);
      if (this.cur && this.host === host) {
        if (ex && this.cur.exercise.id !== ex.id) { this.cur.setExercise(ex.id); this.legend(ex); }
        if (ex) return;
      }
      this.hide();
      host.innerHTML = '';
      if (!ex) { host.innerHTML = '<p class="tiny muted td-msg">No demo for this move yet</p>'; return; }
      const theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      this.cur = lib.mountExerciseDemo(host, ex.id, { theme, caption: false, ...opts });
      this.host = host;
      const lg = document.createElement('div'); lg.className = 'td-legend';
      host.appendChild(lg); this.legend(ex);
    },
    legend(ex) {
      const lg = this.host && this.host.querySelector('.td-legend');
      if (lg) lg.innerHTML = `<b></b>highlighted = ${esc(ex.highlight)}`;
    },
    hide() {
      this.token++;
      if (this.cur) { this.cur.dispose(); this.cur = null; }
      if (this.host) { this.host.innerHTML = ''; this.host = null; }
    },
  };

  // a move's secondary name under its display name, skipped when both are the same text
  const enSub = (e) => (e.en && e.en.toLowerCase() !== String(e.zh).toLowerCase() ? ` <span class="kt-en">${e.en}</span>` : '');
  // "3 moves", "1 muscle" — opts.exLabel is the singular noun ('Move', 'Exercise', …)
  const countOf = (n, label) => `${n} ${label.toLowerCase()}${n === 1 ? '' : 's'}`;

  function openLowerBackTrainer() { openCircuitTrainer(CIRCUIT.lowerback); }
  function openLegTrainer() { openCircuitTrainer(CIRCUIT.legs); }
  function openTendonTrainer() { openCircuitTrainer(CIRCUIT.tendon); }
  function openMassageTrainer() { openCircuitTrainer(CIRCUIT.massage); }
  function openNeckTrainer() { openCircuitTrainer(CIRCUIT.neck); }

  function openCircuitTrainer(opts) {
    if (App._sound === undefined) App._sound = true;
    const all = opts.exercises();
    // while the back is flaring, moves tagged with a spine risk (training.js RISK) are switched off and locked
    const flare = TR.flareOn(Store.profile.train, App.viewDate);
    const locked = (e) => flare && TR.flareBlocked(e);
    const nLocked = all.filter(locked).length;
    // `off: true` moves are optional — listed but not selected until tapped
    const cfg = Object.assign({ exercises: all.filter((e) => !locked(e) && !e.off).map((e) => e.id) }, opts.defaults);
    const META = {
      work: { min: 5, max: 120, step: 5, unit: 's' },
      rest: { min: 0, max: 120, step: 5, unit: 's' },
      sets: { min: 1, max: 10, step: 1, unit: ' sets' },
    };
    const cfgRow = (k, label, sub) => `
      <div class="kt-cfg-row">
        <div><div class="lbl">${label}</div><div class="sub">${sub || ''}</div></div>
        <div class="stepper"><button data-cfg="${k}" data-d="-1" type="button">−</button>
          <span class="val" id="ctv-${k}">${cfg[k]}<small>${META[k].unit}</small></span>
          <button data-cfg="${k}" data-d="1" type="button">+</button></div>
      </div>`;

    const html = `
      <h3>${opts.title}</h3>
      <div class="sheet-sub">${opts.sub}</div>
      <div id="ct-config">
        <div class="kt-cfg">
          ${cfgRow('work', 'Time per move', 'Hold / do the move')}
          ${cfgRow('rest', 'Rest between sets', '0 = no rest')}
          ${cfgRow('sets', 'Sets per move', all.filter((e) => e.sets).map((e) => `${e.zh}: always ${e.sets} sets`).join(' · '))}
          <div class="kt-cfg-row"><div><div class="lbl">Sound cues</div><div class="sub">Last-5-seconds countdown + a tone at the start of each set</div></div>
            <div class="switch ${App._sound ? 'on' : ''}" id="ct-sound"></div></div>
        </div>
        <div class="section-label" style="margin:18px 4px 8px">${opts.exLabel}s (tap to turn on / off)</div>
        ${nLocked ? `<p class="tiny" style="margin:-2px 4px 8px;color:var(--warn)">Back flare: ${countOf(nLocked, 'back-loading ' + opts.exLabel)} locked; they come back when you turn flare mode off</p>` : ''}
        <div class="lb-ex">${all.map((e) => locked(e)
          ? `<button class="chip locked" type="button" disabled title="${esc(TR.riskText(e))}">${e.zh}</button>`
          : `<button class="chip ${e.off ? '' : 'on'}" data-ex="${e.id}" type="button">${e.zh}</button>`).join('')}</div>
        ${opts.demo ? `
        <button class="btn btn-block td-toggle" id="td-toggle" type="button" style="margin-top:12px">▶ Watch the 3D demo</button>
        <div class="td-panel" id="td-panel" hidden>
          <select class="td-select" id="td-select" aria-label="Choose a move to watch">${all.map((e) => `<option value="${e.id}">${esc(e.zh)}</option>`).join('')}</select>
          <div class="td-stage" id="td-stage"></div>
        </div>` : ''}
        <button class="btn btn-primary btn-block" id="ct-start" type="button" style="margin-top:14px">Start workout</button>
        <p class="tiny muted" style="text-align:center;margin-top:10px" id="ct-est"></p>
      </div>
      ${circuitStageHTML(opts)}`;

    openSheet(html, (sheet) => {
      const est = $('#ct-est', sheet);
      const updEst = () => {
        // per-exercise `sets` overrides (e.g. donkey kick 10) win over the global stepper
        const enabled = all.filter((e) => cfg.exercises.includes(e.id));
        const totalSets = enabled.reduce((s, e) => s + (e.sets || cfg.sets), 0);
        const sec = totalSets * (cfg.work + cfg.rest);
        est.textContent = `${countOf(enabled.length, opts.exLabel)} · ${totalSets} sets ≈ ${Math.round(sec / 60)} min · counts toward today when done`;
      };
      const syncVals = () => Object.keys(META).forEach((k) => { const el = $('#ctv-' + k, sheet); if (el) el.innerHTML = `${cfg[k]}<small>${META[k].unit}</small>`; });
      updEst();

      $$('[data-cfg]', sheet).forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.cfg, m = META[k];
        cfg[k] = Math.max(m.min, Math.min(m.max, cfg[k] + Number(b.dataset.d) * m.step));
        syncVals(); updEst(); haptic();
      }));
      $$('[data-ex]', sheet).forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.ex; const on = b.classList.toggle('on');
        if (on && !cfg.exercises.includes(id)) cfg.exercises.push(id);
        if (!on) cfg.exercises = cfg.exercises.filter((x) => x !== id);
        updEst(); haptic();
      }));
      const soundSw = $('#ct-sound', sheet);
      soundSw.addEventListener('click', () => { App._sound = !App._sound; if (App._sound) { unlockAudio(); setTimeout(() => ktBeep('ready'), 60); } soundSw.classList.toggle('on', App._sound); haptic(); });
      if (opts.demo) {
        const panel = $('#td-panel', sheet), pick = $('#td-select', sheet), stage = $('#td-stage', sheet), tog = $('#td-toggle', sheet);
        const showPicked = () => TendonDemo.show(stage, (all.find((e) => e.id === pick.value) || all[0]).id);
        tog.addEventListener('click', () => {
          panel.hidden = !panel.hidden;
          tog.textContent = panel.hidden ? '▶ Watch the 3D demo' : 'Hide demo';
          if (panel.hidden) TendonDemo.hide(); else showPicked();
          haptic();
        });
        pick.addEventListener('change', showPicked);
        App._sheetCleanup = () => TendonDemo.hide();
      }
      $('#ct-start', sheet).addEventListener('click', () => { unlockAudio(); TendonDemo.hide(); runCircuit(sheet, cfg, opts); });
    });
  }

  // the running-session half of a circuit sheet (runCircuit swaps it in for #ct-config).
  // opts.early adds "Set done" for rep-counted sets, which rarely take the full window.
  function circuitStageHTML(opts) {
    return `
      <div id="ct-stage" style="display:none">
        <div class="kt-exname">${opts.exLabel}</div>
        <div class="kt-ring"><div class="kt-circle"><div class="kt-circle-in"><div class="kt-count">3</div><div class="kt-phase">Get ready…</div></div></div></div>
        <div class="kt-meta">Get ready</div>
        ${opts.demo ? '<div class="td-stage td-run-stage" id="ct-demo" hidden></div><button class="td-run" id="ct-demo-btn" type="button">Hide demo</button>' : ''}
        <div class="kt-cuewrap" id="ct-cuewrap"><div class="kt-fig" id="ct-fig"></div><div class="kt-cue" id="ct-cue"></div></div>
        <div class="kt-bar"><i id="ct-bar-i"></i></div>
        ${opts.early ? '<button class="btn btn-primary btn-block" id="ct-next" type="button" style="margin-top:18px">Set done ✓</button>' : ''}
        <div class="kt-controls">
          <button class="btn btn-block" id="ct-pause" type="button">Pause</button>
          <button class="btn btn-block" id="ct-skip" type="button">Skip ⏭</button>
          <button class="btn btn-block" id="ct-stop" type="button">Finish</button>
        </div>
        <p class="tiny muted" style="text-align:center;margin-top:12px">${opts.tip}</p>
      </div>`;
  }

  function runCircuit(sheet, cfg, opts) {
    const all = opts.exercises();
    const exList = all.filter((e) => cfg.exercises.includes(e.id));
    if (!exList.length) { toast('Pick at least one move', 'warn'); return; }
    const $s = (sel) => sheet.querySelector(sel);
    $s('#ct-config').style.display = 'none';
    $s('#ct-stage').style.display = 'block';
    const circle = $s('.kt-circle'), countEl = $s('.kt-count'), phaseEl = $s('.kt-phase');
    const exEl = $s('.kt-exname'), metaEl = $s('.kt-meta'), cueEl = $s('#ct-cue'), figEl = $s('#ct-fig'), cueWrap = $s('#ct-cuewrap'), barI = $s('#ct-bar-i'), pauseBtn = $s('#ct-pause'), skipBtn = $s('#ct-skip'), stopBtn = $s('#ct-stop'), nextBtn = $s('#ct-next');
    const demoBtn = $s('#ct-demo-btn'), demoEl = $s('#ct-demo');
    const exSets = (ex) => (ex && ex.sets) || cfg.sets;                 // per-exercise sets override
    const exWork = (ex) => (ex && ex.work) || cfg.work;                 // per-exercise round length override
    const altOf = (ex, setNo) => (ex && ex.alt) ? ' · ' + ex.alt[(setNo - 1) % ex.alt.length] : '';   // side alternation (L/R)
    const total = exList.reduce((s, ex) => s + exSets(ex), 0);
    const st = { ei: 0, set: 1, phase: 'ready', remain: 3000, paused: false, iv: null, adv: null, done: 0, _lastSec: null };
    const dur = (p) => p === 'work' ? exWork(exList[st.ei]) : p === 'rest' ? cfg.rest : p === 'ready' ? 3 : 0;

    function setCircle(p, d) {
      circle.classList.remove('relax', 'rest', 'done', opts.workClass);
      if (p === 'work') { circle.classList.add(opts.workClass); circle.style.transition = 'transform ' + exWork(exList[st.ei]) + 's linear'; circle.style.transform = 'scale(1.12)'; }
      else if (p === 'rest') { circle.classList.add('rest'); circle.style.transition = 'transform ' + Math.max(0.3, d != null ? d : cfg.rest) + 's ease'; circle.style.transform = 'scale(0.55)'; }
      else if (p === 'ready') { circle.style.transition = 'transform 0.4s'; circle.style.transform = 'scale(0.7)'; }
      else if (p === 'done') { circle.classList.add('done'); circle.style.transition = 'transform 0.5s'; circle.style.transform = 'scale(1)'; }
    }
    function updateMeta() {
      const e = exList[st.ei];
      if (st.phase === 'rest') {
        const next = st.adv === 'ex' ? exList[st.ei + 1] : e;
        const nextSet = st.adv === 'ex' ? 1 : st.set + 1;
        exEl.textContent = 'Rest';
        metaEl.textContent = `Next: ${next ? next.zh + altOf(next, nextSet) : ''} · set ${nextSet} / ${exSets(next)}`;
      } else if (st.phase === 'done') {
        exEl.textContent = 'All done 🎉'; metaEl.textContent = `${st.done} set${st.done === 1 ? '' : 's'} done`;
      } else if (st.phase === 'ready') {
        exEl.textContent = exList[0].zh + altOf(exList[0], 1); metaEl.textContent = `Get ready · ${countOf(exList.length, opts.exLabel)} · ${total} sets`;
      } else {
        exEl.innerHTML = `${e.zh}${altOf(e, st.set)}${enSub(e)}`;
        metaEl.textContent = `${opts.exLabel} ${st.ei + 1}/${exList.length} · set ${st.set} / ${exSets(e)}`;
      }
      // per-exercise key cue + muscle-target figure (current move during work/ready, upcoming move during rest)
      if (cueEl) {
        const cueEx = st.phase === 'work' ? e : st.phase === 'ready' ? exList[0] : st.phase === 'rest' ? (st.adv === 'ex' ? exList[st.ei + 1] : e) : null;
        const c = (cueEx && cueEx.cue) || '';
        cueEl.textContent = c ? '💡 ' + c : '';
        cueEl.style.display = c ? 'block' : 'none';
        const f = cueEx && V.muscleFig ? V.muscleFig(cueEx.id) : null;
        if (figEl) {
          figEl.innerHTML = f ? f.svg + `<div class="vlabel">${f.view === 'back' ? 'Back' : 'Front'}</div><div class="vkey"><span><i class="t"></i>Target</span><span><i class="a"></i>Avoid</span></div>` : '';
          figEl.style.display = f ? 'block' : 'none';
        }
        if (cueWrap) cueWrap.style.display = (c || f) ? 'flex' : 'none';
        // the 3D demo, when on, follows the same move as the cue. Wide and short so the timer
        // and the controls still fit on a phone; no corner text, because the demo's own loop
        // countdown is not the session's timer
        if (demoEl && App._ctDemo && cueEx) TendonDemo.show(demoEl, cueEx.id, { aspect: '16/10', chrome: false });
      }
      if (demoBtn && st.phase === 'done') { demoBtn.style.display = 'none'; demoEl.hidden = true; $s('#ct-stage').classList.remove('ct-demo-on'); TendonDemo.hide(); }
      barI.style.width = (total ? Math.min(100, (st.done / total) * 100) : 0) + '%';
    }
    function enter(p) {
      st.phase = p; st.remain = dur(p) * 1000; st._lastSec = null;
      phaseEl.textContent = p === 'work' ? 'Hold / do the move' : p === 'rest' ? 'Rest' : p === 'ready' ? 'Get ready…' : 'Done';
      countEl.textContent = Math.ceil(st.remain / 1000);
      setCircle(p); updateMeta();
      if (nextBtn) nextBtn.textContent = p === 'rest' ? 'Skip rest ⏭' : 'Set done ✓';
      ktVibrate(p === 'work' ? 'contract' : p === 'rest' ? 'rest' : p);
      if (p === 'work') ktStart(); else ktBeep(p === 'rest' ? 'rest' : p);
    }
    function commitWork() {
      st.done++;
      const log = Store.getLog(App.viewDate);
      // opts.logRound(log, exerciseId) → the whole log section, for circuits that count rounds per move
      if (opts.logRound) { Store.setLog(App.viewDate, { [opts.logField]: opts.logRound(log, exList[st.ei].id) }); return; }
      const cur = (log[opts.logField] || {}).sets || 0;
      Store.setLog(App.viewDate, { [opts.logField]: { sets: Math.min(999, cur + 1) } });
    }
    function advance() { if (st.adv === 'ex') { st.ei++; st.set = 1; } else { st.set++; } enter('work'); }
    // skip the whole current exercise (all remaining sets) → jump straight to the next exercise's first set.
    // skipped sets aren't committed to the log; already-finished sets stay counted.
    function skip() {
      if (st.phase === 'done') return;
      if (st.ei >= exList.length - 1) { finishAll(); return; }
      st.paused = false; pauseBtn.textContent = 'Pause';
      st.ei++; st.set = 1; st.adv = null;
      enter('work');
    }
    function finishAll() {
      st.phase = 'done'; clearInterval(st.iv);
      phaseEl.textContent = 'Done 🎉'; countEl.textContent = '✓';
      setCircle('done'); updateMeta(); barI.style.width = '100%';
      ktVibrate('done'); ktBeep('done');
      pauseBtn.style.display = 'none'; skipBtn.style.display = 'none';
      if (nextBtn) nextBtn.style.display = 'none';
      stopBtn.textContent = 'Done ✓'; stopBtn.classList.add('btn-primary');
      toast(opts.done);
    }
    function onEnd() {
      if (st.phase === 'ready') { st.ei = 0; st.set = 1; enter('work'); return; }
      if (st.phase === 'work') {
        commitWork();
        const lastEx = st.ei >= exList.length - 1, lastSet = st.set >= exSets(exList[st.ei]);
        if (lastEx && lastSet) { finishAll(); return; }
        st.adv = lastSet ? 'ex' : 'set';
        cfg.rest > 0 ? enter('rest') : advance();
        return;
      }
      if (st.phase === 'rest') { advance(); }
    }
    function tick() {
      // wall-clock based: browsers throttle setInterval in the background, so a
      // fixed -50ms per tick would make the workout timer run slow on phones
      const now = performance.now();
      const dt = now - (st._last == null ? now : st._last);
      st._last = now;
      if (st.paused || st.phase === 'done') return;
      st.remain -= dt;
      const sec = Math.max(0, Math.ceil(st.remain / 1000));
      if (sec !== st._lastSec) { st._lastSec = sec; if (st.phase === 'work' && sec >= 1 && sec <= 5) ktTick(); }
      countEl.textContent = sec;
      if (st.remain <= 0) onEnd();
    }

    pauseBtn.addEventListener('click', () => {
      if (st.phase === 'done') return;
      st.paused = !st.paused;
      pauseBtn.textContent = st.paused ? 'Resume' : 'Pause';
      if (st.paused) { const m = getComputedStyle(circle).transform; circle.style.transition = 'none'; circle.style.transform = m; }
      else { const tgt = st.phase === 'work' ? 1.12 : st.phase === 'rest' ? 0.55 : 0.7; circle.style.transition = 'transform ' + Math.max(0.2, st.remain / 1000) + 's linear'; circle.style.transform = 'scale(' + tgt + ')'; }
    });
    skipBtn.addEventListener('click', skip);
    stopBtn.addEventListener('click', () => closeSheet());
    // end this round now (it still counts) / cut the rest short — the next tick moves on
    if (nextBtn) nextBtn.addEventListener('click', () => {
      if (st.phase !== 'work' && st.phase !== 'rest') return;
      if (st.paused) { st.paused = false; pauseBtn.textContent = 'Pause'; }
      st.remain = 0; haptic();
    });
    // 3D demo, shown by default under the move's name; hiding it holds for the rest of the
    // app session (App._ctDemo). While it shows, the ring shrinks (.ct-demo-on) to make room.
    if (demoBtn) {
      if (App._ctDemo === undefined) App._ctDemo = true;
      const syncDemo = () => {
        demoEl.hidden = !App._ctDemo;
        $s('#ct-stage').classList.toggle('ct-demo-on', App._ctDemo);
        demoBtn.textContent = App._ctDemo ? 'Hide demo' : '▶ Show demo';
        if (!App._ctDemo) TendonDemo.hide();
      };
      demoBtn.addEventListener('click', () => { App._ctDemo = !App._ctDemo; syncDemo(); updateMeta(); haptic(); });
      syncDemo();
    }

    enter('ready');
    st.iv = setInterval(tick, 50);
    App._sheetCleanup = () => { clearInterval(st.iv); TendonDemo.hide(); };
  }

  /* ============ SPINE DECOMPRESSION (dead hang → inversion table → decompression table) ============ */
  // Not a CIRCUIT entry: every station has its own duration, and getting onto a piece of
  // equipment takes an open-ended amount of time — so each station opens with a "gate"
  // that waits for Start while its setup cue is on screen. Durations are the user's plan
  // in profile.decomp; the ranges below are also what a stored plan gets clamped to.
  const DECOMP_DEFAULTS = { hangSec: 60, hangReps: 3, hangRest: 60, invSec: 120, tableSec: 300 };
  const DECOMP_META = {
    hangSec: { min: 10, max: 120, step: 5, unit: 's' },
    hangReps: { min: 1, max: 6, step: 1, unit: '×' },
    hangRest: { min: 0, max: 120, step: 10, unit: 's' },
    invSec: { min: 30, max: 600, step: 30, unit: ' min', asMin: true },
    tableSec: { min: 60, max: 1200, step: 30, unit: ' min', asMin: true },
  };
  // a hang rep counts once 75% of it is held — the cues say to come off with grip to spare
  const HANG_CREDIT = 0.75;
  function decompPlan() {
    const raw = Store.profile.decomp || {}, p = {};
    Object.keys(DECOMP_DEFAULTS).forEach((k) => {
      const v = Number(raw[k]), m = DECOMP_META[k];
      p[k] = raw[k] == null || raw[k] === '' || !Number.isFinite(v) ? DECOMP_DEFAULTS[k] : Math.max(m.min, Math.min(m.max, Math.round(v)));
    });
    return p;
  }
  // seconds of timed work + rest for the enabled stations (equipment changes not included)
  function decompTotalSec(p, on) {
    on = on || { hang: true, inv: true, table: true };
    return (on.hang ? p.hangReps * p.hangSec + Math.max(0, p.hangReps - 1) * p.hangRest : 0)
      + (on.inv ? p.invSec : 0) + (on.table ? p.tableSec : 0);
  }
  // per-station progress for one day. The legacy inversion.done check only stands in for
  // the inversion station on days that have no timed inversion.
  function decompStatus(l, p) {
    const d = l.decomp || {};
    const num = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };
    const hang = num(d.hang), inv = num(d.inv), table = num(d.table);
    const met = { hang: hang >= p.hangReps, inv: inv ? inv >= p.invSec : !!(l.inversion && l.inversion.done), table: table >= p.tableSec };
    return { hang, inv, table, met, n: (met.hang ? 1 : 0) + (met.inv ? 1 : 0) + (met.table ? 1 : 0), any: hang > 0 || inv > 0 || table > 0 || met.inv };
  }
  function fmtClock(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

  function openDecompTrainer() {
    if (App._sound === undefined) App._sound = true;
    const iso = App.viewDate;
    const cfg = decompPlan();
    // coming back to finish a partial day: leave the stations already met switched off
    const s0 = decompStatus(Store.getLog(iso), cfg);
    const partial = s0.n > 0 && s0.n < 3;
    const on = { hang: !(partial && s0.met.hang), inv: !(partial && s0.met.inv), table: !(partial && s0.met.table) };
    const ST = {};
    V.DECOMP.forEach((s) => { ST[s.id] = s; });
    const META = DECOMP_META;
    const valHtml = (k) => `${META[k].asMin ? Math.round(cfg[k] / 6) / 10 : cfg[k]}<small>${META[k].unit}</small>`;
    const cfgRow = (k, label, sub) => `
      <div class="kt-cfg-row">
        <div><div class="lbl">${label}</div><div class="sub">${sub || ''}</div></div>
        <div class="stepper"><button data-cfg="${k}" data-d="-1" type="button">−</button>
          <span class="val" id="dcv-${k}">${valHtml(k)}</span>
          <button data-cfg="${k}" data-d="1" type="button">+</button></div>
      </div>`;
    const manRow = (k) => `
      <div class="kt-cfg-row">
        <div><div class="lbl">${ST[k].zh}</div><div class="sub" id="dcm-${k}"></div></div>
        <button class="dc-man" data-dcman="${k}" type="button" aria-label="Check off ${ST[k].zh}"><span class="check">${Icons.check}</span></button>
      </div>`;
    const awakeNote = V.Native.canKeepAwake() ? 'Screen stays on while timing' : 'This browser can\'t keep the screen on · lengthen auto-lock for now';

    const html = `
      <h3>Guided spine decompression</h3>
      <div class="sheet-sub" id="dc-sub">Dead hang → inversion table → decompression table, each one timed. Before each station the timer waits for you; tap "Start" once you're set up. Breathe easy throughout and don't arch your back.${iso !== todayISO() ? `<br>Logging to: <b>${humanDate(iso)}</b>` : ''}</div>
      <div id="dc-config">
        <div class="kt-cfg">
          ${cfgRow('hangSec', 'Hang · time per rep', ST.hang.hint)}
          ${cfgRow('hangReps', 'Hang · reps', '')}
          ${cfgRow('hangRest', 'Hang · rest', 'Let go, shake out your forearms')}
          ${cfgRow('invSec', 'Inversion table · time', ST.inv.hint)}
          ${cfgRow('tableSec', 'Decompression table · time', ST.table.hint)}
          <div class="kt-cfg-row"><div><div class="lbl">Sound cues</div><div class="sub">Tones at the start / end of each station + a countdown in the last seconds</div></div>
            <div class="switch ${App._sound ? 'on' : ''}" id="dc-sound"></div></div>
        </div>
        <div class="section-label" style="margin:18px 4px 8px">Stations (tap to turn on / off)</div>
        <div class="lb-ex">${V.DECOMP.map((s) => `<button class="chip ${on[s.id] ? 'on' : ''}" data-st="${s.id}" type="button">${s.zh}</button>`).join('')}</div>
        <button class="btn btn-primary btn-block" id="dc-start" type="button" style="margin-top:14px">Start workout</button>
        <p class="tiny muted" style="text-align:center;margin-top:10px" id="dc-est"></p>
        <div class="section-label" style="margin:18px 4px 8px">Log for ${humanDate(iso)} · check off by hand if you didn't use the timer</div>
        <div class="kt-cfg">${['hang', 'inv', 'table'].map(manRow).join('')}</div>
        <div class="callout warn" style="margin-top:14px"><span>${Icons.alert}</span><div>${V.DECOMP_WARN}</div></div>
      </div>
      <div id="dc-stage" style="display:none">
        <div class="kt-exname"></div>
        <div class="kt-ring"><div class="kt-circle"><div class="kt-circle-in"><div class="kt-count"></div><div class="kt-phase"></div></div></div></div>
        <div class="kt-meta"></div>
        <div class="kt-cuewrap" id="dc-cuewrap"><div class="kt-cue" id="dc-cue"></div></div>
        <div class="kt-bar"><i id="dc-bar-i"></i></div>
        <button class="btn btn-primary btn-block" id="dc-go" type="button" style="margin-top:18px;display:none">Ready · Start ▶</button>
        <div class="kt-controls">
          <button class="btn btn-block" id="dc-pause" type="button">Pause</button>
          <button class="btn btn-block" id="dc-skip" type="button">Skip ⏭</button>
          <button class="btn btn-block" id="dc-stop" type="button">Finish</button>
        </div>
        <p class="tiny muted" style="text-align:center;margin-top:12px">${awakeNote} · stop right away if you get dizzy, numb legs or radiating pain</p>
      </div>`;

    openSheet(html, (sheet) => {
      // the plan is saved once — on Start workout or when the sheet closes — not on every stepper tap
      const savePlan = () => {
        const cur = decompPlan();
        if (Object.keys(DECOMP_DEFAULTS).some((k) => cur[k] !== cfg[k])) Store.setProfile({ decomp: Object.assign({}, cfg) });
      };
      App._sheetCleanup = savePlan;
      const est = $('#dc-est', sheet);
      const updEst = () => {
        const n = Object.keys(on).filter((k) => on[k]).length;
        est.textContent = n ? `${n} station${n === 1 ? '' : 's'} · ~${Math.round(decompTotalSec(cfg, on) / 60)} min timed (equipment changes not included) · counts automatically when done` : 'Pick at least one station';
      };
      const updMan = () => {
        const s = decompStatus(Store.getLog(iso), cfg);
        const txt = {
          hang: `${s.hang} / ${cfg.hangReps} reps`,
          inv: s.inv || !s.met.inv ? `${fmtClock(s.inv)} / ${fmtClock(cfg.invSec)}` : 'Checked off',
          table: `${fmtClock(s.table)} / ${fmtClock(cfg.tableSec)}`,
        };
        ['hang', 'inv', 'table'].forEach((k) => {
          $('#dcm-' + k, sheet).textContent = txt[k];
          $(`[data-dcman="${k}"] .check`, sheet).classList.toggle('on', s.met[k]);
        });
      };
      updEst(); updMan();

      $$('[data-cfg]', sheet).forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.cfg, m = META[k];
        cfg[k] = Math.max(m.min, Math.min(m.max, cfg[k] + Number(b.dataset.d) * m.step));
        $('#dcv-' + k, sheet).innerHTML = valHtml(k);
        updEst(); updMan(); haptic();
      }));
      $$('[data-st]', sheet).forEach((b) => b.addEventListener('click', () => {
        on[b.dataset.st] = b.classList.toggle('on');
        updEst(); haptic();
      }));
      // manual check-off: tap = mark the station met (its planned amount) · tap again = clear it
      $$('[data-dcman]', sheet).forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.dcman;
        const s = decompStatus(Store.getLog(iso), cfg);
        const patch = { decomp: {} };
        if (k === 'hang') patch.decomp.hang = s.met.hang ? 0 : cfg.hangReps;
        else if (k === 'inv') { patch.decomp.inv = s.met.inv ? 0 : cfg.invSec; patch.inversion = { done: !s.met.inv }; }
        else patch.decomp.table = s.met.table ? 0 : cfg.tableSec;
        haptic(); Store.setLog(iso, patch); updMan();
      }));
      const soundSw = $('#dc-sound', sheet);
      soundSw.addEventListener('click', () => { App._sound = !App._sound; if (App._sound) { unlockAudio(); setTimeout(() => ktBeep('ready'), 60); } soundSw.classList.toggle('on', App._sound); haptic(); });
      $('#dc-start', sheet).addEventListener('click', () => {
        if (!Object.keys(on).some((k) => on[k])) { toast('Pick at least one station', 'warn'); return; }
        savePlan(); unlockAudio(); runDecomp(sheet, cfg, on, iso, ST);
      });
    });
  }

  function runDecomp(sheet, cfg, on, iso, ST) {
    const order = V.DECOMP.map((s) => s.id).filter((id) => on[id]);
    // flat step list: every station opens with a 'gate' (wait for Start with the setup cue
    // on screen), then a 5 s ready countdown, then its holds. si = station index in `order`.
    const steps = [];
    order.forEach((id, si) => {
      steps.push({ id, si, kind: 'gate' });
      steps.push({ id, si, kind: 'ready', dur: 5 });
      if (id === 'hang') {
        for (let r = 1; r <= cfg.hangReps; r++) {
          steps.push({ id, si, kind: 'work', dur: cfg.hangSec, rep: r });
          if (r < cfg.hangReps && cfg.hangRest > 0) steps.push({ id, si, kind: 'rest', dur: cfg.hangRest, rep: r });
        }
      } else {
        steps.push({ id, si, kind: 'work', dur: id === 'inv' ? cfg.invSec : cfg.tableSec });
      }
    });
    const timed = (s) => s.kind === 'work' || s.kind === 'rest';
    const totalSec = steps.reduce((a, s) => a + (timed(s) ? s.dur : 0), 0);

    const $s = (sel) => sheet.querySelector(sel);
    $s('#dc-config').style.display = 'none';
    $s('#dc-sub').style.display = 'none';   // room for the gate controls on small phones
    $s('#dc-stage').style.display = 'block';
    const circle = $s('.kt-circle'), countEl = $s('.kt-count'), phaseEl = $s('.kt-phase');
    const exEl = $s('.kt-exname'), metaEl = $s('.kt-meta'), cueEl = $s('#dc-cue'), barI = $s('#dc-bar-i');
    const goBtn = $s('#dc-go'), pauseBtn = $s('#dc-pause'), skipBtn = $s('#dc-skip'), stopBtn = $s('#dc-stop');
    const st = { i: -1, step: null, remain: 0, elapsed: 0, doneSec: 0, paused: false, finished: false, enteredAt: 0, iv: null, idleT: null, _last: null, _lastSec: null };
    const ran = {};   // stations whose hold actually started (drives the ✅ exit cue + the ending)
    const SCALE = { work: 1.12, rest: 0.55, ready: 0.7, gate: 0.7 };

    // Screen stays on while something is timed; at a gate or while paused it's released
    // after 10 idle minutes, so an abandoned session doesn't pin the screen on forever.
    function holdAwake(timing) {
      clearTimeout(st.idleT);
      if (timing) V.Native.keepAwake(true);
      else st.idleT = setTimeout(() => V.Native.keepAwake(false), 10 * 60 * 1000);
    }
    // holds of a minute or more read as m:ss, shorter ones as plain seconds
    const fmtCount = (s, sec) => (s.dur >= 60 ? fmtClock(sec) : String(sec));
    const nameHtml = (stn) => `${stn.zh}${enSub(stn)}`;
    function setCircle(kind, d) {
      circle.classList.remove('rest', 'done', 'decomp-work');
      circle.style.cursor = kind === 'gate' ? 'pointer' : '';
      if (kind === 'work') {
        // restart from small so back-to-back holds (0 s rest) still visibly grow
        circle.style.transition = 'none'; circle.style.transform = 'scale(0.7)'; circle.getBoundingClientRect();
        circle.classList.add('decomp-work');
        circle.style.transition = 'transform ' + d + 's linear';
      } else if (kind === 'rest' || kind === 'stopped') {
        circle.classList.add('rest');
        circle.style.transition = 'transform ' + Math.max(0.3, d || 0) + 's ease';
        if (kind === 'stopped') { circle.style.transform = 'scale(1)'; return; }
      } else if (kind === 'done') {
        circle.classList.add('done');
        circle.style.transition = 'transform 0.5s'; circle.style.transform = 'scale(1)';
        return;
      } else {
        circle.classList.add('decomp-work');   // gate / ready: same teal, resting size
        circle.style.transition = 'transform 0.4s';
      }
      circle.style.transform = 'scale(' + SCALE[kind] + ')';
    }
    function setCue(text) { cueEl.textContent = text || ''; $s('#dc-cuewrap').style.display = text ? 'flex' : 'none'; }
    // the bar tracks time actually done, so skipped stations don't fill it
    function updBar() {
      const cur = st.step && timed(st.step) ? Math.min(st.step.dur, st.elapsed / 1000) : 0;
      barI.style.width = (totalSec ? Math.min(100, ((st.doneSec + cur) / totalSec) * 100) : 0) + '%';
    }
    // A hang rep is logged once, when it ends, if ≥ 75% of it was held.
    function commitHang(s, sec) {
      if (s.committed) return false;
      s.committed = true;
      if (sec < s.dur * HANG_CREDIT) return false;
      const d = Store.getLog(iso).decomp || {};
      Store.setLog(iso, { decomp: { hang: Math.min(99, (Number(d.hang) || 0) + 1) } });
      return true;
    }
    // Inversion / table time is logged as done — including a hold stopped early (dizziness)
    // and a checkpoint when the app is backgrounded. s.saved = seconds already written.
    function commitTime(s, sec) {
      const whole = Math.min(s.dur, Math.round(sec));
      const add = whole - (s.saved || 0);
      if (add < 1) return;
      s.saved = whole;
      const d = Store.getLog(iso).decomp || {};
      const nv = Math.min(5999, (Number(d[s.id]) || 0) + add);
      const patch = { decomp: { [s.id]: nv } };
      if (s.id === 'inv' && nv >= cfg.invSec) patch.inversion = { done: true };
      Store.setLog(iso, patch);
    }
    function endWork(s, sec) { return s.id === 'hang' ? commitHang(s, sec) : (commitTime(s, sec), true); }

    function enter(i, quiet) {
      if (i >= steps.length) { finishAll(); return; }
      const prevStep = st.step;
      if (prevStep && timed(prevStep)) st.doneSec += Math.min(prevStep.dur, st.elapsed / 1000);
      const s = steps[i], stn = ST[s.id];
      st.i = i; st.step = s; st.elapsed = 0; st._lastSec = null; st.enteredAt = Date.now();
      st.remain = (s.dur || 0) * 1000;
      st.paused = false; pauseBtn.textContent = 'Pause';
      goBtn.style.display = s.kind === 'gate' ? 'block' : 'none';
      pauseBtn.style.display = s.kind === 'gate' ? 'none' : '';
      skipBtn.textContent = s.kind === 'gate' ? 'Skip station' : 'Skip ⏭';
      setCircle(s.kind, s.dur);
      const pos = `Station ${s.si + 1} / ${order.length}`;
      if (s.kind === 'gate') {
        holdAwake(false);
        const prev = ST[order[s.si - 1]];
        exEl.innerHTML = nameHtml(stn);
        countEl.textContent = '▶';
        phaseEl.textContent = 'Tap Start when ready';
        metaEl.textContent = s.si ? `Next · ${pos}` : pos;
        setCue(`${prev && ran[prev.id] ? '✅ ' + prev.after + '\n' : ''}👉 ${stn.setup}`);
        if (!quiet) { ktVibrate('done'); ktBeep('done'); }   // the previous station just ended — call the user back
        updBar();
        return;
      }
      holdAwake(true);
      countEl.textContent = fmtCount(s, Math.ceil(st.remain / 1000));
      if (s.kind === 'ready') {
        exEl.innerHTML = nameHtml(stn);
        phaseEl.textContent = 'Get ready…';
        metaEl.textContent = `${pos} · starting soon`;
        setCue('👉 ' + stn.setup);
        ktVibrate('ready'); ktBeep('ready');
      } else if (s.kind === 'work') {
        ran[s.id] = true;
        exEl.innerHTML = nameHtml(stn);
        phaseEl.textContent = s.id === 'hang' ? 'Hang' : 'Relax and hold';
        metaEl.textContent = s.id === 'hang' ? `Rep ${s.rep} / ${cfg.hangReps} · ${pos}` : `${fmtClock(s.dur)} · ${pos}`;
        setCue('💡 ' + stn.cue);
        ktVibrate('contract'); ktStart();
      } else {
        exEl.textContent = 'Rest';
        phaseEl.textContent = 'Rest';
        metaEl.textContent = `Next: rep ${s.rep + 1} / ${cfg.hangReps}`;
        setCue('💡 ' + stn.rest);
        ktVibrate('rest'); ktBeep('rest');
      }
      updBar();
    }
    function next(quiet) { enter(st.i + 1, quiet); }
    function stopTimers() {
      clearInterval(st.iv); clearTimeout(st.idleT);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', checkpoint);
      V.Native.keepAwake(false);
    }
    function finishAll() {
      if (st.step && timed(st.step)) st.doneSec += Math.min(st.step.dur, st.elapsed / 1000);
      st.finished = true; st.step = null;
      stopTimers();
      const s = decompStatus(Store.getLog(iso), cfg);
      const allMet = order.every((id) => s.met[id]);
      const lastRan = order.filter((id) => ran[id]).pop();
      exEl.textContent = allMet ? 'All done 🎉' : 'Finished';
      phaseEl.textContent = allMet ? 'Done 🎉' : 'Finished'; countEl.textContent = allMet ? '✓' : '—';
      metaEl.textContent = `Hang ${s.hang}× · inversion ${fmtClock(s.inv)} · table ${fmtClock(s.table)}`;
      setCircle(allMet ? 'done' : 'stopped');
      setCue(lastRan ? '✅ ' + ST[lastRan].after : '');
      if (allMet) barI.style.width = '100%'; else updBar();
      ktVibrate('done'); ktBeep('done');
      goBtn.style.display = 'none'; pauseBtn.style.display = 'none'; skipBtn.style.display = 'none';
      stopBtn.textContent = 'Done ✓'; stopBtn.classList.add('btn-primary');
      toast(allMet ? 'Spine decompression done ✓' : 'Finished · progress saved');
    }
    // gate → skip the whole station · ready / rest → start the next step now ·
    // work → end this hold now (inversion / table keep the time already done)
    function skip() {
      const s = st.step;
      if (!s || st.finished) return;
      if (Date.now() - st.enteredAt < 500) return;   // a double tap must not skip two steps
      if (s.kind === 'gate') {
        let n = st.i + 1;
        while (n < steps.length && steps[n].si === s.si) n++;
        enter(n, true);
        return;
      }
      if (s.kind === 'work') {
        const counted = endWork(s, st.elapsed / 1000);
        if (s.id === 'hang') toast(counted ? `Counted · rep ${s.rep}` : `Under ${Math.ceil(s.dur * HANG_CREDIT)} s · this rep doesn't count`, counted ? 'ok' : 'warn');
      }
      next(true);
    }
    function go() { if (st.step && st.step.kind === 'gate') { unlockAudio(); haptic(); next(); } }
    // app backgrounded / page torn down mid-hold: write the inversion / table time so far
    function checkpoint() {
      const s = st.step;
      if (!st.finished && s && s.kind === 'work' && s.id !== 'hang') { commitTime(s, st.elapsed / 1000); Store.flushNow(); }
    }
    function onVis() { if (document.hidden) checkpoint(); }
    function tick() {
      // wall-clock based, same reasoning as runCircuit's tick()
      const now = performance.now();
      const dt = now - (st._last == null ? now : st._last);
      st._last = now;
      const s = st.step;
      if (!s || st.paused || st.finished || s.kind === 'gate') return;
      st.remain -= dt; st.elapsed += dt;
      const sec = Math.max(0, Math.ceil(st.remain / 1000));
      if (sec !== st._lastSec) {
        st._lastSec = sec;
        // last 5 s of a hold, last 3 s before one starts
        if (sec >= 1 && (s.kind === 'work' ? sec <= 5 : sec <= 3)) ktTick();
        countEl.textContent = fmtCount(s, sec);
      }
      updBar();
      if (st.remain <= 0) {
        if (s.kind === 'work') endWork(s, s.dur);
        next();
      }
    }

    goBtn.addEventListener('click', go);
    circle.addEventListener('click', go);   // the big ▶ at a gate starts too
    pauseBtn.addEventListener('click', () => {
      if (!st.step || st.finished || st.step.kind === 'gate') return;
      st.paused = !st.paused;
      pauseBtn.textContent = st.paused ? 'Resume' : 'Pause';
      holdAwake(!st.paused);
      if (st.paused) { const m = getComputedStyle(circle).transform; circle.style.transition = 'none'; circle.style.transform = m; }
      else { circle.style.transition = 'transform ' + Math.max(0.2, st.remain / 1000) + 's linear'; circle.style.transform = 'scale(' + SCALE[st.step.kind] + ')'; }
    });
    skipBtn.addEventListener('click', skip);
    stopBtn.addEventListener('click', () => closeSheet());
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', checkpoint);

    V.Native.keepAwake(true);
    enter(0, true);   // the Start workout tap already made its sound
    st.iv = setInterval(tick, 50);
    App._sheetCleanup = () => {
      const s = st.step, elapsed = st.elapsed / 1000, midHold = !st.finished && s && s.kind === 'work';
      stopTimers();   // release the screen first, whatever the commit below does
      // closed mid-hold (Finish / back / backdrop): keep the time already done
      if (midHold) endWork(s, elapsed);
    };
  }

  /* ====================== CALISTHENICS REP SHEET ====================== */
  function openRepSheet(k) {
    const names = { pushup: 'Push-ups', squat: 'Squats', pullup: 'Pull-ups', nordic: 'Nordic curls' };
    const iso = App.viewDate;
    const cur = (Store.getLog(iso).reps || {})[k] || 0;
    openSheet(`
      <h3>${names[k]} · add</h3>
      <div class="sheet-sub">${humanDate(iso)} · <b>${cur}</b> so far today</div>
      <div class="field"><label>Reps this time</label><input type="number" inputmode="numeric" id="f-rep" placeholder="e.g. 20"></div>
      <div class="btn-row"><button class="btn btn-block" data-action="close">Cancel</button><button class="btn btn-primary btn-block" id="f-save">Add ✓</button></div>`, (sheet) => {
      const inp = $('#f-rep', sheet); inp.focus();
      $('#f-save', sheet).addEventListener('click', () => {
        const n = Number(inp.value);
        if (!n) { closeSheet(); return; }
        const goal = (Store.profile.repGoals || {})[k] || 0;
        const nv = Math.max(0, cur + n);
        Store.setLog(iso, { reps: { [k]: nv } });
        closeSheet(); toast(names[k] + ' +' + n);
        if (goal && cur < goal && nv >= goal) toast(names[k] + ' goal met ✓');
      });
    });
  }

  /* ============================ PLAN ============================ */
  function viewPlan() { $('#view').innerHTML = V.TrainUI.planView(); }

  /* ============================ STATS ============================ */
  function viewStats() {
    const n = App.statRange;
    const cardioGoal = Number((Store.profile.train || {}).cardioGoal) || 150;

    // streaks
    const mindStreak = Store.streak((l) => l.mindfulness.done);
    const sleepStreak = Store.streak((l) => l.sleep.hours != null && l.sleep.hours >= 7);

    // weekly aerobic bars (last 6 weeks)
    const weekBars = [];
    for (let w = 5; w >= 0; w--) {
      const ref = addDays(todayISO(), -w * 7);
      const min = Store.weekAerobicMinutes(ref);
      const ws = weekDates(ref)[0];
      weekBars.push({ label: (V.dateFromISO(ws).getMonth() + 1) + '/' + V.dateFromISO(ws).getDate(), value: min, color: min >= cardioGoal ? 'url(#grad-move)' : 'var(--surface-2)' });
    }

    // series
    const sleepSeries = Store.series((l) => l.sleep.hours, n);

    // adherence
    const aerobAdh = Math.round(Store.adherence((l) => l.aerobic.done, n) * 100);
    const dietAdh = Math.round(Store.adherence((l) => l.diet.greens || l.diet.fish || l.diet.fruit, n) * 100);

    // contribution graphs
    const dietGraph2 = Charts.contribGraph(contribDays(13, (l) => { const c = countDiet(l.diet); return { level: c === 0 ? 0 : c <= 2 ? 1 : c <= 4 ? 2 : c <= 6 ? 3 : 4, label: c + '/8' }; }), 'var(--diet)');
    const lbGraph = Charts.contribGraph(contribDays(13, (l) => { const s = (l.lowerback && l.lowerback.sets) || 0; return { level: s === 0 ? 0 : Math.min(4, Math.ceil(s / 10)), label: s + (s === 1 ? ' set' : ' sets') }; }), '#fb923c');
    const legsGraph = Charts.contribGraph(contribDays(13, (l) => { const s = (l.legs && l.legs.sets) || 0; return { level: s === 0 ? 0 : Math.min(4, Math.ceil(s / 8)), label: s + (s === 1 ? ' set' : ' sets') }; }), '#34d399');
    const tendonGraph = Charts.contribGraph(contribDays(13, (l) => { const s = (l.tendon && l.tendon.sets) || 0; return { level: s === 0 ? 0 : Math.min(4, Math.ceil(s / 6)), label: s + (s === 1 ? ' set' : ' sets') }; }), '#94a3b8');
    const massageGraph = Charts.contribGraph(contribDays(13, (l) => { const s = (l.massage && l.massage.sets) || 0; return { level: s === 0 ? 0 : Math.min(4, Math.ceil(s / 4)), label: s + (s === 1 ? ' muscle' : ' muscles') }; }), '#22d3ee');
    const calGraph = Charts.contribGraph(contribDays(13, (l) => { const m = goalsMet(l); return { level: m === 0 ? 0 : m === 1 ? 2 : 4, label: m + '/2 met' }; }), '#34d399');
    const neckGraph = Charts.contribGraph(contribDays(13, (l) => { const s = (l.neck && l.neck.sets) || 0; return { level: s === 0 ? 0 : Math.min(4, Math.ceil(s / 8)), label: s + (s === 1 ? ' set' : ' sets') }; }), '#a78bfa');
    const lbStreak = Store.streak((l) => ((l.lowerback && l.lowerback.sets) || 0) > 0);
    const legsStreak = Store.streak((l) => ((l.legs && l.legs.sets) || 0) > 0);
    const tendonStreak = Store.streak((l) => ((l.tendon && l.tendon.sets) || 0) > 0);
    const massageStreak = Store.streak((l) => ((l.massage && l.massage.sets) || 0) > 0);
    const neckStreak = Store.streak((l) => ((l.neck && l.neck.sets) || 0) > 0);
    const rxGraph = Charts.contribGraph(contribDays(13, (l) => V.RxCore.level(l)), '#f87171');
    const rxStreak = Store.streak((l) => ((l.rx && l.rx.sets) || 0) > 0);
    const dcPlan = decompPlan();
    const decompGraph = Charts.contribGraph(contribDays(13, (l) => { const s = decompStatus(l, dcPlan); return { level: s.n ? [0, 1, 2, 4][s.n] : (s.any ? 1 : 0), label: s.n + '/3 stations' }; }), '#2dd4bf');
    const decompStreak = Store.streak((l) => decompStatus(l, dcPlan).any);
    const MC = V.MindCore, mindGoal = V.MindUI.prefs().goalMin;
    const mindGraph = Charts.contribGraph(contribDays(13, (l) => { const s = MC.daySec(l); return { level: MC.level(s, mindGoal), label: Math.floor(s / 60) + ' min' }; }), 'var(--mind)');
    const mindWeekMin = Math.floor(weekDates(todayISO()).reduce((s, d) => s + MC.daySec(Store.getLog(d)), 0) / 60);
    const calStreak = Store.streak((l) => goalsMet(l) >= 2);
    const nordicGoal = (Store.profile.repGoals || {}).nordic || 10;
    const nordicGraph = Charts.contribGraph(contribDays(13, (l) => { const v = (l.reps && l.reps.nordic) || 0; return { level: v === 0 ? 0 : v >= nordicGoal ? 4 : Math.min(3, Math.max(1, Math.ceil(v / (nordicGoal / 3)))), label: v + ' reps' }; }), '#c084fc');
    const nordicStreak = Store.streak((l) => ((l.reps && l.reps.nordic) || 0) > 0);

    $('#view').innerHTML = `
      <div class="section-label" style="margin-top:0">Physique progress</div>
      ${V.TrainUI.statsHTML(n)}

      <div class="section-label">Running</div>
      ${V.RunUI.statsHTML()}

      <div class="section-label">Indoor trainer</div>
      ${V.RideUI.statsHTML()}

      <div class="section-label">Habits · recovery</div>
      <div class="card">
        <div class="card-head"><h2>Streaks</h2><span class="sub">🔥 days in a row</span></div>
        <div class="statgrid" style="grid-template-columns:repeat(2, 1fr)">
          ${streakStat(Icons.mind, mindStreak, 'Mindfulness', 'var(--mind)')}
          ${streakStat(Icons.sleep, sleepStreak, 'Sleep ≥ 7 h', 'var(--sleep)')}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Weekly cardio minutes</h2><span class="sub">goal ${cardioGoal} / wk</span></div>
        ${Charts.barChart(weekBars, { goal: cardioGoal, height: 150 })}
        <div class="row-between tiny muted" style="margin-top:6px"><span>Adherence (cardio): ${aerobAdh}%</span><span>last ${n} days</span></div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Sleep duration</h2><span class="sub">last ${n} days</span></div>
        ${Charts.lineChart(sleepSeries, { color: 'var(--sleep)', gradId: 'grad-sleep', goal: 7.5, fmt: (v) => v + 'h', height: 150 })}
      </div>

      <div class="card">
        <div class="card-head"><h2>Mediterranean diet</h2><span class="sub">last 13 weeks · darker = more items that day</span></div>
        ${dietGraph2}
      </div>

      <div class="card">
        <div class="card-head"><h2>Rehab program</h2><span class="sub">🔥 ${rxStreak}-day streak · darker = more of the daily items done</span></div>
        ${rxGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Core</h2><span class="sub">🔥 ${lbStreak}-day streak · darker = more sets</span></div>
        ${lbGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Legs</h2><span class="sub">🔥 ${legsStreak}-day streak · darker = more sets</span></div>
        ${legsGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Tendon rehab</h2><span class="sub">🔥 ${tendonStreak}-day streak · every other day · darker = more sets</span></div>
        ${tendonGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Massage gun</h2><span class="sub">🔥 ${massageStreak}-day streak · darker = more muscles</span></div>
        ${massageGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Neck</h2><span class="sub">🔥 ${neckStreak}-day streak · darker = more sets</span></div>
        ${neckGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Spine decompression</h2><span class="sub">🔥 ${decompStreak}-day streak · darker = more stations</span></div>
        ${decompGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Mindfulness</h2><span class="sub">🔥 ${mindStreak}-day streak · ${mindWeekMin} min this week · darker = longer</span></div>
        ${mindGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Endurance challenge</h2><span class="sub">🔥 ${calStreak}-day streak, all goals met · push-ups / pull-ups · optional</span></div>
        ${calGraph}
      </div>

      <div class="card">
        <div class="card-head"><h2>Nordic curls</h2><span class="sub">🔥 ${nordicStreak}-day streak · darker = more reps · goal ${nordicGoal}/day</span></div>
        ${nordicGraph}
      </div>

      <div class="segmented" style="margin-top:16px">
        ${[14, 30, 90].map((d) => `<button class="${n === d ? 'on' : ''}" data-action="range" data-d="${d}">${d} days</button>`).join('')}
      </div>`;
  }

  function streakStat(ico, n, label, color) {
    return `<div class="stat"><div style="color:${color};display:flex;justify-content:center;margin-bottom:4px"><span style="width:20px;height:20px;display:inline-block">${ico}</span></div><div class="n">${n}<span style="font-size:13px;color:var(--text-2)"> ${n === 1 ? 'day' : 'days'}</span></div><div class="l">${label}</div></div>`;
  }

  /* ============================ GUIDE ============================ */
  function viewGuide() {
    const cards = V.GUIDE.map((g, i) => `
      <div class="accordion" data-acc="${i}">
        <div class="acc-head" data-action="acc" data-i="${i}">
          <div class="acc-ico" style="background:color-mix(in srgb, ${g.color} 16%, transparent);color:${g.color}">${Icons[g.icon]}</div>
          <div class="acc-t"><b>${g.title}</b><span>${g.sub}</span></div>
          <span class="evi ${g.evi}">${g.evi === 'strong' ? 'Strong evidence' : g.evi === 'medium' ? 'Moderate evidence' : 'Weak evidence'}</span>
          <span class="acc-chev">${Icons.chev}</span>
        </div>
        <div class="acc-body"><div class="acc-inner">${g.body}</div></div>
      </div>`).join('');

    $('#view').innerHTML = `
      ${cards}
      <p class="disclaimer">Compiled from evidence-based research summaries. For health education only; not a substitute for personalized medical advice.</p>`;
  }

  /* ============================ ME ============================ */
  function viewMe() {
    const p = Store.profile;
    const z = TR.zones(p);
    const sf = Store.smokeFreeDays();
    const bmi = Store.bmi();
    const totalLogs = Object.keys(Store.state.logs).length;
    const ai = V.Native.getAiConfig();
    const aiState = aiMode() === 'direct'
      ? `<b style="color:var(--good)">Direct · ${esc(ai.model || aiDefaults(ai.provider).model)}</b> (no computer needed)`
      : aiMode() === 'server' ? 'Via the AI proxy on your computer server' : 'Not set up (⭐ Favorites still work)';

    $('#view').innerHTML = `
      <div class="card">
        <div class="card-head"><h2>Heart-rate zones (auto)</h2><span class="sub">age ${p.age} · ${z.method}${z.rest ? ' · resting ' + z.rest : ''}</span></div>
        <div class="statgrid">
          <div class="stat"><div class="n" style="color:var(--text-2)">${z.max}</div><div class="l">Max HR</div></div>
          <div class="stat"><div class="n" style="color:var(--move);font-size:20px">${z.z2[0]}–${z.z2[1]}</div><div class="l">Zone 2 easy run</div></div>
          <div class="stat"><div class="n" style="color:var(--signal);font-size:20px">${z.tempo[0]}–${z.tempo[1]}</div><div class="l">Tempo run</div></div>
        </div>
        <button class="btn btn-block" data-action="train-settings" style="margin-top:12px">⚙️ Training settings · equipment / units / resting HR</button>
      </div>

      <div class="section-label">Profile</div>
      <div class="card">
        <div class="field"><label>Nickname (optional)</label><input id="p-name" value="${(p.name || '').replace(/"/g, '&quot;')}" placeholder="Your name"></div>
        <div class="field-row">
          <div class="field"><label>Age</label><input id="p-age" type="number" inputmode="numeric" value="${p.age}"></div>
          <div class="field"><label>Height cm</label><input id="p-h" type="number" inputmode="numeric" value="${p.heightCm ?? ''}" placeholder="e.g. 175"></div>
        </div>
        <div class="field-row">
          <div class="field"><label>Start weight kg</label><input id="p-sw" type="number" inputmode="decimal" step="0.1" value="${p.startWeight ?? ''}"></div>
          <div class="field"><label>Goal weight kg</label><input id="p-gw" type="number" inputmode="decimal" step="0.1" value="${p.goalWeight ?? ''}" placeholder="e.g. 70"></div>
        </div>
        ${bmi ? `<p class="tiny muted">Current BMI ≈ <b style="color:var(--text)">${Math.round(bmi * 10) / 10}</b></p>` : ''}
        <button class="btn btn-primary btn-block" id="p-save" style="margin-top:8px">Save profile</button>
      </div>

      <div class="section-label">Smoking</div>
      <div class="card">
        <div class="row-between" style="margin-bottom:14px">
          <div><b style="font-size:14px">I smoke</b><div class="tiny muted">Shows quit-smoking tracking</div></div>
          <div class="switch ${p.smoker ? 'on' : ''}" data-action="toggle-smoker"></div>
        </div>
        ${p.smoker || p.quitDate ? `
          <div class="field"><label>Quit date (starts the day count)</label><input id="p-quit" type="date" value="${p.quitDate || ''}"></div>
          ${sf != null ? `<div class="callout info"><span>${Icons.flame}</span><div><b>${sf} day${sf === 1 ? '' : 's'} smoke-free</b> · circulation starts to improve within a day or two of quitting.</div></div>` : ''}` : ''}
      </div>

      <div class="section-label">Appearance</div>
      <div class="card">
        <div class="row-between">
          <div><b style="font-size:14px">Dark theme</b><div class="tiny muted">Switch light / dark</div></div>
          <div class="switch ${p.theme === 'dark' ? 'on' : ''}" data-action="toggle-theme"></div>
        </div>
        ${V.Native.canStayAwake() ? `
        <div class="row-between" style="margin-top:14px">
          <div><b style="font-size:14px">Keep screen on</b><div class="tiny muted">${V.Native.awakePref() ? 'The screen won\'t dim or lock while Vital is open (this device only)' : 'The screen stays on only during timers / workouts / rides (this device only)'}</div></div>
          <div class="switch ${V.Native.awakePref() ? 'on' : ''}" data-action="toggle-awake"></div>
        </div>` : ''}
      </div>

      ${V.Native.isNative ? `
      <div class="section-label">Data sync</div>
      <div class="card">
        <div class="field"><label>Computer server address (optional)</label>
          <input id="p-server" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"
            value="${(V.Native.getServerUrl() || '').replace(/"/g, '&quot;')}" placeholder="http://192.168.1.5:9999">
          <div class="hint">Run <code>node server.js</code> on your computer and enter the Network address it prints. Leave empty for standalone mode: data stays on the phone. Once set, the phone and computer share the same data.</div>
        </div>
        <div class="btn-row">
          <button class="btn btn-block" id="p-server-test">Test connection</button>
          <button class="btn btn-primary btn-block" id="p-server-save">Save</button>
        </div>
        <p class="tiny muted" style="margin-top:12px">Status: ${Store.syncMode() === 'server' ? '<b style="color:var(--good)">Connected ✓</b>' : Store.syncMode() === 'standalone' ? 'Standalone (no server set)' : '<b style="color:var(--warn)">Set, but can\'t connect right now</b>'}</p>
      </div>` : ''}

      <div class="section-label">AI food estimates</div>
      <div class="card">
        <div class="field"><label>Provider</label>
          <div class="seg" id="ai-prov">
            <button type="button" class="seg-b ${ai.provider === 'anthropic' ? 'on' : ''}" data-v="anthropic">Claude</button>
            <button type="button" class="seg-b ${ai.provider !== 'anthropic' ? 'on' : ''}" data-v="openai">OpenAI-compatible</button>
          </div></div>
        <div class="field"><label>Endpoint URL</label>
          <input id="ai-url" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"
            value="${esc(ai.baseUrl)}" placeholder="${aiDefaults(ai.provider).base}"></div>
        <div class="field"><label>API Key</label>
          <input id="ai-key" type="password" autocapitalize="off" autocorrect="off" spellcheck="false"
            value="${esc(ai.apiKey)}" placeholder="${aiDefaults(ai.provider).key}"></div>
        <div class="field"><label>Model</label>
          <input id="ai-model" type="text" autocapitalize="off" autocorrect="off" spellcheck="false"
            value="${esc(ai.model)}" placeholder="${aiDefaults(ai.provider).model}">
          <div class="hint" id="ai-hint">${aiHintText(ai.provider)}</div></div>
        <div class="btn-row">
          <button class="btn btn-block" id="ai-test">Test</button>
          <button class="btn btn-primary btn-block" id="ai-save">Save</button>
        </div>
        <p class="tiny muted" style="margin-top:12px">Status: ${aiState}</p>
      </div>

      <div class="section-label">Data (${totalLogs} day${totalLogs === 1 ? '' : 's'} logged)</div>
      <div class="card">
        <div class="btn-row" style="margin-bottom:10px">
          <button class="btn btn-block" data-action="export">${Icons.download} Export JSON</button>
          <button class="btn btn-block" data-action="import">${Icons.upload} ${V.Native.isNative ? 'Import file' : 'Import'}</button>
          ${V.Native.isNative ? `<button class="btn btn-block" data-action="import-paste">${Icons.upload} Paste import</button>` : ''}
        </div>
        <button class="btn btn-danger btn-block" data-action="reset">${Icons.trash} Erase all data</button>
        <p class="tiny muted" style="margin-top:12px;line-height:1.6">${V.Native.isNative
          ? `Data is stored only on this phone (inside the app): installing an update keeps it, but ${V.Native.platform === 'ios' ? 'deleting the app' : 'uninstalling or "Clear storage"'} erases everything. "Export" copies a backup JSON to the clipboard — paste it into a file or a notes app right away; "Paste import" restores from such a backup. With a server address set above, the phone and computer share the same data.`
          : 'Data is stored by the server on this computer (<code>data/data.json</code>) and in the browser. Export to back up; open the same address on your phone and computer to share the same data.'}</p>
        <input type="file" id="import-file" accept="*/*" hidden>
      </div>

      <p class="disclaimer">Vital${App.build ? ' ' + App.build.version + ' · build ' + App.build.build : ''} · personal health tracker · runs locally, no data goes to the cloud.</p>`;

    wireMe();
  }

  function aiHintText(provider) {
    const tail = V.Native.platform === 'ios'
      ? 'The key is stored only on this device (inside the app) and is never synced to the server, so re-enter it on a new phone. Empty key = use the local AI proxy via your computer server.'
      : 'The key is stored only on this device (inside the app), is never synced to the server and stays out of Android backups, so re-enter it on a new phone or after a restore. Empty key = use the local AI proxy via your computer server.';
    return provider === 'anthropic'
      ? `With an Anthropic API key (console.anthropic.com), 📷 Photo / ✏️ Type call Claude straight from this device through the official Anthropic SDK (default ${AI_DEFAULTS.anthropic.model} · Claude Sonnet 5.5), skipping the computer server. ${tail}`
      : `With a key, 📷 Photo / ✏️ Type call this endpoint straight from the device (OpenAI-compatible Chat Completions, default OpenAI ${AI_DEFAULTS.openai.model}). For a LAN proxy, enter the full http:// address. ${tail}`;
  }

  function wireMe() {
    const save = $('#p-save');
    if (save) save.addEventListener('click', () => {
      Store.setProfile({
        name: $('#p-name').value.trim(),
        age: Number($('#p-age').value) || 30,
        heightCm: $('#p-h').value ? Number($('#p-h').value) : null,
        startWeight: $('#p-sw').value ? Number($('#p-sw').value) : null,
        goalWeight: $('#p-gw').value ? Number($('#p-gw').value) : null,
      });
      toast('Profile saved');
    });
    const quit = $('#p-quit');
    if (quit) quit.addEventListener('change', () => { Store.setProfile({ quitDate: quit.value }); });
    const srvTest = $('#p-server-test');
    if (srvTest) srvTest.addEventListener('click', async () => {
      const url = $('#p-server').value.trim();
      if (!url) { toast('Enter a server address first', 'warn'); return; }
      srvTest.disabled = true; srvTest.textContent = 'Testing…';
      try { await V.Native.testServer(url); toast('Connected ✓'); }
      catch (err) { toast('Can\'t connect: ' + String((err && err.message) || err).slice(0, 60), 'warn'); }
      srvTest.disabled = false; srvTest.textContent = 'Test connection';
    });
    const srvSave = $('#p-server-save');
    if (srvSave) srvSave.addEventListener('click', async () => {
      const url = V.Native.setServerUrl($('#p-server').value);
      toast(url ? 'Server address saved' : 'Switched to standalone mode');
      await Store.load();   // re-sync immediately with the new setting
      render();
    });
    // provider switch: swap the placeholders, and drop values that were the other provider's defaults
    let aiProvider = V.Native.getAiConfig().provider;
    const provSeg = $('#ai-prov');
    if (provSeg) provSeg.querySelectorAll('.seg-b').forEach((b) => b.addEventListener('click', () => {
      const prev = aiDefaults(aiProvider);
      aiProvider = b.dataset.v;
      const d = aiDefaults(aiProvider);
      provSeg.querySelectorAll('.seg-b').forEach((x) => x.classList.toggle('on', x === b));
      [['#ai-url', 'base'], ['#ai-model', 'model']].forEach(([id, k]) => {
        const el = $(id);
        if (el.value.trim() === prev[k]) el.value = '';
        el.placeholder = d[k];
      });
      $('#ai-key').placeholder = d.key;
      $('#ai-hint').textContent = aiHintText(aiProvider);
      haptic();
    }));
    const aiSave = $('#ai-save');
    if (aiSave) aiSave.addEventListener('click', () => {
      const key = $('#ai-key').value.trim();
      const d = aiDefaults(aiProvider);
      const cfg = V.Native.setAiConfig({
        provider: aiProvider,
        baseUrl: $('#ai-url').value.trim() || (key ? d.base : ''),
        apiKey: key,
        model: $('#ai-model').value.trim() || (key ? d.model : ''),
      });
      toast(cfg.apiKey ? `Saved · direct to ${cfg.model}` : 'Cleared · estimates go through the computer server');
      render();
    });
    const aiTest = $('#ai-test');
    if (aiTest) aiTest.addEventListener('click', async () => {
      const key = $('#ai-key').value.trim();
      if (!key) { toast('Enter an API key first', 'warn'); return; }
      const d = aiDefaults(aiProvider);
      const model = $('#ai-model').value.trim() || d.model;
      aiTest.disabled = true; aiTest.textContent = 'Testing…';
      try {
        // a tiny real request: proves key, endpoint, model and the output contract at once
        const n = await analyzeDirect({ provider: aiProvider, baseUrl: $('#ai-url').value.trim() || d.base, apiKey: key, model }, { text: 'one medium apple' }, 30000);
        toast(`Connected ✓ ${model}: apple ≈ ${n.kcal} kcal`);
      } catch (err) {
        toast('Failed: ' + String((err && err.message) || err).slice(0, 90), 'warn');
      }
      aiTest.disabled = false; aiTest.textContent = 'Test';
    });
    const file = $('#import-file');
    if (file) file.addEventListener('change', (e) => {
      const f = e.target.files[0]; if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try { Store.import(reader.result); applyTheme(); toast('Imported'); render(); }
        catch (err) { toast('Import failed: wrong file format', 'warn'); }
      };
      reader.readAsText(f);
      e.target.value = '';   // so picking the same file again still fires 'change'
    });
  }

  /* ============================ THEME ============================ */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', Store.profile.theme || 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', Store.profile.theme === 'light' ? '#f3f5f8' : '#0a0d12');
    V.Native.setStatusBarTheme(Store.profile.theme || 'dark');
  }

  /* ============================ RENDER ============================ */
  function render() {
    const y = window.scrollY;
    renderTopbar();
    renderTabbar();
    if (App.tab === 'today') viewToday();
    else if (App.tab === 'nutrition') viewNutrition();
    else if (App.tab === 'plan') viewPlan();
    else if (App.tab === 'stats') viewStats();
    else if (App.tab === 'guide') viewGuide();
    else if (App.tab === 'me') viewMe();
    window.scrollTo(0, y);
  }

  function switchTab(tab) {
    if (App.tab === tab && tab === 'today') { App.viewDate = todayISO(); }
    App.tab = tab;
    if (tab === 'today') App._animateRings = true;
    window.scrollTo(0, 0);
    render();
  }

  /* ===================== HABIT TAP (single vs double) ===================== */
  // single tap = the card's normal action (open trainer / toggle);
  // double tap = mark "done today" and dim the card.
  function doHabitAction(el) {
    if (el.dataset.action === 'open-sheet') openLogSheet(el.dataset.sheet);
  }
  function toggleClosed(key) {
    const iso = App.viewDate;
    const closed = Object.assign({}, Store.getLog(iso).closed || {});
    closed[key] = !closed[key];
    haptic(closed[key] ? [10, 35] : 10);
    Store.setLog(iso, { closed });
    toast(closed[key] ? 'Marked done today · dimmed' : 'Restored');
  }
  function handleHabitTap(el) {
    const key = el.dataset.habit;
    const now = Date.now();
    if (App._tap && App._tap.key === key && (now - App._tap.t) < 320) {
      clearTimeout(App._tap.timer); App._tap = null;
      toggleClosed(key);
      return;
    }
    if (App._tap) clearTimeout(App._tap.timer);
    App._tap = { key, t: now, timer: setTimeout(() => { App._tap = null; doHabitAction(el); }, 250) };
  }

  /* ============================ EVENTS ============================ */
  function onClick(e) {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) { haptic(); switchTab(tabBtn.dataset.tab); return; }

    // habit cards: intercept for single/double-tap (skip inner stepper buttons)
    const habitEl = e.target.closest('.habit[data-habit]');
    if (habitEl && !e.target.closest('.stepper')) { handleHabitTap(habitEl); return; }

    const a = e.target.closest('[data-action]');
    if (!a) return;
    const act = a.dataset.action;
    const iso = App.viewDate;

    switch (act) {
      case 'theme':
        Store.setProfile({ theme: Store.profile.theme === 'dark' ? 'light' : 'dark' }); applyTheme(); render(); break;
      case 'toggle-theme':
        Store.setProfile({ theme: Store.profile.theme === 'dark' ? 'light' : 'dark' }); applyTheme(); render(); break;
      case 'toggle-awake':
        V.Native.setAwakePref(!V.Native.awakePref()); render(); break;
      case 'sync-status': {
        const mode = Store.syncMode();
        if (mode === 'server') toast('Connected to server · synced');
        else if (mode === 'standalone') toast('Standalone · data stays on this phone · connect a computer under Me to sync', 'info');
        else toast('Offline · data is saved on this device and syncs when you\'re back online', 'warn');
        break;
      }

      case 'day-prev': App.viewDate = addDays(iso, -1); App._animateRings = true; render(); break;
      case 'day-next': if (iso < todayISO()) { App.viewDate = addDays(iso, 1); App._animateRings = true; render(); } break;

      case 'rep': {
        e.stopPropagation();
        const k = a.dataset.k, d = Number(a.dataset.d);
        const cur = (Store.getLog(iso).reps || {})[k] || 0;
        const nv = Math.max(0, cur + d);
        const goal = (Store.profile.repGoals || {})[k] || 0;
        haptic();
        Store.setLog(iso, { reps: { [k]: nv } });
        if (goal && cur < goal && nv >= goal) toast(({ pushup: 'Push-ups', squat: 'Squats', pullup: 'Pull-ups', nordic: 'Nordic curls' })[k] + ' goal met ✓');
        break;
      }
      case 'rep-custom': e.stopPropagation(); openRepSheet(a.dataset.k); break;

      case 'diet': {
        const k = a.dataset.k;
        App.dietDraft = App.dietDraft || {};
        if (!App.dietDraft[iso]) App.dietDraft[iso] = Object.assign({}, Store.getLog(iso).diet);
        App.dietDraft[iso][k] = !App.dietDraft[iso][k];
        haptic(); render();
        break;
      }
      case 'diet-submit': {
        const draft = App.dietDraft && App.dietDraft[iso];
        if (!draft) break;
        haptic([10, 30]);
        Store.setLog(iso, { diet: draft });
        delete App.dietDraft[iso];
        toast('Today\'s diet submitted ✓');
        break;
      }
      case 'alcohol': {
        const cur = Number(Store.getLog(iso).diet.alcohol) || 0;
        const nv = Math.max(0, Math.min(20, cur + Number(a.dataset.d)));
        haptic();
        // keep an in-progress diet draft in sync so Submit doesn't overwrite this
        if (App.dietDraft && App.dietDraft[iso]) App.dietDraft[iso].alcohol = nv;
        Store.setLog(iso, { diet: { alcohol: nv } });
        break;
      }
      case 'smoke': { haptic(); Store.setLog(iso, { smokeFree: !Store.getLog(iso).smokeFree }); break; }

      case 'food-photo': haptic(); $('#food-photo').click(); break;
      case 'food-camera': haptic(); $('#food-photo-cap').click(); break;
      case 'food-text': haptic(); openFoodText(iso); break;
      case 'meal-edit': haptic(); openMealEdit(iso, a.dataset.id); break;
      case 'meal-del': {
        const id = a.dataset.id;
        const list = (Store.getLog(iso).meals || []).filter((m) => m.id !== id);
        haptic(); Store.setLog(iso, { meals: list }); toast('Meal deleted');
        break;
      }
      case 'meal-star': {
        const m = (Store.getLog(iso).meals || []).find((x) => x.id === a.dataset.id);
        if (!m) break;
        haptic();
        if (Store.isPreset(m.name)) { Store.removePresetByName(m.name); toast('Removed from Favorites'); }
        else { Store.addPreset(m); toast('Saved as Favorite ⭐'); }
        break;
      }
      case 'preset-add': {
        const p = (Store.presets || []).find((x) => x.id === a.dataset.id);
        if (!p) break;
        haptic([10, 30]);
        const meal = Object.assign({}, p, {
          id: 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36),
          time: new Date().toISOString(),
          hint: '',
          slot: slotByClock(),
        });
        const list = (Store.getLog(iso).meals || []).slice();
        list.push(meal);
        Store.setLog(iso, { meals: list });
        toast('Logged · ' + p.name + ' · ' + p.kcal + ' kcal');
        break;
      }
      case 'preset-manage': haptic(); openPresetManage(); break;
      case 'preset-del': haptic(); Store.removePreset(a.dataset.id); openPresetManage(); break;

      case 'water-set': {
        const c = Number(a.dataset.cup);
        const cur = (Store.getLog(iso).water || {}).cups || 0;
        // tap the topmost filled cup to empty it; tap any other to fill up to it
        const nv = (c + 1 === cur) ? c : c + 1;
        haptic(); Store.setLog(iso, { water: { cups: Math.max(0, nv) } });
        break;
      }
      case 'water-add': { const cur = (Store.getLog(iso).water || {}).cups || 0; haptic(); Store.setLog(iso, { water: { cups: Math.min(40, cur + 1) } }); break; }
      case 'water-sub': { const cur = (Store.getLog(iso).water || {}).cups || 0; haptic(); Store.setLog(iso, { water: { cups: Math.max(0, cur - 1) } }); break; }
      case 'water-goal': {
        const g = Math.max(1, Math.min(20, (Store.profile.waterGoalCups || 8) + Number(a.dataset.d)));
        haptic(); Store.setProfile({ waterGoalCups: g });
        break;
      }
      case 'goal-settings': openGoalSettings(); break;

      // —— physique program (train-ui.js) ——
      case 'train-start': haptic(); V.TrainUI.openWorkout(a.dataset.sid, iso); break;
      case 'train-setup': haptic(); V.TrainUI.openSetup(); break;
      case 'train-settings': haptic(); V.TrainUI.openSettings(); break;
      case 'train-rules': haptic(); V.TrainUI.openRules(); break;
      case 'run-log': haptic(); V.TrainUI.openRunLog(iso); break;
      case 'checkin': haptic(); V.TrainUI.openCheckin(App.tab === 'today' ? iso : todayISO()); break;
      case 'day-swap': haptic(); V.TrainUI.openDaySwap(iso); break;
      case 'plan-day': haptic(); V.TrainUI.openPreview(a.dataset.k, todayISO()); break;
      case 'run-start': haptic(); V.RunUI.openTracker(a.dataset.m); break;
      // run ⇄ ride for this day's cardio (the default lives in Training settings)
      case 'cardio-mode': haptic(); Store.setLog(iso, { cardioMode: a.dataset.m }); break;
      // Back flare switch + today's back check (train-ui.js)
      case 'flare-toggle': haptic([10, 30]); V.TrainUI.toggleFlare(); break;
      case 'back-pain': haptic(); V.TrainUI.logBack('pain', Number(a.dataset.v)); break;
      case 'back-leg': haptic(); V.TrainUI.logBack('leg', a.dataset.v); break;
      case 'flare-help': haptic(); V.TrainUI.openFlareHelp(); break;
      case 'run-open': haptic(); V.RunUI.openTracker(); break;
      case 'run-detail': haptic(); V.RunUI.openDetail(a.dataset.date, a.dataset.id); break;
      // Indoor trainer · smart trainer (ride-ui.js)
      case 'ride-open': haptic(); V.RideUI.open(a.dataset.k); break;
      case 'ride-detail': haptic(); V.RideUI.openDetail(a.dataset.date, a.dataset.id); break;
      case 'ride-goal': haptic(); V.RideUI.openGoal(); break;
      case 'challenge-toggle': haptic(); App.showChallenge = !App.showChallenge; render(); break;
      case 'phase-switch': {
        const to = a.dataset.to;
        haptic([10, 30]);
        Store.setProfile({ nutritionGoal: to, train: Object.assign({}, Store.profile.train, { phaseStart: todayISO() }) });
        toast(to === 'cut' ? 'Cut phase started · calorie target lowered' : to === 'recomp' ? 'Maintenance phase started' : 'Lean bulk phase started');
        break;
      }
      case 'micro-view': App.microView = a.dataset.v; haptic(); render(); break;
      case 'toggle-optional': haptic(); Store.setProfile({ showOptionalNutrients: !Store.profile.showOptionalNutrients }); break;

      case 'open-sheet': openLogSheet(a.dataset.sheet); break;
      case 'close': closeSheet(); break;

      case 'acc': {
        const i = a.dataset.i;
        const acc = document.querySelector(`.accordion[data-acc="${i}"]`);
        acc.classList.toggle('open');
        break;
      }
      case 'range': App.statRange = Number(a.dataset.d); render(); break;

      case 'toggle-smoker': Store.setProfile({ smoker: !Store.profile.smoker }); render(); break;

      case 'export': {
        const json = Store.export();
        if (V.Native.isNative) {
          // WebView has no download pipeline — a synthetic <a download> click is
          // silently inert, so export to the clipboard instead
          const ok = () => toast('Backup JSON copied: paste it into a note or a file to keep it');
          const fail = () => toast('Copy failed: back up through server sync instead', 'warn');
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(json).then(ok, () => { legacyCopy(json) ? ok() : fail(); });
          } else { legacyCopy(json) ? ok() : fail(); }
          break;
        }
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url; link.download = `vital-backup-${todayISO()}.json`;
        link.click(); URL.revokeObjectURL(url); toast('Backup exported');
        break;
      }
      case 'import': $('#import-file').click(); break;
      case 'import-paste':
        // the clipboard export's way back in: Android's file picker can't open a backup
        // that was pasted into a notes app, but the text itself can be pasted here
        openSheet(`
          <h3>Paste a backup</h3>
          <div class="sheet-sub">Paste the backup JSON you copied with "Export" below. Importing <b>replaces</b> the current data (and syncs it to the server, if one is set).</div>
          <div class="field"><textarea id="paste-json" rows="7" style="width:100%;font-family:monospace;font-size:12px" placeholder='{"version":1,"profile":…}'></textarea></div>
          <div class="btn-row" style="margin-top:12px"><button class="btn btn-block" data-action="close">Cancel</button>
          <button class="btn btn-primary btn-block" id="confirm-paste">Import</button></div>`, (sheet) => {
          $('#confirm-paste', sheet).addEventListener('click', () => {
            const txt = $('#paste-json', sheet).value.trim();
            if (!txt) { toast('Paste the backup first', 'warn'); return; }
            try { Store.import(txt); applyTheme(); closeSheet(); toast('Imported'); render(); }
            catch (err) { toast('Import failed: that\'s not a Vital backup', 'warn'); }
          });
        });
        break;
      case 'reset':
        openSheet(`
          <h3>Erase all data?</h3>
          <div class="sheet-sub">This can't be undone, so export a backup first. All check-ins, metrics and settings will be deleted.</div>
          <div class="btn-row"><button class="btn btn-block" data-action="close">Cancel</button>
          <button class="btn btn-danger btn-block" id="confirm-reset">Erase</button></div>`, (sheet) => {
          $('#confirm-reset', sheet).addEventListener('click', () => {
            Store.import(JSON.stringify({ version: 1, profile: {}, logs: {} }));
            applyTheme(); closeSheet(); switchTab('today'); toast('All data erased');
          });
        });
        break;
    }
  }

  // helpers the training screens (train-ui.js) reuse
  V.UI = { App, openSheet, closeSheet, toast, haptic, esc, unlockAudio, audioCtx, ktBeep, ktStart, ktTick, ktVibrate, openLogSheet, render, circuitStageHTML, runCircuit };

  /* ================ KEYBOARD: keep the field being typed in visible ================ */
  // Some Android browsers and WebViews draw the keyboard OVER the page instead of shrinking
  // it, which hides a bottom sheet's text field. --kb = how much of the page the keyboard
  // covers; the open sheet sits that far up (styles.css). Two measurements, the larger wins:
  //  - visualViewport (browsers): the part of the layout viewport below the visible area
  //  - the Capacitor Keyboard plugin (app): its real height, but only when the WebView did
  //    not already shrink for it (adjustResize) — otherwise the sheet would jump twice as far
  function watchKeyboard() {
    const root = document.documentElement;
    const src = { vv: 0, app: 0 };
    let kb = 0, baseH = window.innerHeight;
    const reveal = () => {
      const el = document.activeElement;
      if (el && el.closest && el.closest('#sheet') && /^(INPUT|TEXTAREA)$/.test(el.tagName)) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };
    const apply = () => {
      const px = Math.max(src.vv, src.app);
      const next = px > 60 ? Math.round(px) : 0;   // under 60 px is browser chrome, not a keyboard
      if (next === kb) return;
      kb = next;
      root.style.setProperty('--kb', kb + 'px');
      root.classList.toggle('kb-open', kb > 0);
      setTimeout(reveal, 80);
    };
    const vv = window.visualViewport;
    if (vv) {
      const onVV = () => { src.vv = window.innerHeight - vv.height - vv.offsetTop; apply(); };
      vv.addEventListener('resize', onVV);
      vv.addEventListener('scroll', onVV);
    }
    const K = V.Native.isNative && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Keyboard;
    if (K && K.addListener) {
      K.addListener('keyboardWillShow', () => { baseH = Math.max(baseH, window.innerHeight); });
      K.addListener('keyboardDidShow', (info) => {
        const h = (info && info.keyboardHeight) || 0;
        src.app = baseH - window.innerHeight > h * 0.5 ? 0 : h;
        apply();
        setTimeout(reveal, 80);
      });
      K.addListener('keyboardDidHide', () => { src.app = 0; apply(); baseH = window.innerHeight; });
    }
    // whenever a field in a sheet gets focus, bring it to the middle once the keyboard is up
    document.addEventListener('focusin', (e) => {
      if (e.target && e.target.closest && e.target.closest('#sheet')) setTimeout(reveal, 350);
    });
    return { set: (px) => { src.vv = px; apply(); } };   // test hook
  }

  /* ======================= APK DOWNLOAD (web only) ======================= */
  // The server publishes the latest Android build at /vital.apk (npm run ship) with
  // /vital-apk.json beside it; in a browser, show a one-tap download at the very top.
  async function showApkBanner() {
    const el = $('#apk-banner');
    if (!el || V.Native.isNative) return;
    // an APK is useless on an iPhone / iPad (iPadOS reports itself as a Mac with touch)
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return;
    let info = null;
    try {
      const r = await fetch('/vital-apk.json', { cache: 'no-store' });
      if (r.ok) info = await r.json();
    } catch (e) {}
    if (!info) {
      try { const h = await fetch('/vital.apk', { method: 'HEAD', cache: 'no-store' }); if (!h.ok) return; } catch (e) { return; }
    }
    const when = info && info.builtAt ? new Date(info.builtAt) : null;
    const ver = info && info.versionCode ? String(info.versionCode) : '';   // same "build" number Me shows in the app
    const mb = info && info.bytes ? (info.bytes / 1048576).toFixed(1) + ' MB' : '';
    el.innerHTML = `<span class="ab-ico">${Icons.download}</span>
      <span class="ab-body"><b>Download the Vital Android app</b><small>${[
        when ? `updated ${when.getMonth() + 1}/${when.getDate()} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}` : 'latest',
        ver ? `build ${esc(ver)}` : '', mb].filter(Boolean).join(' · ')} · installs over the old one, data kept</small></span>
      <span class="ab-go">Download</span>`;
    el.hidden = false;
  }

  /* ============================ INIT ============================ */
  async function init() {
    await Store.load();
    try { App.build = await V.Native.buildInfo(); } catch (e) { App.build = null; }
    applyTheme();
    Store.onChange(() => render());

    document.addEventListener('click', onClick);
    // Prime WebAudio on the first user gesture anywhere, so trainer beeps are already
    // unlocked by the time a countdown fires (iOS/Chrome require a gesture to start audio).
    const primeAudio = () => { unlockAudio(); ['pointerdown', 'touchend', 'click'].forEach((ev) => document.removeEventListener(ev, primeAudio)); };
    ['pointerdown', 'touchend', 'click'].forEach((ev) => document.addEventListener(ev, primeAudio, { passive: true }));
    // Persistent safety net: once the context exists, re-wake it on any tap. Cheap
    // (a state check + resume that no-ops when already running) and covers the case
    // where a return-from-background resume was blocked until the next user gesture.
    document.addEventListener('pointerdown', resumeAudio, { passive: true });
    // The big one: resume audio whenever the app comes back to the foreground.
    window.addEventListener('focus', resumeAudio);
    const foodInput = $('#food-photo');
    if (foodInput) foodInput.addEventListener('change', onFoodPhoto);
    const foodCapInput = $('#food-photo-cap');
    if (foodCapInput) foodCapInput.addEventListener('change', onFoodPhoto);
    // Android hardware back: close an open sheet → back to Today → exit app
    // (a sheet mid-close-animation counts as closed, so presses aren't swallowed)
    V.Native.onBackButton(() => {
      const host = $('#sheetHost');
      if (host.classList.contains('open') && !host.classList.contains('closing')) { closeSheet(); return false; }
      if (App.tab !== 'today') { switchTab('today'); return false; }
      return true;   // at root — let the app exit
    });
    // close sheet on backdrop
    $('#sheetHost').addEventListener('click', (e) => { if (e.target.dataset.close !== undefined) closeSheet(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
    // roll over to the new day when the app is brought back after midnight:
    // if the user was viewing "today", follow the date; a deliberately chosen
    // past day stays put.
    let lastSeenToday = todayISO();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { Store.flushNow(); return; }   // debounce timer dies with the page — push now
      resumeAudio();   // returning from another app suspends WebAudio — wake it back up
      // refresh from the server on return to foreground so a long-lived WebView
      // doesn't keep writing from an hours-old snapshot
      if (Store.syncMode() !== 'standalone') Store.load().then(() => render());
      const t = todayISO();
      if (t === lastSeenToday) return;
      if (App.viewDate === lastSeenToday) App.viewDate = t;
      lastSeenToday = t;
      render();
    });
    window.addEventListener('pagehide', () => Store.flushNow());

    render();
    App.keyboard = watchKeyboard();
    showApkBanner();
    V.RunUI.recover();   // a run still recording in the background, or one that was never saved
    V.RideUI.recover();  // a trainer ride the page was closed in the middle of
  }

  document.addEventListener('DOMContentLoaded', init);
})();

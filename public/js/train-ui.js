/* ============================================================
   train-ui.js — screens for the physique program:
   Today cards (session / run / rest / setup / weekly check-in), the guided
   workout logger (load × reps rows, hold timers, rest timer, effort tap),
   run log, check-in, setup + training settings, the Plan tab and the
   training part of Stats. All decisions come from training.js; app.js
   hands over its sheet / toast / audio helpers as window.Vital.UI.
   ============================================================ */
(function () {
  'use strict';

  const V = window.Vital;
  const TR = V.Training;
  const { Store, Icons, Charts } = V;
  const $ = (s, r = document) => r.querySelector(s);
  const UI = () => V.UI;
  const esc = (s) => UI().esc(s);
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
  const todayISO = () => V.todayISO();

  const tp = () => Store.profile.train || {};
  const unit = () => (tp().unit === 'kg' ? 'kg' : 'lb');
  function setTrain(patch) { Store.setProfile({ train: Object.assign({}, tp(), patch) }); }
  const logs = () => Store.state.logs;
  // bodyweight on a day: the latest weigh-in on/before it, else the profile / latest known
  function bwAt(d) {
    const ks = Object.keys(logs()).filter((k) => k <= d && Number(logs()[k].weight) > 0).sort();
    if (ks.length) return Number(logs()[ks[ks.length - 1]].weight);
    return Store.latestWeight() || Store.profile.weightKg || 75;
  }
  const fmtClock = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const KC = (k) => `k-${k}`;
  // "Week 3 · Block 3/6 · Deload week" — or "Prep week" before the program's first Monday
  function weekLabel(bi, short) {
    if (bi.pre) return short ? 'Prep week' : 'Prep week · program starts next Monday';
    const base = `Week ${bi.programWeek}`;
    if (short) return base;
    return `${base} · Block ${bi.week}/${bi.len}${bi.deload ? ' · <b class="deload-tag">Deload week</b>' : ''}`;
  }
  const kindIco = (k) => (TR.KIND[k] || TR.KIND.hold).ico;

  /* -------------------------- target formatting -------------------------- */
  // targets actually in force for a slot: frozen once the exercise has a logged set
  function tgtOf(sp, e) {
    const r = sp.rec;
    if (e && e.n) return { n: e.n, w: e.tw != null ? e.tw : r.w, reps: e.tr || r.reps, t: e.tt || r.t, tech: e.tech != null ? e.tech : r.tech };
    return { n: r.n, w: r.w, reps: r.reps, t: r.t, tech: r.tech };
  }
  function techLabel(ex, tech) {
    if (ex.ladder) return ex.ladder[tech] || '';
    if (ex.mode === 'time') return '';   // a hold only has steps when it defines its own ladder
    return tech > 0 ? TR.LADDER[tech] : '';
  }
  function tgtText(sp, t) {
    const { ex, slot } = sp;
    const u = unit();
    if (ex.mode === 'time') {
      const step = techLabel(ex, t.tech);
      return `${t.n}×${t.t} s${ex.alt ? ' (alt. sides)' : ''}${t.w > 0 ? ' · ' + TR.fmtLoad(ex, t.w, u) : ''}${step ? ' · ' + step : ''}`;
    }
    const [lo, hi] = slot.range;
    const load = ex.load === 'bw' ? '' : ' · ' + TR.fmtLoad(ex, t.w, u);
    const tl = techLabel(ex, t.tech);
    return `${t.n}×${lo}–${hi}${ex.side ? '/side' : ''}${load}${tl ? ' · ' + tl : ''}`;
  }
  function setsText(ex, sets) {
    const u = unit();
    if (!sets.length) return '';
    if (ex.mode === 'time') return sets.map((s) => (s.t || 0) + 's').join(' / ') + (sets[0].w > 0 ? ' · ' + TR.fmtLoad(ex, sets[0].w, u) : '');
    const w = TR.workW(sets);
    return `${TR.fmtLoad(ex, w, u)} × ${sets.map((s) => s.r).join('/')}`;
  }
  function estMin(plan) {
    let s = 5 * 60;   // warm-up
    plan.slots.forEach((sp) => {
      const n = sp.rec.n;
      const work = sp.ex.mode === 'time' ? (sp.rec.t || 30) : 40 * (sp.ex.side ? 2 : 1);
      s += n * (work + sp.slot.rest);
    });
    return Math.round(s / 60 / 5) * 5;
  }
  // flare markers: a stand-in names the move it replaces; an unloaded move says so
  function flareTag(sp) {
    if (sp.flare === 'swap') return ` <span class="sx-tag flare" title="${esc(sp.why)}">Sub for ${sp.from.zh}</span>`;
    if (sp.flare === 'bw') return ' <span class="sx-tag flare">No load</span>';
    return '';
  }
  function skippedRows(plan) {
    return (plan.skipped || []).map((s) => `<div class="sx-row skip">
        <span class="sx-kind k-flare">✕</span>
        <span class="sx-name">${s.ex.zh}</span>
        <span class="sx-tgt">Skipped (flare)</span>
      </div>`).join('');
  }
  function sessOf(iso, sid) { const t = Store.getLog(iso).train || {}; return t[sid] || null; }
  function sessProgress(plan, sess) {
    let done = 0, total = 0;
    plan.slots.forEach((sp) => {
      const e = sess && sess.ex && sess.ex[sp.exId];
      const n = e && e.n ? e.n : sp.rec.n;
      const logged = e && Array.isArray(e.sets) ? e.sets.length : 0;
      total += n; done += Math.min(logged, n);
    });
    return { done, total };
  }

  /* ============================ Today cards ============================ */
  function todayHTML(iso) {
    const log = Store.getLog(iso);
    const dp = TR.dayPlan(iso, Store.profile, log);
    let top = '';
    if (!tp().setup) top += setupCard();
    else if (iso === todayISO()) top += checkinCard(iso) + phaseCard(iso);
    let card = '';
    if (dp.type === 'strength') card = sessionCard(iso, dp);
    else if (dp.type === 'cardio') card = cardioCard(iso, dp);
    else card = restCard(iso, dp);
    return { top, card, dp, flare: iso === todayISO() ? flareCard(iso) : (dp.flare ? flarePastNote() : '') };
  }

  /* ---------------------------- back flare switch ---------------------------- */
  // the Back flare switch: on = every spine-loading move leaves the plan (training.js RISK / flare)
  function flareCard(iso) {
    const t = tp();
    const on = !!(t.flare && t.flare.since);
    if (!on) {
      const back = TR.flareEnded(t, iso, 21);
      return `<div class="card flare-card">
        <div class="flare-row">
          <span class="flare-ico">${Icons.back}</span>
          <div class="flare-b"><b>Back flare mode</b><span>${back
            ? `Recovered since ${V.humanDate(TR.addDays(back, 1))} · spine-loading moves return in two steps: first unloaded with one set fewer, then back to your pre-flare weight`
            : 'Turn on as soon as your back or leg starts hurting: spine-loading moves switch to lying / seated stand-ins, and runs become a short ride or a walk'}</span></div>
          <div class="switch" data-action="flare-toggle" role="switch" aria-checked="false" aria-label="Back flare mode"></div>
        </div>
      </div>`;
    }
    const chk = TR.backCheck(logs(), t, iso);
    const ex = flareExcluded(iso);
    const pain = chk.today ? chk.today.pain : null;
    const leg = chk.today ? chk.today.leg : null;
    // short segment labels (the row is already headed "Leg"); TR.LEG holds the full phrases
    const LEG_SHORT = { none: 'None', better: 'Better', same: 'Same', worse: 'Worse' };
    const legSeg = Object.keys(TR.LEG).map((k) => `<button class="seg-b ${leg === k ? 'on' : ''}" data-action="back-leg" data-v="${k}">${LEG_SHORT[k] || TR.LEG[k]}</button>`).join('');
    const trend = chk.days.slice(0, 7).reverse().map((d) => `<i class="${d.pain >= 7 ? 'hi' : d.pain >= 4 ? 'mid' : 'lo'}" style="height:${8 + d.pain * 2.4}px" title="${d.date.slice(5)} · ${d.pain}/10"></i>`).join('');
    const LIGHT = {
      green: ['good', '🟢 Green', 'Train in flare mode; stand-ins can add reps'],
      amber: ['warn', '🟡 Amber', 'Keep the current volume; don\'t add'],
      red: ['danger', '🔴 Red', 'Only the relief routine + a few short walks today; pause other training for 2–3 days'],
    };
    const lt = chk.light && LIGHT[chk.light];
    const status = (lt ? `<div class="flare-alert ${lt[0]}"><b>${lt[1]}:</b> ${lt[2]}</div>` : '')
      + (chk.doctor
        ? `<div class="flare-alert danger"><b>See a doctor soon:</b> ${esc(chk.doctor)}. For emergency signs, see "Self-check & red flags".</div>`
        : chk.ready ? `<div class="flare-alert good"><b>3 days in a row ≤ 2/10, no leg symptoms</b> → also confirm you can walk 30 min straight and sit 30–45 min without leg symptoms, and the self-check is the same on both sides; then you can switch flare mode off. After that, spine-loading moves return in two steps: first unloaded, then back to your pre-flare weight.</div>` : '');
    return `<div class="card flare-card on">
      <div class="flare-row">
        <span class="flare-ico">${Icons.back}</span>
        <div class="flare-b"><b>Back flare · day ${chk.day}</b><span>${ex.n ? `${ex.n} spine-loading move${ex.n === 1 ? '' : 's'} changed today (${ex.swap} swapped / unloaded${ex.drop ? `, ${ex.drop} skipped` : ''})` : 'No spine-loading moves in the plan today'}${ex.cardio ? ' · cardio is an easy ride instead' : ''}</span></div>
        <div class="switch on" data-action="flare-toggle" role="switch" aria-checked="true" aria-label="Back flare mode"></div>
      </div>
      <div class="flare-log">
        <div class="flare-q"><span>Back pain today <b>${pain == null ? '—' : pain + '/10'}</b></span>${trend ? `<div class="flare-trend" aria-label="Last 7 days">${trend}</div>` : ''}</div>
        <div class="pain-scale">${Array.from({ length: 11 }, (_, i) => `<button class="${pain === i ? 'on' : ''} ${i >= 7 ? 'hi' : i >= 4 ? 'mid' : 'lo'}" data-action="back-pain" data-v="${i}" aria-label="${i}/10">${i}</button>`).join('')}</div>
        <div class="flare-q" style="margin-top:10px"><span>Leg (numbness / burning / discomfort lifting the leg)</span></div>
        <div class="seg flare-leg">${legSeg}</div>
      </div>
      ${status}
      <div class="btn-row" style="margin-top:12px">
        <button class="btn btn-primary btn-block" data-action="open-sheet" data-sheet="flarecare">▶ Relief routine</button>
        <button class="btn btn-block" data-action="flare-help">Self-check & red flags</button>
      </div>
    </div>`;
  }
  // self-checks, the traffic light, the exit criteria and the red flags behind the switch
  function openFlareHelp() {
    UI().openSheet(`
      <h3>Back flare · self-check and when to see a doctor</h3>
      <div class="sheet-sub">Checks you can do yourself; they don't replace a doctor's neurological exam. Compare left and right on every item. These self-checks aren't very sensitive: a normal result doesn't rule out nerve irritation.</div>
      <div class="flare-alert danger" style="margin-top:4px"><b>Go to the ER now (don't wait):</b>
        <ul class="fh-list">
          <li><b>Numbness in the saddle area</b> (between the legs, around the anus, inner thighs), or wiping feels different</li>
          <li><b>New trouble urinating</b>, not feeling the urge to go, leaking urine, or loss of bowel control</li>
          <li>New sexual dysfunction</li>
          <li>Symptoms in <b>both legs</b>, or weakness getting worse day by day (can't lift the front of the foot, knee giving way)</li>
        </ul>
      </div>
      <div class="flare-alert warn"><b>See a doctor within 24–48 hours:</b>
        <ul class="fh-list">
          <li>Fever, unexplained weight loss, a history of cancer, or constant night pain that no change of position relieves</li>
          <li>One side clearly weaker than the other on any self-check below (not pain: actual weakness)</li>
          <li>Leg numbness / burning spreading further down, or pain ≥ 7/10; a band of burning skin that also breaks out in a rash (shingles)</li>
          <li>No improvement after about two weeks of a flare; leg symptoms lasting more than 4–6 weeks</li>
        </ul>
      </div>
      <div class="section-label" style="margin:16px 4px 8px">2-minute self-check (compare sides)</div>
      <div class="card" style="padding:10px 14px">
        <ul class="fh-list" style="margin:0">
          <li><b>Heel walk 10 m</b>: toes lift equally high and don't drag? (L4–L5)</li>
          <li><b>Single-leg calf raises</b> to failure, hand on a wall: ≥ 25 each side, roughly equal? (S1)</li>
          <li><b>Single-leg stand-up from a chair</b>: can each leg stand you up equally well? (quads, L3–L4)</li>
          <li><b>Seated knee lift</b>, push down on it with your hand for 5 s: is it pain, or real weakness? (hip flexors, L2–L3)</li>
          <li><b>Prone knee bend</b> (pillow under your stomach, get up right after): any numbness / burning shooting down the front of the thigh? (femoral nerve, L2–L4)</li>
          <li><b>Light touch</b> with your fingers on the front of the thigh, inner shin, top of the foot and big toe, outer edge of the foot: same feeling on both sides?</li>
        </ul>
        <p class="tiny muted" style="margin:8px 0 2px">Only "it hurts / feels awkward while doing it" with equal strength on both sides → more likely a muscle or joint problem; train in flare mode. Real weakness on any item → see a doctor. <b>Burning</b> points more to a nerve source.</p>
      </div>
      <div class="section-label" style="margin:16px 4px 8px">How to train during a flare</div>
      <div class="card" style="padding:10px 14px">
        <ul class="fh-list" style="margin:0">
          <li><b>Don't stay in bed</b>: move every day, in short, frequent bouts; change position every 20–30 min.</li>
          <li><b>Traffic light</b> (tap once a day on the card): 🟢 ≤ 2/10, no leg symptoms, back to baseline the next morning → you can progress · 🟡 3–5/10, or an occasional twinge in the leg that fades within 1 hour → hold · 🔴 &gt; 5/10, symptoms spreading down the leg, new numbness or weakness, clearly worse the next morning → drop back a step for 2–3 days.</li>
          <li><b>While training</b>: keep pain at or below 5/10 and be back to your pre-workout baseline the next morning; stop as soon as leg numbness / burning spreads further down (retreating toward the back is a good sign).</li>
          <li><b>The relief routine 1–2× a day</b>: flexion-biased, lying down, no load.</li>
          <li><b>Brace, don't suck in your stomach</b>: tighten all the way around, as if you're about to take a punch.</li>
        </ul>
      </div>
      <div class="section-label" style="margin:16px 4px 8px">When to switch it off · how to return</div>
      <div class="card" style="padding:10px 14px">
        <ul class="fh-list" style="margin:0">
          <li><b>Switch off when</b>: 3 days in a row with no leg burning / discomfort lifting the leg; back pain at rest ≤ 2/10; you can walk 30 min straight and sit 30–45 min without leg symptoms; the self-check above is the same on both sides.</li>
          <li><b>Return</b>: spine-loading moves come back in two steps: first session unloaded with one set fewer; second session at your pre-flare weight, starting from the bottom of the rep range; only then progress as usual. Each step needs a green light that evening and the next morning.</li>
          <li>Running comes back last: try it only once rides of 30+ min cause no reaction.</li>
        </ul>
      </div>
      <p class="tiny muted" style="margin:12px 4px 0">Sources: LSS rehab trials (Delitto 2015, Ammendolia 2018, Minetama 2019), McGill's spine-loading research, the pain-monitoring model (Thomeé / Silbernagel). The thresholds and day counts are expert consensus and extrapolation, not validated for any individual case.</p>
      <button class="btn btn-primary btn-block" data-action="close" style="margin-top:14px">Got it</button>`);
  }
  function flarePastNote() {
    return '<p class="tiny muted" style="margin:0 4px 10px">🔥 This day was during a back flare: spine-loading moves were removed from the plan</p>';
  }
  // how many moves today's plan lost to the flare (strength slots, plus a run turned into a ride)
  function flareExcluded(iso) {
    const dp = TR.dayPlan(iso, Store.profile, Store.getLog(iso));
    const out = { n: 0, swap: 0, drop: 0, cardio: dp.type === 'cardio' && dp.flare };
    if (dp.type !== 'strength') return out;
    const plan = TR.planSession(dp.key, { logs: logs(), iso, profile: Store.profile });
    out.swap = plan.slots.filter((sp) => sp.flare).length;   // stand-ins and unloaded moves
    out.drop = plan.skipped.length;
    out.n = out.swap + out.drop;
    return out;
  }
  function toggleFlare() {
    const t = tp(), today = todayISO();
    if (t.flare && t.flare.since) {
      // the episode ends yesterday, so today already plans as "back from a flare"
      const to = TR.addDays(today, -1);
      const flares = (t.flares || []).slice();
      if (t.flare.since <= to) flares.push({ from: t.flare.since, to });
      setTrain({ flare: null, flares });
      UI().toast('Back flare mode off · spine-loading moves return unloaded first, then at your pre-flare weight');
    } else {
      setTrain({ flare: { since: today } });
      UI().toast('Back flare mode on · spine-loading moves removed automatically', 'warn');
    }
  }
  // today's back check (tapping the selected value again clears it)
  function logBack(field, v) {
    const cur = Store.getLog(todayISO()).back || {};
    Store.setLog(todayISO(), { back: { [field]: cur[field] === v ? null : v } });
  }

  function setupCard() {
    return `<div class="card cta-card">
      <div class="cta-ico">🎯</div>
      <div class="cta-body"><b>Start the 1-year physique plan</b><span>4-day split + weighted abs + 2 runs a week · auto-adjusts load / reps / sets</span></div>
      <button class="btn btn-primary" data-action="train-setup">Start</button>
    </div>`;
  }
  function checkinCard(iso) {
    if (!TR.checkinDue(Store.profile, iso)) return '';
    const l = Store.getLog(iso);
    const weighed = Number(l.weight) > 0, measured = l.body && Number(l.body.waist) > 0;
    return `<div class="card cta-card" data-action="checkin" role="button">
      <div class="cta-ico">📏</div>
      <div class="cta-body"><b>Weekly check-in</b><span>Morning weight${weighed ? ' ✓' : ''} · waist${measured ? ' ✓' : ''} · chest / arm → tells you whether to add or cut calories</span></div>
      <span class="cta-go">${Icons.chev}</span>
    </div>`;
  }
  function phaseCard(iso) {
    const a = TR.weightAvg(logs(), iso);
    const adv = TR.phaseAdvice(Store.profile, a && a.avg, iso);
    if (!adv) return '';
    const label = { cut: 'Cut', recomp: 'Maintenance', 'lean-bulk': 'Lean bulk' }[adv.to];
    return `<div class="card cta-card warn">
      <div class="cta-ico">🔁</div>
      <div class="cta-body"><b>Suggested phase change → ${label}</b><span>${esc(adv.reason)}</span></div>
      <button class="btn" data-action="phase-switch" data-to="${adv.to}">Switch</button>
    </div>`;
  }

  function sessionCard(iso, dp) {
    const sid = dp.key;
    const S = TR.SESSIONS[sid];
    const plan = TR.planSession(sid, { logs: logs(), iso, profile: Store.profile, ready: (sessOf(iso, sid) || {}).ready });
    const sess = sessOf(iso, sid);
    const pr = sessProgress(plan, sess);
    const finished = !!(sess && sess.end);
    const rows = plan.slots.map((sp) => {
      const e = sess && sess.ex && sess.ex[sp.exId];
      const t = tgtOf(sp, e);
      const logged = e && e.sets ? e.sets.length : 0;
      const done = logged >= t.n;
      return `<div class="sx-row ${done ? 'done' : ''}">
        <span class="sx-kind ${KC(sp.rec.kind)}" title="${(TR.KIND[sp.rec.kind] || {}).zh || ''}">${done ? '✓' : kindIco(sp.rec.kind)}</span>
        <span class="sx-name">${sp.ex.zh}${flareTag(sp)}${sp.slot.core && !sp.flare ? ' <span class="sx-tag">Core</span>' : ''}</span>
        <span class="sx-tgt">${tgtText(sp, t)}</span>
      </div>`;
    }).join('') + skippedRows(plan);
    const bi = plan.bi;
    const ups = plan.slots.filter((sp) => sp.rec.kind === 'up' || sp.rec.kind === 'tech').length;
    const btn = finished
      ? `<button class="btn btn-block" data-action="train-start" data-sid="${sid}">✓ Done ${pr.done}/${pr.total} sets · view / edit</button>`
      : `<button class="btn btn-primary btn-block" data-action="train-start" data-sid="${sid}">${pr.done ? `▶ Resume · ${pr.done}/${pr.total} sets` : '▶ Start workout'}</button>`;
    return `<div class="card sess-card" style="--sc:${S.color}">
      <div class="sess-kicker">${plan.flare ? '<b class="flare-tag">Back flare</b> · ' : ''}${dp.override ? 'Swapped · ' : ''}${weekLabel(bi)}</div>
      <div class="sess-title"><h2>${S.zh}</h2><span class="sess-tag">${S.tag}</span></div>
      <div class="sess-sub">${S.focus} · ~${estMin(plan)} min${ups ? ` · <b style="color:var(--good)">${ups} progressing ↑</b>` : ''}</div>
      <div class="sx-list">${rows}</div>
      ${btn}
      <div class="sess-foot"><button class="lnk" data-action="day-swap">Swap workout</button><span class="muted">·</span><button class="lnk" data-action="train-rules">Progression rules</button></div>
    </div>`;
  }

  function cardioCard(iso, dp) {
    const c = dp.cardio;
    const ride = c.mode === 'ride';
    const z = TR.zones(Store.profile, c.mode);
    const log = Store.getLog(iso);
    const a = log.aerobic || {};
    const hr = c.zone === 'tempo' ? `Tempo HR ${z.tempo[0]}–${z.tempo[1]}` : c.zone === 'z5' ? `Interval HR ${z.tempo[1]}+ · ride by power` : `Zone 2 HR ${z.z2[0]}–${z.z2[1]}`;
    const kg = bwAt(iso);
    const fuel = TR.cardioKcal(log, kg, c);
    const done = a.done;
    const pace = a.km > 0 && a.minutes > 0 ? (TR.isRide(a) ? fmtSpeed(a.km / a.minutes * 60) : fmtPace(a.minutes / a.km)) : '';
    const modes = Object.keys(TR.CARDIO_MODES).map((m) =>
      `<button class="seg-b ${c.mode === m ? 'on' : ''}" data-action="cardio-mode" data-m="${m}">${TR.CARDIO_MODES[m].ico} ${TR.CARDIO_MODES[m].zh}</button>`).join('');
    return `<div class="card sess-card" style="--sc:var(--move)">
      <div class="sess-kicker">${c.flare ? '<b class="flare-tag">Back flare</b> · runs paused · ' : ''}${dp.override ? 'Swapped · ' : ''}Cardio today · maintain fitness</div>
      <div class="sess-title"><h2>${c.zh}</h2><span class="sess-tag">${ride ? c.min + ' min' : c.km + ' km'}</span></div>
      <div class="sess-sub">${c.how}</div>
      ${c.flare ? '' : `<div class="seg" style="margin-top:12px">${modes}</div>`}
      <div class="chips" style="margin:12px 0">
        <span class="chip static">❤️ ${hr}</span>
        <span class="chip static">${ride ? `📏 ~${c.km} km` : `⏱ ~${c.min} min`}</span>
        <span class="chip static">🍚 ${CM(c.mode)} day +${fuel} kcal carbs</span>
      </div>
      ${V.RunUI ? V.RunUI.todayRunsHTML(iso) : ''}
      ${V.RideUI ? V.RideUI.todayHTML(iso) : ''}
      ${done && !(log.runs || []).length && !(log.indoor || []).length ? `<button class="btn btn-block" data-action="run-log" style="margin-bottom:10px">✓ ${esc(a.type || 'Cardio')} ${a.km ? a.km + ' km · ' : ''}${a.minutes} min${pace ? ' · ' + pace : ''}${a.avgHR ? ' · ' + a.avgHR + ' bpm' : ''}</button>` : ''}
      ${iso === todayISO() ? (ride && V.RideUI ? `<div class="btn-row">
        <button class="btn btn-primary btn-block" data-action="ride-open">▶ Trainer</button>
        <button class="btn btn-block" data-action="run-start" data-m="ride">Outdoor GPS</button>
        <button class="btn btn-block" data-action="run-log">Manual</button>
      </div>` : `<div class="btn-row">
        <button class="btn btn-primary btn-block" data-action="run-start" data-m="${c.mode}">▶ ${done ? (ride ? 'Ride again' : 'Run again') : 'Start ' + CM(c.mode).toLowerCase()}</button>
        <button class="btn btn-block" data-action="run-log">Log manually</button>
      </div>`) : (!done ? `<button class="btn btn-block" data-action="run-log">Log cardio</button>` : '')}
      <p class="tiny muted" style="margin-top:10px">${c.flare ? 'No running during a back flare: the impact and the lumbar extension in running posture both aggravate symptoms. Once flare mode is off, pick run or ride again.' : ride
        ? 'Sit steady with your torso leaning slightly forward (mild flexion is kind to spinal stenosis); no low aero tuck to chase speed. Set the saddle so the knee stays slightly bent at the bottom of the pedal stroke and the pelvis doesn\'t rock side to side.'
        : `Radiating or sharp pain in your back / leg → tap "${TR.CARDIO_MODES.ride.ico} ${CM('ride')}" above for the equivalent ride (the flexed seated position is easier on spinal stenosis), or walk briskly on an incline.`}</p>
      <div class="sess-foot"><button class="lnk" data-action="day-swap">Swap workout</button></div>
    </div>`;
  }

  function restCard(iso, dp) {
    const a = Store.getLog(iso).aerobic || {};
    return `<div class="card sess-card" style="--sc:var(--sleep)">
      <div class="sess-kicker">${dp.override ? 'Swapped · ' : ''}Today · recovery</div>
      <div class="sess-title"><h2>Rest day</h2><span class="sess-tag">Growth day</span></div>
      <div class="sess-sub">Muscle grows while you recover, not while you train. Today: sleep 7–9 hours and hit your protein; if you want to move, take an easy 30–45 min walk or ride, then do decompression and the massage gun.</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn btn-block" data-action="run-log">${a.done ? `✓ ${esc(a.type || 'Cardio')} ${a.minutes} min` : 'Log cardio manually'}</button>
        <button class="btn btn-block" data-action="day-swap">Train today</button>
      </div>
    </div>`;
  }

  // weekly strip under the rings: strength n/4 · runs + rides n/2 · cardio minutes
  function weekStripHTML(iso) {
    const ws = TR.weekStatus(logs(), iso, Store.profile);
    return `<div class="week-strip">
      <span><b>${ws.strength}</b>/${ws.planStrength} strength</span>
      <span><b>${ws.runs + ws.rides}</b>/${ws.planCardio} run · ride</span>
      <span><b>${ws.cardioMin}</b>/${ws.goalMin} cardio min</span>
    </div>`;
  }

  /* ============================ workout logger ============================ */
  function planFor(W) {
    return TR.planSession(W.sid, { logs: logs(), iso: W.iso, profile: Store.profile, ready: W.ready });
  }
  function firstOpen(W) {
    const sess = sessOf(W.iso, W.sid);
    const k = W.plan.slots.findIndex((sp) => {
      const e = sess && sess.ex && sess.ex[sp.exId];
      return !e || (e.sets || []).length < tgtOf(sp, e).n;
    });
    return k < 0 ? null : k;
  }
  function saveSess(W, mutate) {
    const sess = clone(sessOf(W.iso, W.sid)) || { ex: {} };
    sess.ex = sess.ex || {};
    mutate(sess);
    Store.setLog(W.iso, { train: { [W.sid]: sess } });
    if (!tp().start) setTrain({ start: TR.startOfWeek(W.iso) });   // the program clock starts with the first logged set
  }
  function ensureEntry(W, sess, sp) {
    if (!sess.ex[sp.exId]) {
      const t = tgtOf(sp, null);
      const tech = W.tech[sp.exId] != null ? W.tech[sp.exId] : t.tech;
      sess.ex[sp.exId] = { slot: sp.slot.id, sets: [], n: t.n, p: sp.rec.p, tech, tw: t.w, tr: t.reps, tt: t.t, eff: 'good' };
    }
    if (!sess.start) sess.start = new Date().toISOString();
    sess.blk = W.plan.bi.blk;
    sess.deload = !!W.plan.bi.deload;
    if (W.ready) sess.ready = W.ready;
    return sess.ex[sp.exId];
  }
  // values a set row shows: the logged set, else draft edits over the target (load carries down the rows)
  function rowVals(W, sp, e, t, i) {
    if (e && e.sets && e.sets[i]) return Object.assign({ logged: true }, e.sets[i]);
    const d = (W.drafts[sp.exId] || {})[i] || {};
    const prev = i > 0 ? rowVals(W, sp, e, t, i - 1) : null;
    const w = d.w != null ? d.w : prev ? prev.w : (t.w || 0);
    const reps = t.reps && t.reps.length ? t.reps[Math.min(i, t.reps.length - 1)] : (sp.slot.range ? sp.slot.range[0] : 0);
    return { w, r: d.r != null ? d.r : reps, t: d.t != null ? d.t : (t.t || 30) };
  }

  function openWorkout(sid, iso) {
    const App = UI().App;
    iso = iso || App.viewDate;
    if (App._sound === undefined) App._sound = true;
    const existing = sessOf(iso, sid);
    const W = { sid, iso, ready: (existing && existing.ready) || null, drafts: {}, extra: {}, tech: {}, rest: null, hold: null, iv: null, summary: false, swapK: null };
    W.plan = planFor(W);
    W.open = firstOpen(W);
    UI().openSheet('<div id="wo" class="wo"></div>', (sheet) => {
      W.sheet = sheet;
      const root = $('#wo', sheet);
      root.addEventListener('click', (e) => onClick(W, e));
      root.addEventListener('change', (e) => onChange(W, e));
      V.Native.keepAwake(true);
      W.iv = setInterval(() => tick(W), 200);
      draw(W);
    }, { cls: 'tall' });
    App._sheetCleanup = () => { clearInterval(W.iv); V.Native.keepAwake(false); };
  }

  function draw(W) {
    const root = $('#wo', W.sheet);
    if (!root) return;
    const st = W.sheet.scrollTop;
    root.innerHTML = W.summary ? summaryHTML(W) : mainHTML(W);
    W.sheet.scrollTop = st;
  }

  function mainHTML(W) {
    const S = TR.SESSIONS[W.sid];
    const bi = W.plan.bi;
    const sess = sessOf(W.iso, W.sid);
    const pr = sessProgress(W.plan, sess);
    const sleepH = Store.getLog(W.iso).sleep.hours;
    const readyHint = W.ready === 'red' ? 'Red: one set fewer per move, no load increases; quality first'
      : W.ready === 'yellow' ? 'Yellow: follow the plan, but don\'t grind out the last set'
      : W.ready === 'green' ? 'Green: follow the plan and progress wherever it says to'
      : (sleepH != null && sleepH < 6 ? `Only ${sleepH} h of sleep last night → pick red` : 'Check your WHOOP recovery score; no WHOOP? Go by feel');
    const cards = W.plan.slots.map((sp, k) => exCard(W, sp, k, sess)).join('');
    const ready = [['green', '🟢 Green', '≥67%'], ['yellow', '🟡 Yellow', '34–66%'], ['red', '🔴 Red', '<34%']].map(([v, t, s]) =>
      `<button class="seg-b ${W.ready === v ? 'on' : ''}" data-wo="ready" data-v="${v}">${t}<small>${s}</small></button>`).join('');
    return `
      <div class="wo-top">
        <div class="row-between">
          <div style="min-width:0">
            <div class="sess-kicker">${weekLabel(bi)}${W.iso !== todayISO() ? ' · logging to ' + V.humanDate(W.iso) : ''}</div>
            <h3>${S.zh} · ${S.tag}</h3>
          </div>
          <button class="icon-btn" data-wo="close" aria-label="Close">✕</button>
        </div>
        <div class="wo-prog"><div class="bar sm"><i style="width:${pr.total ? Math.round(pr.done / pr.total * 100) : 0}%;background:${S.color}"></i></div><span>${pr.done}/${pr.total} sets</span></div>
      </div>
      <div class="wo-ready">
        <div class="tiny muted">Today's recovery (WHOOP)</div>
        <div class="seg">${ready}</div>
        <div class="tiny muted" style="margin-top:6px">${readyHint}</div>
      </div>
      ${W.plan.flare ? flareBanner(W.plan) : ''}
      ${cards}
      <button class="btn btn-primary btn-block" data-wo="finish" style="margin-top:16px">${sess && sess.end ? 'Update & finish ✓' : 'Finish workout ✓'}</button>
      <p class="tiny muted" style="text-align:center;margin-top:8px">Tap ✓ after each set to start the rest timer · after each move, rate how it felt: next time's load / reps / sets adjust to it</p>
      ${restBar(W)}`;
  }

  function flareBanner(plan) {
    const swaps = plan.slots.filter((sp) => sp.flare === 'swap').length, bw = plan.slots.filter((sp) => sp.flare === 'bw').length;
    const skip = plan.skipped.map((s) => s.ex.zh).join(', ');
    if (!swaps && !bw && !skip) return '<div class="flare-alert warn" style="margin-top:10px"><b>Back flare:</b> none of the moves today load the spine, so train as usual; stop any move that makes your back hurt more or sends leg numbness further down.</div>';
    return `<div class="flare-alert warn" style="margin-top:10px"><b>Back flare:</b> ${swaps ? `${swaps} move${swaps === 1 ? '' : 's'} swapped for spine-friendly stand-ins` : ''}${bw ? `${swaps ? ', ' : ''}${bw} unloaded` : ''}${skip ? `; skipped today: ${skip}` : ''}. Continue each move only while pain stays ≤ 3/10 and leg symptoms don't spread further down; otherwise stop there.</div>`;
  }
  function exCard(W, sp, k, sess) {
    const e = sess && sess.ex && sess.ex[sp.exId];
    const t = tgtOf(sp, e);
    if (!e && W.tech[sp.exId] != null) t.tech = W.tech[sp.exId];
    const logged = e && e.sets ? e.sets.length : 0;
    const complete = logged >= t.n;
    const open = W.open === k;
    const head = `<div class="wx-head" data-wo="toggle" data-k="${k}">
        <span class="sx-kind ${KC(sp.rec.kind)}">${complete ? '✓' : kindIco(sp.rec.kind)}</span>
        <div class="wx-t"><b>${sp.ex.zh}${sp.swapped ? ' <span class="sx-tag">Swapped</span>' : ''}${flareTag(sp)}</b><span>${tgtText(sp, t)}</span></div>
        <span class="wx-count">${logged}/${t.n}</span>
      </div>`;
    if (!open) return `<div class="wx ${complete ? 'done' : ''}">${head}</div>`;
    const ex = sp.ex;
    const rows = Math.max(t.n, logged) + (W.extra[sp.exId] || 0);
    let rowsHTML = '';
    for (let i = 0; i < rows; i++) rowsHTML += setRow(W, sp, k, e, t, i);
    const last = sp.hist[0];
    const lastLine = last ? `Last ${last.date.slice(5).replace('-', '/')}${last.deload ? ' (deload)' : ''}: ${setsText(ex, last.sets)}${techLabel(ex, last.tech) ? ' · ' + techLabel(ex, last.tech) : ''} · ${TR.EFFORT[last.eff] || 'Just right'}` : '';
    const ladder = ex.mode === 'reps' || ex.ladder ? TR.ladderOf(ex) : null;
    const techChip = ladder ? `<button class="tech-chip" data-wo="tech" data-k="${k}">Technique: ${ladder[t.tech] || ladder[0]} <span>⟳</span></button>` : '';
    const eff = logged ? `<div class="eff-wrap"><div class="tiny muted">How did this move feel? (sets next time's targets)</div><div class="eff">${[
      ['easy', '😌 Easy', '3+ reps left'], ['good', '💪 Just right', '1–2 reps left'], ['hard', '🥵 To failure', 'Nothing left']].map(([v, a, b]) =>
      `<button class="${(e.eff || 'good') === v ? 'on' : ''}" data-wo="eff" data-k="${k}" data-v="${v}"><b>${a}</b><small>${ex.mode === 'time' && v !== 'good' ? (v === 'easy' ? 'Could hold longer' : 'Hit the limit') : b}</small></button>`).join('')}</div></div>` : '';
    // while flaring, a stand-in stays put and the swap list only offers moves that don't load the spine
    const alts = sp.flare === 'swap' ? [] : [sp.slot.id].concat(TR.EX[sp.slot.id].alts || []).filter((id) => TR.EX[id] && (!W.plan.flare || !TR.flareBlocked(TR.EX[id])));
    const swapList = W.swapK === k ? `<div class="swap-list">${alts.map((id) =>
      `<button class="chip ${id === sp.exId ? 'on' : ''}" data-wo="swap-to" data-k="${k}" data-id="${id}">${TR.EX[id].zh}${id === sp.slot.id ? ' (planned)' : ''}</button>`).join('')}</div>` : '';
    return `<div class="wx open ${complete ? 'done' : ''}">${head}
      <div class="wx-body">
        <div class="wx-note">💡 ${esc(sp.rec.note)}${sp.rec.setNote ? ` · <b>${esc(sp.rec.setNote)}</b>` : ''}</div>
        ${lastLine ? `<div class="wx-last">${lastLine}</div>` : ''}
        ${techChip}
        <div class="set-rows">${rowsHTML}</div>
        <div class="wx-actions">
          <button class="lnk" data-wo="add-set" data-k="${k}">+ Add set</button>
          ${alts.length > 1 && !logged ? `<button class="lnk" data-wo="swap" data-k="${k}">⇄ Swap move</button>` : ''}
        </div>
        ${swapList}
        ${eff}
        ${sp.flare ? `<div class="wx-flare">Back flare: ${sp.flare === 'swap' ? `stands in for "${sp.from.zh}"` : 'unloaded'}, because the original involves ${esc(sp.why)}</div>` : ''}
        <div class="wx-cue">${esc(ex.cue)}</div>
      </div>
    </div>`;
  }

  function numCtl(f, k, i, val, label, disabled) {
    return `<div class="num ${disabled ? 'off' : ''}">
      <button type="button" data-wo="step" data-f="${f}" data-k="${k}" data-i="${i}" data-d="-1" aria-label="Decrease">−</button>
      <input type="number" inputmode="decimal" data-f="${f}" data-k="${k}" data-i="${i}" value="${val}" aria-label="${label}">
      <small>${label}</small>
      <button type="button" data-wo="step" data-f="${f}" data-k="${k}" data-i="${i}" data-d="1" aria-label="Increase">+</button>
    </div>`;
  }
  function loadLabel(ex) {
    const u = unit();
    return ex.load === 'belt' || ex.load === 'pack' ? '+' + u : ex.load === 'db2' ? u + '×2' : u;
  }
  function setRow(W, sp, k, e, t, i) {
    const ex = sp.ex;
    const v = rowVals(W, sp, e, t, i);
    const side = ex.alt ? `<small>${ex.alt[i % ex.alt.length]}</small>` : '';
    const loadable = ex.load !== 'bw' && sp.flare !== 'bw';
    const wCtl = loadable ? numCtl('w', k, i, TR.dispW(v.w, unit()), loadLabel(ex)) : '';
    if (ex.mode === 'time') {
      const running = W.hold && W.hold.k === k && W.hold.i === i;
      const btn = v.logged ? `<button class="set-ok on" data-wo="set" data-k="${k}" data-i="${i}" aria-label="Undo">✓</button>`
        : `<button class="set-go ${running ? 'run' : ''}" data-wo="hold" data-k="${k}" data-i="${i}">${running ? `<span id="wo-hold">${fmtClock((W.hold.end - performance.now()) / 1000)}</span>` : '▶'}</button>`;
      return `<div class="set-row ${v.logged ? 'logged' : ''} ${running ? 'running' : ''}"><span class="set-no">${i + 1}${side}</span>${wCtl}${numCtl('t', k, i, v.t, 'sec')}${btn}</div>`;
    }
    return `<div class="set-row ${v.logged ? 'logged' : ''}"><span class="set-no">${i + 1}${side}</span>${wCtl}${numCtl('r', k, i, v.r, ex.side ? 'reps/side' : 'reps')}
      <button class="set-ok ${v.logged ? 'on' : ''}" data-wo="set" data-k="${k}" data-i="${i}" aria-label="${v.logged ? 'Undo this set' : 'Complete this set'}">✓</button></div>`;
  }
  function restBar(W) {
    if (!W.rest) return '<div class="wo-rest" id="wo-rest" hidden></div>';
    const left = Math.max(0, (W.rest.end - performance.now()) / 1000);
    return `<div class="wo-rest" id="wo-rest">
      <div class="rest-main"><div class="tiny muted">Rest · ${esc(W.rest.label)}</div>
        <div class="rest-row"><span class="rt" id="wo-rt">${fmtClock(left)}</span>
        <div class="bar sm" style="flex:1"><i id="wo-rb" style="width:${Math.round((1 - left / W.rest.total) * 100)}%;background:var(--accent)"></i></div></div></div>
      <button class="btn" data-wo="rest-add">+30s</button>
      <button class="btn btn-primary" data-wo="rest-skip">Skip</button>
    </div>`;
  }

  function startRest(W, k) {
    const sp = W.plan.slots[k];
    const sess = sessOf(W.iso, W.sid);
    const e = sess && sess.ex && sess.ex[sp.exId];
    const t = tgtOf(sp, e);
    const logged = e && e.sets ? e.sets.length : 0;
    let label;
    if (logged < t.n) label = `Next: ${sp.ex.zh}, set ${logged + 1}`;
    else {
      const next = W.plan.slots.findIndex((x, j) => { const ee = sess && sess.ex && sess.ex[x.exId]; return j !== k && (!ee || (ee.sets || []).length < tgtOf(x, ee).n); });
      if (next < 0) { W.rest = null; return; }   // that was the last set of the session
      label = `Up next: ${W.plan.slots[next].ex.zh}`;
    }
    W.rest = { end: performance.now() + sp.slot.rest * 1000, total: sp.slot.rest, label, lastSec: null };
  }

  function tick(W) {
    const now = performance.now();
    if (W.hold) {
      const left = W.hold.end - now;
      const sec = Math.max(0, Math.ceil(left / 1000));
      if (sec !== W.hold.lastSec) {
        W.hold.lastSec = sec;
        const el = $('#wo-hold', W.sheet);
        if (el) el.textContent = fmtClock(sec);
        if (sec >= 1 && sec <= 5) UI().ktTick();
      }
      if (left <= 0) finishHold(W, W.hold.dur);
    }
    if (W.rest) {
      const left = W.rest.end - now;
      const sec = Math.max(0, Math.ceil(left / 1000));
      if (sec !== W.rest.lastSec) {
        W.rest.lastSec = sec;
        const rt = $('#wo-rt', W.sheet), rb = $('#wo-rb', W.sheet);
        if (rt) rt.textContent = fmtClock(sec);
        if (rb) rb.style.width = Math.round((1 - left / 1000 / W.rest.total) * 100) + '%';
        if (sec >= 1 && sec <= 3) UI().ktTick();
      }
      if (left <= 0) {
        W.rest = null;
        UI().ktStart(); UI().ktVibrate('contract');
        UI().toast('Rest over · next set 💪');
        draw(W);
      }
    }
  }

  function logSet(W, k, i) {
    const sp = W.plan.slots[k];
    const sess0 = sessOf(W.iso, W.sid);
    const e0 = sess0 && sess0.ex && sess0.ex[sp.exId];
    const t = tgtOf(sp, e0);
    if (!e0 && W.tech[sp.exId] != null) t.tech = W.tech[sp.exId];
    const v = rowVals(W, sp, e0, t, i);
    const loggedN = e0 && e0.sets ? e0.sets.length : 0;
    if (i < loggedN - 1) { UI().toast('Only the last set can be undone · edit the numbers directly', 'warn'); return; }
    const undo = i === loggedN - 1;
    saveSess(W, (s) => {
      const e = ensureEntry(W, s, sp);
      if (undo) { e.sets.pop(); return; }
      const w = sp.ex.load === 'bw' ? 0 : r3(v.w || 0);
      e.sets.push(sp.ex.mode === 'time' ? { w, t: Math.max(1, Math.round(v.t)) } : { w, r: Math.max(0, Math.round(v.r)) });
    });
    UI().haptic(undo ? 8 : [10, 30]);
    if (!undo) { startRest(W, k); UI().unlockAudio(); }
    draw(W);
  }

  function startHold(W, k, i) {
    UI().unlockAudio();
    const sp = W.plan.slots[k];
    const sess = sessOf(W.iso, W.sid);
    const e = sess && sess.ex && sess.ex[sp.exId];
    const v = rowVals(W, sp, e, tgtOf(sp, e), i);
    W.rest = null;
    W.hold = { k, i, dur: v.t, start: performance.now(), end: performance.now() + v.t * 1000, lastSec: null };
    UI().ktStart(); UI().ktVibrate('contract');
    draw(W);
  }
  function finishHold(W, secs) {
    const h = W.hold;
    W.hold = null;
    if (!h) return;
    const sp = W.plan.slots[h.k];
    W.drafts[sp.exId] = W.drafts[sp.exId] || {};
    W.drafts[sp.exId][h.i] = Object.assign({}, W.drafts[sp.exId][h.i], { t: Math.round(secs) });
    UI().ktBeep('done'); UI().ktVibrate('done');
    logSet(W, h.k, h.i);
  }

  function onClick(W, ev) {
    const b = ev.target.closest('[data-wo]');
    if (!b) return;
    const act = b.dataset.wo;
    const k = b.dataset.k != null ? Number(b.dataset.k) : null;
    const i = b.dataset.i != null ? Number(b.dataset.i) : null;
    const sp = k != null ? W.plan.slots[k] : null;
    switch (act) {
      case 'close': UI().closeSheet(); break;
      case 'toggle': W.open = W.open === k ? null : k; W.swapK = null; UI().haptic(); draw(W); break;
      case 'ready':
        W.ready = W.ready === b.dataset.v ? null : b.dataset.v;
        if (sessOf(W.iso, W.sid)) saveSess(W, (s) => { s.ready = W.ready; });
        W.plan = planFor(W);
        UI().haptic(); draw(W);
        break;
      case 'step': {
        const f = b.dataset.f, d = Number(b.dataset.d);
        const step = f === 'w' ? TR.stepIn(sp.ex.load, unit()) : f === 't' ? 5 : 1;
        const sess = sessOf(W.iso, W.sid);
        const e = sess && sess.ex && sess.ex[sp.exId];
        const cur = rowVals(W, sp, e, tgtOf(sp, e), i);
        const disp = f === 'w' ? TR.dispW(cur.w, unit()) : cur[f];
        setVal(W, k, i, f, Math.max(0, disp + d * step));
        UI().haptic();
        break;
      }
      case 'set': logSet(W, k, i); break;
      case 'hold':
        if (W.hold && W.hold.k === k && W.hold.i === i) {
          const secs = (performance.now() - W.hold.start) / 1000;
          if (secs >= 5) finishHold(W, secs); else { W.hold = null; draw(W); }
        } else startHold(W, k, i);
        break;
      case 'add-set': W.extra[sp.exId] = (W.extra[sp.exId] || 0) + 1; UI().haptic(); draw(W); break;
      case 'tech': {
        const ladder = TR.ladderOf(sp.ex);
        const sess = sessOf(W.iso, W.sid);
        const e = sess && sess.ex && sess.ex[sp.exId];
        const cur = e ? (e.tech || 0) : (W.tech[sp.exId] != null ? W.tech[sp.exId] : sp.rec.tech);
        const nx = (cur + 1) % ladder.length;
        if (e) saveSess(W, (s) => { s.ex[sp.exId].tech = nx; });
        else W.tech[sp.exId] = nx;
        UI().haptic(); draw(W);
        break;
      }
      case 'eff': {
        saveSess(W, (s) => { const e = ensureEntry(W, s, sp); e.eff = b.dataset.v; });
        const sess = sessOf(W.iso, W.sid);
        const e = sess.ex[sp.exId];
        if ((e.sets || []).length >= tgtOf(sp, e).n) { const nx = firstOpen(W); if (nx != null) W.open = nx; }
        UI().haptic(); draw(W);
        break;
      }
      case 'swap': W.swapK = W.swapK === k ? null : k; draw(W); break;
      case 'swap-to': {
        const id = b.dataset.id;
        const swaps = Object.assign({}, tp().swaps);
        const key = W.sid + '.' + sp.slot.id;
        if (id === sp.slot.id) delete swaps[key]; else swaps[key] = id;
        setTrain({ swaps });
        W.swapK = null; W.plan = planFor(W);
        UI().toast('Swapped · this slot uses "' + TR.EX[id].zh + '" from now on');
        draw(W);
        break;
      }
      case 'rest-add': if (W.rest) { W.rest.end += 30000; W.rest.total += 30; W.rest.lastSec = null; } break;
      case 'rest-skip': W.rest = null; draw(W); break;
      case 'finish': {
        const sess = sessOf(W.iso, W.sid);
        if (!sess || !sessProgress(W.plan, sess).done) { UI().toast('No sets logged yet', 'warn'); break; }
        saveSess(W, (s) => { s.end = new Date().toISOString(); });
        Store.setLog(W.iso, { strength: { done: true } });
        W.rest = null; W.hold = null; W.summary = true;
        UI().ktBeep('done'); UI().ktVibrate('done');
        W.sheet.scrollTop = 0;
        draw(W);
        break;
      }
      case 'back': W.summary = false; draw(W); break;
    }
  }
  // quiet = typed into an input: keep the DOM (a redraw here would swallow the ✓ tap that blurred it)
  function setVal(W, k, i, f, disp, quiet) {
    const sp = W.plan.slots[k];
    const val = f === 'w' ? r3(TR.toKg(disp, unit())) : Math.round(disp);
    const sess = sessOf(W.iso, W.sid);
    const e = sess && sess.ex && sess.ex[sp.exId];
    if (e && e.sets && e.sets[i]) {
      saveSess(W, (s) => { s.ex[sp.exId].sets[i][f] = val; });
    } else {
      const d = W.drafts[sp.exId] = W.drafts[sp.exId] || {};
      d[i] = Object.assign({}, d[i], { [f]: val });
      // a new load applies to the remaining sets too
      if (f === 'w') Object.keys(d).forEach((j) => { if (Number(j) > i && d[j]) delete d[j].w; });
    }
    if (!quiet) { draw(W); return; }
    if (f === 'w') {
      W.sheet.querySelectorAll(`input[data-f="w"][data-k="${k}"]`).forEach((el) => {
        if (Number(el.dataset.i) > i && !el.closest('.set-row.logged')) el.value = TR.dispW(val, unit());
      });
    }
  }
  function onChange(W, ev) {
    const inp = ev.target.closest('input[data-f]');
    if (!inp) return;
    const v = Number(inp.value);
    if (!Number.isFinite(v) || v < 0) { draw(W); return; }
    setVal(W, Number(inp.dataset.k), Number(inp.dataset.i), inp.dataset.f, v, true);
  }

  function summaryHTML(W) {
    const S = TR.SESSIONS[W.sid];
    const sess = sessOf(W.iso, W.sid) || { ex: {} };
    const pr = sessProgress(W.plan, sess);
    const mins = sess.start && sess.end ? Math.max(1, Math.round((Date.parse(sess.end) - Date.parse(sess.start)) / 60000)) : null;
    // what the engine will ask for next time, now that today counts as history
    const next = TR.planSession(W.sid, { logs: logs(), iso: TR.addDays(W.iso, 1), profile: Store.profile });
    const rows = next.slots.map((sp) => `<div class="sx-row">
        <span class="sx-kind ${KC(sp.rec.kind)}">${kindIco(sp.rec.kind)}</span>
        <span class="sx-name">${sp.ex.zh}</span>
        <span class="sx-tgt">${tgtText(sp, tgtOf(sp, null))}</span>
      </div><div class="sx-why">${esc(sp.rec.note)}${sp.rec.setNote ? ' · ' + esc(sp.rec.setNote) : ''}</div>`).join('');
    return `
      <div class="wo-sum">
        <div class="sum-badge">🎉</div>
        <h3>${S.zh} done</h3>
        <div class="sheet-sub">${pr.done}/${pr.total} sets${mins ? ` · ${mins} min` : ''} · ${TR.weekStatus(logs(), W.iso, Store.profile).strength}/4 strength sessions this week</div>
      </div>
      <div class="section-label" style="margin-top:6px">Next time (auto-calculated)</div>
      <div class="card" style="padding:6px 14px">${rows}</div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn btn-block" data-wo="back">Back to edit</button>
        <button class="btn btn-primary btn-block" data-wo="close">Done</button>
      </div>`;
  }

  /* ============================ other sheets ============================ */
  function fmtPace(minPerKm) { const s = Math.round(minPerKm * 60); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '/km'; }
  function fmtSpeed(kmh) { return kmh.toFixed(1) + ' km/h'; }
  const CM = (mode) => TR.CARDIO_MODES[mode].zh;

  function openRunLog(iso) {
    iso = iso || UI().App.viewDate;
    const log = Store.getLog(iso);
    const a = log.aerobic || {};
    const dp = TR.dayPlan(iso, Store.profile, log);
    const c = dp.type === 'cardio' ? dp.cardio : null;
    const z = TR.zones(Store.profile, c ? c.mode : 'run');
    // saved as log.aerobic.type; training.js isRun / isRide match /run/i and /ride|bike|cycl/i
    const TYPES = ['Run', 'Ride', 'Walk', 'Elliptical', 'Swim', 'Other'];
    const MODE_TYPE = { run: 'Run', ride: 'Ride' };
    const KINDS = [['easy', 'Easy'], ['long', 'Long'], ['tempo', 'Tempo'], ['intervals', 'Intervals']];
    // recorded sessions: GPS runs / rides + smart-trainer rides; with any, this sheet edits only the manual part
    const gpsRuns = (log.runs || []).concat(log.indoor || []);
    const a0 = gpsRuns.length ? (log.aerobicManual || {}) : a;
    const tmp = { type: a0.type && TYPES.includes(a0.type) ? a0.type : (c ? MODE_TYPE[c.mode] || 'Run' : 'Ride'), kind: a0.kind || (c ? c.kind : 'easy') };
    UI().openSheet(`
      <h3>${gpsRuns.length ? 'Add manual cardio' : 'Log cardio'}</h3>
      <div class="sheet-sub">${V.humanDate(iso)}${c ? ` · Plan: ${c.zh} ${c.mode === 'ride' ? c.min + ' min' : c.km + ' km'}` : ''} · Zone 2 ${z.z2[0]}–${z.z2[1]} bpm · Tempo ${z.tempo[0]}–${z.tempo[1]} bpm</div>
      ${iso === todayISO() && V.RunUI ? '<button class="btn btn-primary btn-block" data-action="run-start" style="margin-bottom:16px">▶ Record with GPS (route · pace · splits)</button>' : ''}
      ${gpsRuns.length ? `<p class="tiny muted" style="margin:-6px 0 14px">${gpsRuns.length} session${gpsRuns.length === 1 ? '' : 's'} already recorded today (GPS / trainer). Log only what wasn't recorded here (e.g. a separate ride); it gets added to the total.</p>` : ''}
      <div class="field"><label>Type</label><div class="chips" id="r-type">${TYPES.map((t) => `<button type="button" class="chip ${tmp.type === t ? 'on' : ''}" data-t="${t}">${t}</button>`).join('')}</div></div>
      <div class="field"><label>Intensity</label><div class="seg" id="r-kind">${KINDS.map(([v, t]) => `<button type="button" class="seg-b ${tmp.kind === v ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}</div></div>
      <div class="field-row">
        <div class="field"><label>Distance km</label><input type="number" inputmode="decimal" step="0.1" id="r-km" value="${a0.km || (c && !a0.done && !gpsRuns.length ? c.km : '') || ''}" placeholder="e.g. 6"></div>
        <div class="field"><label>Duration min</label><input type="number" inputmode="numeric" id="r-min" value="${a0.minutes || (c && !a0.done && !gpsRuns.length ? c.min : '') || ''}" placeholder="e.g. 36"></div>
      </div>
      <div class="field"><label>Avg HR bpm</label><input type="number" inputmode="numeric" id="r-hr" value="${a0.avgHR || ''}" placeholder="Average HR from your watch / WHOOP"></div>
      <p class="tiny muted" id="r-pace" style="margin:-6px 0 14px"></p>
      <div class="btn-row">
        ${a0.done ? '<button class="btn btn-block btn-danger" id="r-clear">Clear</button>' : '<button class="btn btn-block" data-action="close">Cancel</button>'}
        <button class="btn btn-primary btn-block" id="r-save">Save ✓</button>
      </div>`, (sheet) => {
      const paceEl = $('#r-pace', sheet);
      const upd = () => {
        const km = Number($('#r-km', sheet).value), min = Number($('#r-min', sheet).value);
        paceEl.textContent = !(km > 0 && min > 0) ? '' : /run|walk/i.test(tmp.type) ? `Pace ${fmtPace(min / km)}` : /ride|bike|cycl/i.test(tmp.type) ? `Avg speed ${fmtSpeed(km / min * 60)}` : '';
      };
      upd();
      ['#r-km', '#r-min'].forEach((s) => $(s, sheet).addEventListener('input', upd));
      sheet.querySelectorAll('#r-type .chip').forEach((b) => b.addEventListener('click', () => {
        tmp.type = b.dataset.t; sheet.querySelectorAll('#r-type .chip').forEach((x) => x.classList.toggle('on', x === b)); upd(); UI().haptic();
      }));
      sheet.querySelectorAll('#r-kind .seg-b').forEach((b) => b.addEventListener('click', () => {
        tmp.kind = b.dataset.v; sheet.querySelectorAll('#r-kind .seg-b').forEach((x) => x.classList.toggle('on', x === b)); UI().haptic();
      }));
      const clr = $('#r-clear', sheet);
      const put = (manual) => {
        if (gpsRuns.length) Store.setLog(iso, { aerobicManual: manual, aerobic: V.RunUI.rollup(gpsRuns, manual) });
        else Store.setLog(iso, { aerobic: manual || { done: false, minutes: 0, km: null, avgHR: null, type: '', kind: '' } });
      };
      if (clr) clr.addEventListener('click', () => { put(null); UI().closeSheet(); UI().toast('Cleared'); });
      $('#r-save', sheet).addEventListener('click', () => {
        const min = Number($('#r-min', sheet).value) || 0;
        const km = Number($('#r-km', sheet).value) || null;
        const hr = Number($('#r-hr', sheet).value) || null;
        put(min > 0 ? { done: true, minutes: min, km, avgHR: hr, type: tmp.type, kind: tmp.kind } : null);
        UI().closeSheet();
        UI().toast(`Logged: ${tmp.type} ${km ? km + ' km · ' : ''}${min} min`);
        const zt = TR.zones(Store.profile, /ride|bike|cycl/i.test(tmp.type) ? 'ride' : 'run');
        if (hr && (tmp.kind === 'easy' || tmp.kind === 'long') && hr > zt.z2[1] + 5) setTimeout(() => UI().toast(`Easy ${/ride|bike|cycl/i.test(tmp.type) ? 'ride' : 'run'} HR ${hr} is high (Zone 2 cap ${zt.z2[1]}) → slow down next time`, 'warn'), 400);
      });
    });
  }

  function openCheckin(iso) {
    iso = iso || todayISO();
    const log = Store.getLog(iso);
    const b = log.body || {};
    const p = Store.profile;
    const fld = (id, label, val, ph, hint) => `<div class="field"><label>${label}</label><input type="number" inputmode="decimal" step="0.1" id="${id}" value="${val != null && val !== '' ? val : ''}" placeholder="${ph}">${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
    UI().openSheet(`
      <h3>Weekly check-in</h3>
      <div class="sheet-sub">Same day each week, after waking and using the bathroom, before eating. The app uses your 7-day average weight + measurements to decide whether to add or cut calories next week.</div>
      <div class="field-row">
        ${fld('c-w', 'Morning weight kg', log.weight, Store.latestWeight() || 75)}
        ${fld('c-waist', 'Waist cm', b.waist, 'At the navel', '')}
      </div>
      <div class="field-row">
        ${fld('c-chest', 'Chest cm', b.chest, 'At nipple line')}
        ${fld('c-arm', 'Arm cm', b.arm, 'Widest point')}
      </div>
      <p class="tiny muted" style="margin:-4px 0 14px">Waist: at navel height, at the end of a normal exhale. Arm: measure the same way every time (relaxed, or flexed at the top of a curl).</p>
      <button class="btn btn-primary btn-block" id="c-go">Save & analyze</button>
      <div id="c-out"></div>`, (sheet) => {
      $('#c-go', sheet).addEventListener('click', () => {
        const num = (id) => { const v = Number($(id, sheet).value); return v > 0 ? v : null; };
        const w = num('#c-w');
        const body = {};
        [['waist', '#c-waist'], ['chest', '#c-chest'], ['arm', '#c-arm']].forEach(([k, id]) => { const v = num(id); if (v) body[k] = v; });
        const patch = {};
        if (w) patch.weight = w;
        if (Object.keys(body).length) patch.body = body;
        if (Object.keys(patch).length) Store.setLog(iso, patch);
        const res = TR.checkin(logs(), Store.profile, iso);
        const dl = (m) => (m && m.d != null ? `${m.d > 0 ? '+' : ''}${m.d} cm / 2 wk` : m ? 'First entry' : '—');
        const cur = Number(p.kcalAdjust) || 0;
        const a = TR.weightAvg(logs(), iso);
        const adv = TR.phaseAdvice(Store.profile, a && a.avg, iso);
        $('#c-out', sheet).innerHTML = `
          <div class="ci-res ${res.delta > 0 ? 'up' : res.delta < 0 ? 'down' : ''}">
            <div class="ci-big">${res.status === 'need-data' ? 'Not enough data' : res.delta ? (res.delta > 0 ? '+' : '−') + Math.abs(res.delta) + ' kcal / day' : 'No change ✓'}</div>
            <div class="ci-why">${esc(res.reason)}</div>
          </div>
          <div class="statgrid" style="margin-top:12px">
            <div class="stat"><div class="n" style="font-size:18px">${res.avg != null ? res.avg : '—'}</div><div class="l">7-day avg kg</div></div>
            <div class="stat"><div class="n" style="font-size:18px">${res.r1 != null ? TR.fmtRate(res.r1) : '—'}</div><div class="l">Weekly change</div></div>
            <div class="stat"><div class="n" style="font-size:18px">${res.waist && res.waist.d != null ? (res.waist.d > 0 ? '+' : '') + res.waist.d + ' cm' : res.waist ? res.waist.now : '—'}</div><div class="l">Waist · 2 wk</div></div>
          </div>
          <p class="tiny muted" style="margin-top:10px">Chest ${dl(res.chest)} · Arm ${dl(res.arm)} · current calorie adjustment ${cur > 0 ? '+' : ''}${cur} kcal · target (${TR.PHASE[res.goal].zh}) ${TR.fmtRate(res.band[0])} to ${TR.fmtRate(res.band[1])}/wk</p>
          ${adv ? `<div class="callout warn" style="margin-top:12px"><span>${Icons.info}</span><div>${esc(adv.reason)}</div></div>` : ''}
          <div class="btn-row" style="margin-top:14px">
            ${res.delta ? `<button class="btn btn-block" id="c-skip">Skip this week</button><button class="btn btn-primary btn-block" id="c-accept">Apply ${res.delta > 0 ? '+' : '−'}${Math.abs(res.delta)} kcal</button>`
              : `<button class="btn btn-primary btn-block" id="c-accept">OK ✓</button>`}
          </div>`;
        const done = (delta) => {
          const list = (tp().checkins || []).slice(-25);
          list.push({ date: iso, avg: res.avg, r1: res.r1, waist: res.waist ? res.waist.now : null, delta, status: res.status });
          setTrain({ checkins: list });
          if (delta) Store.setProfile({ kcalAdjust: cur + delta });
          UI().closeSheet();
          UI().toast(delta ? `Calorie target adjusted ${delta > 0 ? '+' : '−'}${Math.abs(delta)} kcal · see Nutrition` : 'Weekly check-in saved');
        };
        $('#c-accept', sheet).addEventListener('click', () => done(res.status === 'need-data' ? 0 : res.delta));
        const sk = $('#c-skip', sheet);
        if (sk) sk.addEventListener('click', () => done(0));
      });
    });
  }

  function segHTML(id, opts, cur) {
    return `<div class="seg" id="${id}">${opts.map(([v, t]) => `<button type="button" class="seg-b ${String(cur) === String(v) ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}</div>`;
  }
  function wireSeg(sheet, id, onPick) {
    sheet.querySelectorAll('#' + id + ' .seg-b').forEach((b) => b.addEventListener('click', () => {
      sheet.querySelectorAll('#' + id + ' .seg-b').forEach((x) => x.classList.toggle('on', x === b));
      onPick(b.dataset.v); UI().haptic();
    }));
  }

  function openSetup() {
    const p = Store.profile, t = tp();
    const today = todayISO();
    const thisMon = TR.startOfWeek(today), nextMon = TR.addDays(thisMon, 7);
    const st = { unit: t.unit || 'lb', start: thisMon, belt: !!t.belt };
    UI().openSheet(`
      <h3>1-year physique plan · setup</h3>
      <div class="sheet-sub">A lean bulk for 9–10 months (+0.5–0.7 kg a month), then a 2–3 month cut to reveal your abs. You can change all of this later under Plan → ⚙️.</div>
      <div class="field-row">
        <div class="field"><label>Height cm</label><input id="s-h" type="number" inputmode="decimal" value="${p.heightCm || 175}"></div>
        <div class="field"><label>Age</label><input id="s-age" type="number" inputmode="numeric" value="${p.age || 30}"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Current weight kg</label><input id="s-w" type="number" inputmode="decimal" step="0.1" value="${Store.latestWeight() || 75}"></div>
        <div class="field"><label>1-year goal kg</label><input id="s-gw" type="number" inputmode="decimal" step="0.5" value="${p.goalWeight || 80}"></div>
      </div>
      <div class="field"><label>Waist cm (optional, at the navel)</label><input id="s-waist" type="number" inputmode="decimal" step="0.1" placeholder="Keeps the bulk off your belly"></div>
      <div class="field"><label>Weight unit</label>${segHTML('s-unit', [['lb', 'lb'], ['kg', 'kg']], st.unit)}</div>
      <div class="field-row">
        <div class="field"><label>Heaviest dumbbell (each)</label><input id="s-db" type="number" inputmode="decimal" value="${TR.dispW(t.dbMax != null ? t.dbMax : TR.lb(20), st.unit)}"></div>
        <div class="field"><label>Resting HR (WHOOP)</label><input id="s-rhr" type="number" inputmode="numeric" value="${t.restHR || 60}"></div>
      </div>
      <div class="row-between" style="margin-bottom:16px"><div><b style="font-size:14px">Dip belt</b><div class="tiny muted">No belt? You can still start: hold a dumbbell between your feet for weighted pull-ups / dips</div></div><div class="switch ${st.belt ? 'on' : ''}" id="s-belt"></div></div>
      <div class="field"><label>Start week</label>${segHTML('s-start', [[thisMon, 'This week'], [nextMon, 'Next Monday']], st.start)}</div>
      <button class="btn btn-primary btn-block" id="s-go">Start plan ✓</button>`, (sheet) => {
      wireSeg(sheet, 's-unit', (v) => {
        const cur = Number($('#s-db', sheet).value) || 0;
        $('#s-db', sheet).value = TR.dispW(TR.toKg(cur, st.unit), v);
        st.unit = v;
      });
      wireSeg(sheet, 's-start', (v) => { st.start = v; });
      const belt = $('#s-belt', sheet);
      belt.addEventListener('click', () => { st.belt = !st.belt; belt.classList.toggle('on', st.belt); UI().haptic(); });
      $('#s-go', sheet).addEventListener('click', () => {
        const n = (id) => Number($(id, sheet).value) || null;
        const w = n('#s-w');
        Store.setProfile({
          heightCm: n('#s-h') || p.heightCm, age: n('#s-age') || p.age, goalWeight: n('#s-gw') || p.goalWeight,
          weightKg: w || p.weightKg, startWeight: p.startWeight == null ? w : p.startWeight, nutritionGoal: 'lean-bulk',
          // lifting-day maintenance; runs / rides are added per day on top (nutritionTargets), so no double count
          activityFactor: 15, kcalAdjust: 0,
          train: Object.assign({}, tp(), {
            setup: true, start: st.start, phaseStart: st.start, unit: st.unit, belt: st.belt,
            checkins: [{ date: today, avg: w, delta: 0, status: 'baseline' }],   // setup is the baseline check-in
            dbMax: r3(TR.toKg(n('#s-db') || 20, st.unit)), restHR: n('#s-rhr'),
          }),
        });
        const patch = {};
        if (w) patch.weight = w;
        if (n('#s-waist')) patch.body = { waist: n('#s-waist') };
        if (Object.keys(patch).length) Store.setLog(today, patch);
        UI().closeSheet();
        UI().toast('Plan started · just follow the workout on Today each day');
      });
    });
  }

  function openSettings() {
    const t = tp(), p = Store.profile;
    const st = { unit: t.unit || 'lb', belt: !!t.belt, mode: t.cardioMode === 'ride' ? 'ride' : 'run' };
    const bi = TR.blockInfo(todayISO(), t);
    // only swaps that still apply (a session rewrite leaves old keys, and keys to retired moves, behind)
    const swaps = Object.keys(t.swaps || {}).filter((k) => { const [sid, id] = k.split('.'); const to = TR.EX[t.swaps[k]]; return to && !to.retired && TR.SESSIONS[sid] && TR.SESSIONS[sid].slots.some((s) => s.id === id); });
    UI().openSheet(`
      <h3>Training settings</h3>
      <div class="sheet-sub">Your equipment limits decide when progression switches from "add load" to "harder technique". Heart rate sets your run / ride zones.</div>
      <div class="field"><label>Weight unit</label>${segHTML('t-unit', [['lb', 'lb'], ['kg', 'kg']], st.unit)}</div>
      <div class="field"><label>Default cardio</label>${segHTML('t-mode', Object.keys(TR.CARDIO_MODES).map((m) => [m, TR.CARDIO_MODES[m].ico + ' ' + CM(m)]), st.mode)}<div class="hint">You can still switch on each day's cardio card; during a phase when your back is acting up, default to riding</div></div>
      <div class="field-row">
        <div class="field"><label>Heaviest dumbbell (each)</label><input id="t-db" type="number" inputmode="decimal" value="${TR.dispW(t.dbMax != null ? t.dbMax : TR.lb(20), st.unit)}"></div>
        <div class="field"><label>Other hangable load (total)</label><input id="t-extra" type="number" inputmode="decimal" value="${TR.dispW(t.extraLoad || 0, st.unit)}"><div class="hint">Plates / kettlebells</div></div>
      </div>
      <div class="row-between" style="margin-bottom:16px"><div><b style="font-size:14px">Dip belt</b><div class="tiny muted">Lets you hang more than two dumbbells on pull-ups / dips</div></div><div class="switch ${st.belt ? 'on' : ''}" id="t-belt"></div></div>
      <div class="field-row">
        <div class="field"><label>Resting HR</label><input id="t-rhr" type="number" inputmode="numeric" value="${t.restHR || ''}" placeholder="WHOOP"></div>
        <div class="field"><label>Max HR (optional)</label><input id="t-max" type="number" inputmode="numeric" value="${t.maxHR || ''}" placeholder="${220 - (p.age || 30)}"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Weekly cardio goal min</label><input id="t-cardio" type="number" inputmode="numeric" value="${t.cardioGoal || 150}"></div>
        <div class="field"><label>Plan start (Monday)</label><input id="t-start" type="date" value="${t.start || TR.startOfWeek(todayISO())}"></div>
      </div>
      <div class="kt-cfg" style="margin-bottom:14px">
        <div class="kt-cfg-row"><div><div class="lbl">Current block: week ${bi.week}/${bi.len}</div><div class="sub">${bi.deload ? 'This is a deload week' : 'Week 6 deloads automatically'} · tired or achy joints? Deload early</div></div>
          <button class="btn" id="t-deload">${t.deloadWeek === TR.startOfWeek(todayISO()) ? 'Cancel deload' : 'Deload this week'}</button></div>
        ${swaps.length ? `<div class="kt-cfg-row"><div><div class="lbl">${swaps.length} move${swaps.length === 1 ? '' : 's'} swapped</div><div class="sub">${swaps.map((k) => TR.EX[t.swaps[k]] ? TR.EX[t.swaps[k]].zh : k).join(' · ')}</div></div><button class="btn" id="t-unswap">Restore all</button></div>` : ''}
      </div>
      <button class="btn btn-primary btn-block" id="t-save">Save ✓</button>`, (sheet) => {
      wireSeg(sheet, 't-unit', (v) => {
        ['#t-db', '#t-extra'].forEach((id) => { const cur = Number($(id, sheet).value) || 0; $(id, sheet).value = TR.dispW(TR.toKg(cur, st.unit), v); });
        st.unit = v;
      });
      wireSeg(sheet, 't-mode', (v) => { st.mode = v; });
      const belt = $('#t-belt', sheet);
      belt.addEventListener('click', () => { st.belt = !st.belt; belt.classList.toggle('on', st.belt); UI().haptic(); });
      $('#t-deload', sheet).addEventListener('click', () => {
        const wk = TR.startOfWeek(todayISO());
        setTrain({ deloadWeek: t.deloadWeek === wk ? null : wk });
        UI().closeSheet(); UI().toast(t.deloadWeek === wk ? 'Deload canceled' : 'This week is now a deload · a new block starts next week');
      });
      const un = $('#t-unswap', sheet);
      if (un) un.addEventListener('click', () => { setTrain({ swaps: {} }); UI().closeSheet(); UI().toast('All moves restored'); });
      $('#t-save', sheet).addEventListener('click', () => {
        const n = (id) => { const v = Number($(id, sheet).value); return Number.isFinite(v) && v > 0 ? v : null; };
        setTrain({
          unit: st.unit, belt: st.belt, cardioMode: st.mode,
          dbMax: r3(TR.toKg(n('#t-db') || 20, st.unit)), extraLoad: r3(TR.toKg(n('#t-extra') || 0, st.unit)),
          restHR: n('#t-rhr'), maxHR: n('#t-max'), cardioGoal: n('#t-cardio') || 150,
          start: $('#t-start', sheet).value ? TR.startOfWeek($('#t-start', sheet).value) : t.start,
        });
        UI().closeSheet(); UI().toast('Training settings saved');
      });
    });
  }

  // preview one day of the split: targets, cues, swaps, and "train this today"
  function openPreview(key, iso) {
    iso = iso || todayISO();
    const log = Store.getLog(iso);
    const cur = TR.dayPlan(iso, Store.profile, log);
    const bi = TR.blockInfo(iso, tp());
    const mode = TR.cardioMode(Store.profile, log);
    let body = '';
    if (TR.SESSIONS[key]) {
      const plan = TR.planSession(key, { logs: logs(), iso, profile: Store.profile });
      const S = plan.S;
      body = `<div class="sheet-sub">${S.focus} · ~${estMin(plan)} min</div>
        ${plan.flare ? flareBanner(plan) : ''}
        ${plan.slots.map((sp) => `<div class="pv-ex">
          <div class="row-between"><b>${sp.ex.zh}${flareTag(sp)}</b><span class="sx-tgt">${tgtText(sp, tgtOf(sp, null))}</span></div>
          <div class="tiny muted" style="margin-top:3px">${sp.ex.mode === 'time' ? '⏱ Timed' : '🏋️ Reps'} · rest ${sp.slot.rest}s${sp.ex.en && sp.ex.en !== sp.ex.zh ? ' · ' + sp.ex.en : ''}</div>
          <div class="pv-note">${esc(sp.rec.note)}</div>
          <div class="tiny" style="color:var(--text-2);margin-top:4px">${esc(sp.ex.cue)}</div>
        </div>`).join('')}`;
    } else if ((key === 'RUN_E' || key === 'RUN_L') && cur.flare) {
      const c = TR.flareCardio(key);
      body = `<div class="sheet-sub">${c.how}</div>
        <div class="pv-ex"><b>No running during a back flare</b><div class="tiny muted" style="margin-top:4px">Landing impact and the lumbar extension in running posture both increase pressure on the spinal canal / foramina; riding seated and leaning slightly forward actually opens the canal. Your usual run / ride plan returns once flare mode is off.</div></div>`;
    } else if (key === 'RUN_E' || key === 'RUN_L') {
      const c = TR.cardioFor(key, bi, mode);
      const alt = TR.cardioFor(key, bi, mode === 'ride' ? 'run' : 'ride');
      const z = TR.zones(Store.profile, mode);
      body = `<div class="sheet-sub">${c.how}</div>
        <div class="pv-ex"><b>Heart rate</b><div class="tiny muted" style="margin-top:4px">Zone 2: ${z.z2[0]}–${z.z2[1]} bpm · Tempo: ${z.tempo[0]}–${z.tempo[1]} bpm (${z.method}${z.rest ? ', resting ' + z.rest : ''}${mode === 'ride' ? '; 5 bpm lower for riding than running' : ''})</div></div>
        <div class="pv-ex"><b>Or switch to "${alt.zh}"</b><div class="tiny muted" style="margin-top:4px">${alt.how} — tap "${TR.CARDIO_MODES[alt.mode].ico} ${CM(alt.mode)}" on the Today cardio card</div></div>
        <div class="pv-ex"><b>Why this schedule</b><div class="tiny muted" style="margin-top:4px">Cardio is on Wednesday and Saturday, never the day before legs. Saturday alternates long and tempo sessions week to week (when riding, week 4's tempo session becomes Zone 5 intervals: long · tempo · long · intervals · long · deload). That's enough to maintain cardio fitness without stealing recovery from muscle growth. Swap run and ride anytime: ride on days your back is unhappy (the seated, slightly flexed position is kind to spinal stenosis and has no impact). Eat more carbs on cardio days.</div></div>`;
    } else {
      body = `<div class="sheet-sub">Full rest, or an easy 30–45 min walk / ride, decompression, massage gun. Sleep is today's most important workout.</div>`;
    }
    const isCur = cur.key === key;
    UI().openSheet(`
      <h3>${TR.dayLabel(key, bi, mode, cur.flare)}</h3>
      ${body}
      <div class="btn-row" style="margin-top:16px">
        <button class="btn btn-block" data-action="close">Close</button>
        ${TR.SESSIONS[key] ? (isCur ? `<button class="btn btn-primary btn-block" id="pv-go">▶ Start</button>` : `<button class="btn btn-primary btn-block" id="pv-swap">Train this ${iso === todayISO() ? 'today' : 'on ' + V.humanDate(iso)}</button>`)
          : (!isCur ? `<button class="btn btn-primary btn-block" id="pv-swap">Do this ${iso === todayISO() ? 'today' : 'on ' + V.humanDate(iso)}</button>` : '')}
      </div>`, (sheet) => {
      const go = $('#pv-go', sheet);
      if (go) go.addEventListener('click', () => { UI().closeSheet(); setTimeout(() => openWorkout(key, iso), 240); });
      const sw = $('#pv-swap', sheet);
      if (sw) sw.addEventListener('click', () => {
        Store.setLog(iso, { plan: key === cur.scheduled ? null : key });
        UI().closeSheet(); UI().toast('Switched to "' + TR.dayLabel(key, bi, mode, cur.flare) + '"');
      });
    });
  }

  function openDaySwap(iso) {
    iso = iso || UI().App.viewDate;
    const log = Store.getLog(iso);
    const dp = TR.dayPlan(iso, Store.profile, log);
    const wk = TR.weekStatus(logs(), iso, Store.profile);
    const mode = TR.cardioMode(Store.profile, log);
    const opts = ['UA', 'UB', 'LA', 'LB', 'RUN_E', 'RUN_L', 'REST'];
    UI().openSheet(`
      <h3>Swap workout</h3>
      <div class="sheet-sub">Missed a day? Move it to today. Done this week: ${[...wk.strengthSet].map((s) => TR.SESSIONS[s].zh).join(', ') || 'no strength sessions yet'}.</div>
      <div class="swap-days">${opts.map((k) => {
        const done = wk.strengthSet.has(k);
        return `<button class="swap-day ${dp.key === k ? 'on' : ''}" data-k="${k}"><b>${TR.dayLabel(k, dp.bi, mode, dp.flare)}</b><span>${k === dp.scheduled ? 'Scheduled' : done ? 'Done this week ✓' : ''}</span></button>`;
      }).join('')}</div>
      <button class="btn btn-block" data-action="close" style="margin-top:14px">Cancel</button>`, (sheet) => {
      sheet.querySelectorAll('.swap-day').forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.k;
        Store.setLog(iso, { plan: k === dp.scheduled ? null : k });
        UI().closeSheet(); UI().toast(k === dp.scheduled ? 'Back to the original plan' : 'Today is now "' + TR.dayLabel(k, dp.bi, mode, dp.flare) + '"');
      }));
    });
  }

  function openRules() {
    UI().openSheet(`
      <h3>Auto-progression rules</h3>
      <div class="sheet-sub">All you do: hit the targets, tap ✓ after each set, and rate how each move felt. The app does the rest.</div>
      ${RULES_HTML}
      <button class="btn btn-primary btn-block" data-action="close" style="margin-top:14px">Got it</button>`);
  }
  const RULES_HTML = `
    <div class="rule"><span class="sx-kind k-up">↑</span><div><b>Top of the rep range on every set</b> → next time add one load step (two if it felt easy), and climb back up from the bottom of the range.</div></div>
    <div class="rule"><span class="sx-kind k-reps">+</span><div><b>Within the rep range</b> → same load, aim for +1 rep per set (+2 if easy).</div></div>
    <div class="rule"><span class="sx-kind k-hold">=</span><div><b>A set below the bottom of the range</b> → keep the load; missed it <b>two sessions in a row</b> → drop 10%, climb again, one set fewer.</div></div>
    <div class="rule"><span class="sx-kind k-tech">◆</span><div><b>Dumbbells already at their heaviest</b> (20 lb) → harder technique: 3 s eccentric → 2 s pause at the bottom → 1.5 reps. All used up → you're prompted to get adjustable dumbbells / a dip belt.</div></div>
    <div class="rule"><span class="sx-kind k-reps">⊕</span><div><b>Sets</b>: stuck but not tired → add a set; struggling and going backward → drop a set; a new block resets to the base sets.</div></div>
    <div class="rule"><span class="sx-kind k-deload">~</span><div><b>Week 6 of every 6 is a deload</b>: half the sets, no load increases. On a WHOOP red day: one set fewer, no load increases.</div></div>
    <div class="rule"><span class="sx-kind k-new">⏱</span><div><b>Isometric holds</b> (wall sit, knee-extension / heel-press / knee-drive holds, plank, side plank): full time on every set → +5 s (+10 if easy); at the time cap → add a dumbbell step and go back to the bottom of the time range; dumbbells maxed too → move to the next harder variation, time back to the bottom. Leg holds are for building muscle, not killing time: the last 10 s of every set should be clearly hard.</div></div>
    <p class="tiny muted" style="margin-top:10px">Three effort levels: <b>Easy</b> = 3+ more reps in the tank · <b>Just right</b> = 1–2 reps left · <b>To failure</b> = nothing left. Most sets should be "Just right".</p>`;

  /* ============================ Plan tab ============================ */
  function planView() {
    const t = tp(), p = Store.profile;
    const today = todayISO();
    const bi = TR.blockInfo(today, t);
    const a = TR.weightAvg(logs(), today);
    const now = (a && a.avg) || Store.latestWeight() || p.weightKg || null;
    const start = p.startWeight || now;
    const goalW = Number(p.goalWeight) || 80;
    const months = t.phaseStart ? Math.max(0, TR.diffDays(today, t.phaseStart) / 30.4) : 0;
    const phase = p.nutritionGoal || 'lean-bulk';
    const expected = start ? Math.min(goalW, start + 0.6 * months) : null;
    const T = Store.nutritionTargets(today);
    const pct = Math.min(100, Math.round(months / 12 * 100));
    const ws = TR.weekStatus(logs(), today, p);

    const weekRows = TR.WEEK.map((k, i) => {
      const d = TR.addDays(TR.startOfWeek(today), i);
      const l = logs()[d];
      const isToday = d === today;
      let done = false;
      if (TR.SESSIONS[k]) done = !!(l && l.train && TR.isSessionDone(l.train[k], k));
      else if (k.startsWith('RUN')) done = !!(l && l.aerobic && l.aerobic.done);
      const mode = TR.cardioMode(p, l);
      const fl = TR.flareOn(t, d);
      const sub = TR.SESSIONS[k] ? (fl ? 'Back flare · spine-loading moves swapped / skipped' : TR.SESSIONS[k].focus)
        : k.startsWith('RUN') ? (fl ? TR.flareCardio(k).how : TR.cardioFor(k, bi, mode).how) : 'Rest · walk / decompression / massage gun';
      const color = TR.SESSIONS[k] ? TR.SESSIONS[k].color : k.startsWith('RUN') ? 'var(--move)' : 'var(--sleep)';
      return `<button class="wk-row ${isToday ? 'today' : ''} ${done ? 'done' : ''}" data-action="plan-day" data-k="${k}" style="--sc:${color}">
        <span class="wk-d">${V.WK[i]}</span>
        <span class="wk-b"><b>${TR.dayLabel(k, bi, mode, fl)}</b><small>${sub}</small></span>
        <span class="wk-s">${done ? '✓' : isToday ? 'Today' : ''}</span>
      </button>`;
    }).join('');

    const blocks = Array.from({ length: bi.len }, (_, i) => `<span class="blk ${i + 1 < bi.week ? 'past' : i + 1 === bi.week ? 'cur' : ''} ${i + 1 === bi.len ? 'dl' : ''}">${i + 1 === bi.len ? 'D' : i + 1}</span>`).join('');
    const eq = TR.equip(t), u = unit();

    return `
      ${!t.setup ? `<div class="card cta-card"><div class="cta-ico">🎯</div><div class="cta-body"><b>Take 30 seconds to set up</b><span>Weight, equipment, resting HR</span></div><button class="btn btn-primary" data-action="train-setup">Set up</button></div>` : ''}
      <div class="card">
        <div class="card-head"><h2>1-year physique plan</h2><button class="chip" data-action="train-settings">⚙️ Settings</button></div>
        <div class="phase-bar"><i style="width:${pct}%"></i><span class="pb-gain">Lean bulk · months 1–10</span><span class="pb-cut">Cut · months 10–12</span></div>
        <div class="statgrid" style="margin-top:14px">
          <div class="stat"><div class="n" style="font-size:20px">${now ? Math.round(now * 10) / 10 : '—'}</div><div class="l">Now kg${a ? ' (7-day avg)' : ''}</div></div>
          <div class="stat"><div class="n" style="font-size:20px">${expected ? Math.round(expected * 10) / 10 : '—'}</div><div class="l">On plan</div></div>
          <div class="stat"><div class="n" style="font-size:20px">${goalW}</div><div class="l">1-year goal</div></div>
        </div>
        <p class="tiny muted" style="margin-top:10px">Current phase: <b style="color:var(--text)">${TR.PHASE[phase] ? TR.PHASE[phase].zh : phase}</b> · month ${Math.floor(months) + 1} · target rate ${phase === 'cut' ? '−0.2 to −0.5' : '+0.1 to +0.2'} kg/wk. Gain faster than this and the extra is mostly fat.</p>
      </div>

      ${t.setup ? flareCard(today) : ''}

      <div class="section-label">This week · ${weekLabel(bi, true)}</div>
      <div class="card">
        <div class="row-between" style="margin-bottom:12px">
          <div class="blocks">${blocks}</div>
          <span class="tiny muted">${bi.pre ? 'Prep week' : bi.deload ? 'Deload week' : `Block ${bi.week}/${bi.len}`}</span>
        </div>
        <div class="wk-list">${weekRows}</div>
        <p class="tiny muted" style="margin-top:10px">This week: strength ${ws.strength}/4 · run · ride ${ws.runs + ws.rides}/2 · cardio ${ws.cardioMin}/${ws.goalMin} min · tap any day to see its moves and targets. Neck / tendon / massage-gun routines carry on as usual (Today tab).</p>
      </div>

      <div class="section-label">Auto-progression · how it decides</div>
      <div class="card">${RULES_HTML}</div>

      <div class="section-label">Equipment · when to upgrade</div>
      <div class="card">
        <div class="eq-row"><span>Dumbbells</span><b>Max ${TR.dispW(eq.dbMax, u)} ${u} each</b></div>
        <div class="eq-row"><span>Dip belt</span><b>${eq.belt ? 'Yes ✓' : 'No · for now, hold a dumbbell between your feet on pull-ups / dips'}</b></div>
        <div class="eq-row"><span>Pull-up bar · dip bars · Roman chair</span><b>Yes ✓</b></div>
        <p class="tiny muted" style="margin-top:10px">Buy a <b>dip belt (about $25)</b> first: weighted pull-ups and dips do most of the work of thickening the upper body. Next, <b>adjustable dumbbells (up to 20–25 kg)</b>: useful for loaded wall sits and the upper-body moves. The leg holds also need a <b>non-stretch strap / yoga strap</b> (about $8): loop it around the ankle for knee-extension holds and around the thigh for knee-drive holds. When the app sees your load maxed out, it switches to harder technique first and suggests an upgrade only once technique is used up too.</p>
      </div>

      <div class="section-label">Nutrition · follows your goal</div>
      <div class="card">
        <div class="eq-row"><span>Calories</span><b>${T.kcal} kcal${T.cardioBonus ? ` (incl. cardio +${T.cardioBonus} today)` : ''}</b></div>
        <div class="eq-row"><span>Protein</span><b>${T.protein} g (range 120–160 g/day)</b></div>
        <div class="eq-row"><span>Weekly check-in adjustment</span><b>${(Number(p.kcalAdjust) || 0) > 0 ? '+' : ''}${Number(p.kcalAdjust) || 0} kcal</b></div>
        <p class="tiny muted" style="margin-top:10px">Start at maintenance +200–300 kcal; add carbs on run / ride days, or the exercise eats up the surplus. Weekly check-in: no gain in two weeks → +150; gaining too fast, or waist growing faster than chest / arms → pull back a little.</p>
        <button class="btn btn-block" data-action="checkin" style="margin-top:12px">📏 Do the weekly check-in now</button>
      </div>

      <div class="section-label">Realistic expectations</div>
      <div class="card">
        <p class="greeting-quote">With training and diet both on point, after a year you will most likely have visible abs, clearly bigger shoulders and arms, and an overall "obviously trains" look. The thick chest and broad upper body of a magazine physique usually take 2–3 years. Rather than comparing yourself to photos, watch the three strength lines below: hit the numbers and the physique mostly follows.</p>
        <div class="ms-mini">${TR.MILESTONES.map((m) => `<span>${m.zh} <b>+${m.add} kg × ${m.reps}</b></span>`).join('')}</div>
        <p class="tiny muted" style="margin-top:10px">What really decides the result: eating enough (protein + a small surplus), 150–180 workouts in the year, and enough sleep.</p>
      </div>`;
  }

  /* ============================ Stats tab (training) ============================ */
  function statsHTML(n) {
    const p = Store.profile, t = tp();
    const today = todayISO();
    const u = unit();
    // 7-day moving average of the morning weight
    const days = Math.max(n, 60);
    const wSeries = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = TR.addDays(today, -i);
      const v = [];
      for (let j = 0; j < 7; j++) { const w = Number((logs()[TR.addDays(d, -j)] || {}).weight); if (w > 0) v.push(w); }
      wSeries.push({ date: d, value: v.length >= 2 ? Math.round(v.reduce((s, x) => s + x, 0) / v.length * 10) / 10 : null });
    }
    const mSeries = (key) => Object.keys(logs()).sort().filter((d) => d >= TR.addDays(today, -365) && logs()[d].body && Number(logs()[d].body[key]) > 0)
      .map((d) => ({ date: d, value: Number(logs()[d].body[key]) }));
    const waist = mSeries('waist'), chest = mSeries('chest'), arm = mSeries('arm');
    const a = TR.weightAvg(logs(), today);
    const res = TR.checkin(logs(), p, today);

    const ms = TR.MILESTONES.map((m) => {
      const s = TR.milestoneSeries(logs(), m, bwAt);
      const recent = s.filter((x) => x.date >= TR.addDays(today, -56));
      const best = recent.length ? Math.max(...recent.map((x) => x.value)) : (s.length ? s[s.length - 1].value : null);
      const pct = best == null ? 0 : Math.max(0, Math.min(100, Math.round(best / m.add * 100)));
      return `<div class="ms-row">
        <div class="row-between"><b>${m.zh}</b><span class="tiny muted">Goal +${m.add} kg × ${m.reps} (≈ +${Math.round(m.add / TR.LB)} lb)</span></div>
        <div class="row-between" style="margin:6px 0"><div class="bar" style="flex:1"><i style="width:${pct}%;background:linear-gradient(90deg,#f59e0b,#34d399)"></i></div>
          <span class="ms-v">${best == null ? '—' : (best >= 0 ? '+' : '') + best + ' kg'}</span></div>
        ${s.length >= 2 ? Charts.lineChart(s.slice(-30), { color: '#f59e0b', gradId: 'grad-amber', goal: m.add, height: 110, fmt: (v) => v }) : `<p class="tiny muted">${s.length ? 'One more session and a curve appears' : 'After you train, this shows an estimated curve of how much you could add for ' + m.reps + ' reps'}</p>`}
      </div>`;
    }).join('');

    const vol = TR.weekVolume(logs(), today);
    const volRows = Object.keys(TR.MUSCLES).map((m) => {
      const v = vol[m], tg = TR.MUSCLE_TARGET[m];
      return `<div class="vol-row"><span>${TR.MUSCLES[m]}</span><div class="bar sm" style="flex:1"><i style="width:${Math.min(100, Math.round(v / (tg * 1.6) * 100))}%;background:${v >= tg ? 'var(--good)' : 'var(--accent)'}"></i></div><b>${v}</b><small>/${tg}+</small></div>`;
    }).join('');

    const wkBars = [];
    for (let w = 7; w >= 0; w--) {
      const ref = TR.addDays(today, -w * 7);
      const s = TR.weekStatus(logs(), ref, p);
      const ws = TR.startOfWeek(ref);
      wkBars.push({ label: Number(ws.slice(5, 7)) + '/' + Number(ws.slice(8)), value: s.done, color: s.done >= s.planned ? 'url(#grad-move)' : 'color-mix(in srgb, var(--move) 35%, transparent)' });
    }
    // easy-run pace: the cardio-fitness check (same HR, same or faster pace = maintained)
    const runs = Object.keys(logs()).sort().filter((d) => d >= TR.addDays(today, -180)).map((d) => ({ d, a: logs()[d].aerobic }))
      .filter((x) => x.a && x.a.done && Number(x.a.km) > 0 && Number(x.a.minutes) > 0 && /run/i.test(x.a.type || '') && (x.a.kind || 'easy') !== 'tempo' && x.a.kind !== 'intervals');
    const paceSeries = runs.map((x) => ({ date: x.d, value: Math.round(x.a.minutes * 60 / x.a.km) }));   // seconds per km
    const hrs = runs.filter((x) => x.a.avgHR).map((x) => Number(x.a.avgHR));

    return `
      <div class="card">
        <div class="card-head"><h2>Weight · 7-day avg</h2><span class="sub">${a ? a.avg + ' kg' : 'Weigh in at least 3× a week'}${res.r1 != null ? ' · ' + TR.fmtRate(res.r1) + '/wk' : ''}</span></div>
        ${Charts.lineChart(wSeries.slice(-Math.max(n, 30)), { color: 'var(--strength)', gradId: 'grad-amber', height: 150 })}
        <p class="tiny muted" style="margin-top:8px">${TR.PHASE[p.nutritionGoal || 'lean-bulk'] ? TR.PHASE[p.nutritionGoal || 'lean-bulk'].zh + ' target' : 'Target'} ${TR.fmtRate(res.band[0])} to ${TR.fmtRate(res.band[1])}/wk${p.goalWeight ? ` · 1-year goal ${p.goalWeight} kg` : ''}. Watch the slope of the trend line, not single days.</p>
      </div>

      <div class="card">
        <div class="card-head"><h2>Measurements</h2><span class="sub">Waist should grow slower than chest / arms</span></div>
        ${waist.length ? Charts.lineChart(waist.map((x) => x), { color: '#fb7185', gradId: 'grad-amber', height: 120 }) : '<p class="tiny muted">Measure your waist once in Today → Weekly check-in to see a curve here</p>'}
        <div class="tiny muted" style="margin-top:8px">Waist ${res.waist ? res.waist.now + ' cm' : '—'}${res.waist && res.waist.d != null ? ` (${res.waist.d > 0 ? '+' : ''}${res.waist.d})` : ''} · Chest ${chest.length ? chest[chest.length - 1].value + ' cm' : '—'}${res.chest && res.chest.d != null ? ` (${res.chest.d > 0 ? '+' : ''}${res.chest.d})` : ''} · Arm ${arm.length ? arm[arm.length - 1].value + ' cm' : '—'}${res.arm && res.arm.d != null ? ` (${res.arm.d > 0 ? '+' : ''}${res.arm.d})` : ''}</div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Strength milestones</h2><span class="sub">Best of the last 8 weeks · as added load at the target reps</span></div>
        ${ms}
      </div>

      <div class="card">
        <div class="card-head"><h2>Weekly volume</h2><span class="sub">Hard sets per muscle group</span></div>
        <div class="vol-list">${volRows}</div>
        <p class="tiny muted" style="margin-top:8px">The productive range for muscle growth is about 10–20 sets a week; green = minimum reached.</p>
      </div>

      <div class="card">
        <div class="card-head"><h2>Weekly completion</h2><span class="sub">4 strength + 2 runs</span></div>
        ${Charts.barChart(wkBars, { goal: 6, height: 130 })}
      </div>

      <div class="card">
        <div class="card-head"><h2>Cardio fitness</h2><span class="sub">Easy-run pace ${hrs.length ? '· avg HR ' + Math.round(hrs.reduce((s, x) => s + x, 0) / hrs.length) : ''}</span></div>
        ${paceSeries.length >= 2 ? Charts.lineChart(paceSeries, { color: 'var(--move)', gradId: 'grad-move', height: 120, fmt: (v) => fmtClock(v) })
          : '<p class="tiny muted">Log distance + time for your runs to see your easy-run pace here: same or faster pace at the same heart rate = fitness maintained</p>'}
      </div>`;
  }

  V.TrainUI = {
    todayHTML, weekStripHTML, planView, statsHTML, weekLabel,
    openWorkout, openRunLog, openCheckin, openSetup, openSettings, openPreview, openDaySwap, openRules,
    toggleFlare, logBack, openFlareHelp,
    setTrain, bwAt,
  };
})();

/* ============================================================
   rx-ui.js — Rehab program: the Today card and the sheet for the
   clinician-prescribed home program (rx-core.js). The sheet lists every
   prescribed move with its dose, today's / this week's count, a −/+ to
   log a session done without the timer, the daily back check (the same
   log.back record the Back flare card writes), and the switch for the
   program's next stage. "Start session" runs the picked moves through
   the shared circuit timer (app.js runCircuit), each move at its own dose.
   The card appears from the first day the program is used (RX.firstDay).
   ============================================================ */
(function () {
  'use strict';

  const V = window.Vital;
  const RX = V.RxCore;
  const { Store, Icons } = V;
  const UI = () => V.UI;

  const COLOR = '#f87171', SOFT = 'rgba(248,113,113,0.15)';
  const REST = { min: 0, max: 60, step: 5 };
  const LEG = [['none', 'None'], ['better', 'Toward back'], ['same', 'Same'], ['worse', 'Down leg']];

  const nextSince = () => (Store.profile.rx && Store.profile.rx.next) || null;
  const plan = (iso) => RX.dayPlan(Store.state.logs, iso, V.weekDates(iso), !!nextSince());
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  const OPTS = {
    title: 'Rehab program', exercises: () => RX.active(!!nextSince()), color: COLOR, workClass: 'rx-work',
    logField: 'rx', logRound: RX.addRound, exLabel: 'Exercise', early: true,
    tip: 'Slow, within a comfortable range · stop if pain gets worse or spreads into the leg', done: 'Rehab program done ✓',
  };

  /* ------------------------------- Today card ------------------------------- */
  const pill = (on, txt) => `<span class="dc-pill rx ${on ? 'on' : ''}">${on ? '✓ ' : ''}${txt}</span>`;

  function cardHTML(iso, closed) {
    const first = RX.firstDay(Store.state.logs);
    if (first && iso < first) return '';   // no card on days before the program was first used
    const rows = plan(iso), t = RX.totals(rows);
    const wk = rows.filter((r) => r.ex.per === 'week');
    const wT = wk.reduce((s, r) => s + r.target, 0), wD = wk.reduce((s, r) => s + r.done, 0);
    const pills = rows.filter((r) => r.ex.per === 'day')
      .map((r) => pill(r.done >= r.target, r.target > 1 ? `${r.ex.short} ${r.done}/${r.target}` : r.ex.short));
    if (wk.length) pills.push(pill(wD >= wT, wT ? `Activation ${wD}/${wT}` : 'Activation · week done'));
    const worse = iso === V.todayISO() && Store.getLog(iso).back.leg === 'worse';
    return `
      <div class="habit ${t.target && t.done >= t.target ? 'done' : ''} ${closed ? 'closed' : ''}" data-habit="rx" data-action="open-sheet" data-sheet="rx">
        <div class="habit-ico" style="background:${SOFT};color:${COLOR}">${Icons.stethoscope}</div>
        <div class="habit-body">
          <div class="h-title">Rehab program <span class="mini-play" style="color:${COLOR};background:${SOFT}">▶ Guided</span>${closed ? ' <span class="done-tag">✓ Done today</span>' : ''}</div>
          <div class="h-sub">${worse ? '<b style="color:var(--danger)">Leg pain moving down → pause press-ups; tell your clinician at the next visit</b>' : 'Sample home program · press-up & psoas stretch 2× a day'}</div>
          <div class="dc-prog">${pills.join('')}</div>
        </div>
        <div class="habit-right">
          <div style="text-align:right"><div style="font-weight:800;font-size:17px;line-height:1">${t.done}<span class="muted" style="font-size:12px;font-weight:600">/${t.target}</span></div><div class="tiny muted">sessions</div></div>
        </div>
      </div>`;
  }

  /* --------------------------------- sheet --------------------------------- */
  function checkHTML(log) {
    const b = log.back || {};
    const pain = b.pain == null || b.pain === '' ? null : Number(b.pain);
    const leg = b.leg || null;
    const alert = leg === 'worse'
      ? '<div class="flare-alert danger"><b>Spreading down the leg = stop.</b> Hold off on press-ups (the prescription says to stop if pain moves into the leg) and tell your clinician at the next visit. Increasing leg weakness or numbness, numbness in the groin / inner thighs, loss of bladder or bowel control, or fever → get medical care right away.</div>'
      : leg === 'better' ? '<div class="flare-alert good"><b>Pain moving toward the middle of the back (centralization) is a good sign</b> — you\'re heading the right way; keep going as prescribed.</div>' : '';
    return `
      <div class="card rx-check">
        <div class="flare-q"><span>Back pain today <b>${pain == null ? '—' : pain + '/10'}</b></span><span class="tiny muted">Same record as the "Back flare" card</span></div>
        <div class="pain-scale">${Array.from({ length: 11 }, (_, i) => `<button class="${pain === i ? 'on' : ''} ${i >= 7 ? 'hi' : i >= 4 ? 'mid' : 'lo'}" data-rx="pain" data-v="${i}" type="button" aria-label="${i}/10">${i}</button>`).join('')}</div>
        <div class="flare-q" style="margin-top:10px"><span>Leg pain / numbness after the press-ups</span></div>
        <div class="seg flare-leg">${LEG.map(([k, label]) => `<button class="seg-b ${leg === k ? 'on' : ''}" data-rx="leg" data-v="${k}" type="button">${label}</button>`).join('')}</div>
        ${alert}
      </div>`;
  }

  function rowHTML(r, picked) {
    const on = picked.includes(r.ex.id);
    const met = r.target ? r.done >= r.target : r.n > 0;
    const prog = r.ex.per === 'day' ? `Today ${r.n}/${r.ex.times}` : `This week ${r.week}/${r.ex.times} days${!r.target && !r.n ? ' · done, rest today' : ''}`;
    return `
      <div class="rx-row ${met ? 'met' : ''}">
        <button class="rx-pick ${on ? 'on' : ''}" data-rx="pick" data-id="${r.ex.id}" type="button" aria-pressed="${on}" aria-label="Add to guided session: ${r.ex.zh}">${on ? Icons.check : ''}</button>
        <div class="rx-t" data-rx="pick" data-id="${r.ex.id}"><b>${r.ex.zh}</b><span>${r.ex.dose} · ${RX.freqText(r.ex)}</span><span class="rx-prog">${met ? '✓ ' : ''}${prog}</span></div>
        <div class="stepper"><button data-rx="dec" data-id="${r.ex.id}" type="button" aria-label="Undo one session">−</button><span class="val">${r.n}</span><button data-rx="inc" data-id="${r.ex.id}" type="button" aria-label="Log one session by hand">+</button></div>
      </div>`;
  }

  function bodyHTML(iso, st) {
    const rows = plan(iso);
    if (!st.picked) st.picked = rows.filter((r) => r.done < r.target).map((r) => r.ex.id);
    const log = Store.getLog(iso), nx = nextSince();
    const sound = UI().App._sound !== false;
    const picked = rows.filter((r) => st.picked.includes(r.ex.id)).map((r) => r.ex);
    const nSets = picked.reduce((s, e) => s + e.sets, 0);
    const sec = picked.reduce((s, e) => s + e.sets * (e.work + st.rest), 0);
    const group = (per, label) => {
      const list = rows.filter((r) => r.ex.per === per);
      return list.length ? `<div class="section-label" style="margin:16px 4px 6px">${label}</div><div class="card rx-list">${list.map((r) => rowHTML(r, st.picked)).join('')}</div>` : '';
    };
    return `
      ${iso === V.todayISO() ? checkHTML(log) : ''}
      ${group('day', 'Daily · extension + loosen what\'s tight')}
      ${group('week', `5 days a week · activate what's weak${nx ? ' + next stage' : ''}`)}
      <p class="tiny muted" style="margin:6px 4px 0">Check = add to the guided session below; <b>−/+</b> logs a session by hand (done at the clinic, or without the timer).</p>
      <div class="kt-cfg" style="margin-top:14px">
        <div class="kt-cfg-row"><div><div class="lbl">Rest between sets</div><div class="sub">Each move's time is set from its dose; for rep-based moves, tap "set done" when you finish</div></div>
          <div class="stepper"><button data-rx="rest" data-d="-1" type="button">−</button><span class="val">${st.rest}<small>s</small></span><button data-rx="rest" data-d="1" type="button">+</button></div></div>
        <div class="kt-cfg-row"><div><div class="lbl">Sound cues</div><div class="sub">Countdown for the last 5 s + a tone at the start of each set</div></div>
          <div class="switch ${sound ? 'on' : ''}" data-rx="sound" role="switch" aria-checked="${sound}"></div></div>
      </div>
      <button class="btn btn-primary btn-block" data-rx="start" type="button" style="margin-top:14px">▶ Start session${picked.length ? ` · ${plural(picked.length, 'move', 'moves')}` : ''}</button>
      <p class="tiny muted" style="text-align:center;margin-top:8px">${picked.length ? `${plural(nSets, 'set', 'sets')} ≈ ${Math.max(1, Math.round(sec / 60))} min · each finished set is logged automatically` : 'Check the moves you want to do first'}</p>

      <div class="section-label" style="margin:18px 4px 8px">Next stage · start only when your clinician says so</div>
      <div class="card rx-next">
        <div class="kt-cfg-row"><div><div class="lbl">My clinician cleared me to start</div><div class="sub">${nx ? `Started ${V.humanDate(nx)} · keep doing the current moves unless your clinician says otherwise` : `Turn on to add these ${RX.NEXT.length} moves to the list above (5 days a week)`}</div></div>
          <div class="switch ${nx ? 'on' : ''}" data-rx="next" role="switch" aria-checked="${!!nx}"></div></div>
        ${nx ? '' : `<ul class="fh-list">${RX.NEXT.map((e) => `<li><b>${e.zh}</b> · ${e.dose}</li>`).join('')}</ul>`}
      </div>
      <button class="btn btn-block" data-rx="help" type="button" style="margin-top:14px">Daily back care · red flags</button>`;
  }

  function open() {
    const App = UI().App, iso = App.viewDate;
    if (App._sound === undefined) App._sound = true;
    const st = { rest: 10, picked: null };
    UI().openSheet(`
      <h3>Rehab program</h3>
      <div class="sheet-sub">${V.humanDate(iso)} · A clinician-prescribed home program (sample prescription). Go slowly, within a fairly comfortable range, and breathe normally without holding your breath; if a move causes clear pain or pain radiating into the leg, drop it.</div>
      <div id="ct-config"><div id="rx-body"></div></div>
      ${UI().circuitStageHTML(OPTS)}`, (sheet) => {
      const cfgEl = sheet.querySelector('#ct-config');
      const draw = () => { cfgEl.querySelector('#rx-body').innerHTML = bodyHTML(iso, st); };
      draw();
      cfgEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rx]');
        if (!b) return;
        const k = b.dataset.rx, ex = RX.byId(b.dataset.id);
        UI().haptic();
        if (k === 'pick') {
          st.picked = st.picked.includes(ex.id) ? st.picked.filter((x) => x !== ex.id) : st.picked.concat(ex.id);
        } else if (k === 'inc' || k === 'dec') {
          Store.setLog(iso, { rx: RX.credit(Store.getLog(iso), ex, k === 'inc' ? 1 : -1) });
          // a move logged by hand up to today's target leaves the guided list
          const r = plan(iso).find((x) => x.ex.id === ex.id);
          if (k === 'inc' && r && r.done >= r.target) st.picked = st.picked.filter((x) => x !== ex.id);
        } else if (k === 'pain') V.TrainUI.logBack('pain', Number(b.dataset.v));
        else if (k === 'leg') V.TrainUI.logBack('leg', b.dataset.v);
        else if (k === 'rest') st.rest = Math.max(REST.min, Math.min(REST.max, st.rest + Number(b.dataset.d) * REST.step));
        else if (k === 'sound') {
          App._sound = !App._sound;
          if (App._sound) { UI().unlockAudio(); setTimeout(() => UI().ktBeep('ready'), 60); }
        } else if (k === 'next') {
          const on = !nextSince();
          Store.setProfile({ rx: Object.assign({}, Store.profile.rx, { next: on ? V.todayISO() : null }) });
          const ids = RX.NEXT.map((x) => x.id);
          st.picked = on ? st.picked.concat(ids.filter((id) => !st.picked.includes(id))) : st.picked.filter((id) => !ids.includes(id));
        } else if (k === 'help') return openHelp();
        else if (k === 'start') {
          const ids = RX.active(!!nextSince()).filter((x) => st.picked.includes(x.id)).map((x) => x.id);
          if (!ids.length) { UI().toast('Check at least one move', 'warn'); return; }
          UI().unlockAudio();
          UI().runCircuit(sheet, { exercises: ids, work: 30, rest: st.rest, sets: 1 }, OPTS);
          return;
        }
        draw();
      });
    });
  }

  // the long form lives in the Guide (content.js, id 'rx'); shown here with a way back to the sheet
  function openHelp() {
    const g = V.GUIDE.find((x) => x.id === 'rx');
    UI().openSheet(`
      <h3>${g.title}</h3>
      <div class="sheet-sub">${g.sub}</div>
      <div class="acc-inner" style="padding:0">${g.body}</div>
      <div class="btn-row" style="margin-top:16px">
        <button class="btn btn-block" id="rx-back" type="button">← Back</button>
        <button class="btn btn-primary btn-block" data-action="close" type="button">Close</button>
      </div>`, (sheet) => { sheet.querySelector('#rx-back').addEventListener('click', open); });
  }

  V.RxUI = { open, cardHTML };
})();

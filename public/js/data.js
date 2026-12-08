/* ============================================================
   data.js — state, persistence, date math, derived metrics
   ============================================================ */
(function () {
  'use strict';

  /* ----------------------------- date utils ----------------------------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function isoFromDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function todayISO() { return isoFromDate(new Date()); }
  function dateFromISO(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(iso, n) { const d = dateFromISO(iso); d.setDate(d.getDate() + n); return isoFromDate(d); }
  function diffDays(a, b) { return Math.round((dateFromISO(a) - dateFromISO(b)) / 86400000); }
  // Monday-first weekday index 0..6
  function weekdayMon(iso) { const js = dateFromISO(iso).getDay(); return (js + 6) % 7; }
  function startOfWeek(iso) { return addDays(iso, -weekdayMon(iso)); }
  function weekDates(iso) { const s = startOfWeek(iso); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); }
  const WK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // "Today" / "Yesterday" / "Tomorrow", otherwise e.g. "Mon, Dec 8"
  function humanDate(iso) {
    const d = dateFromISO(iso);
    const t = todayISO();
    if (iso === t) return 'Today';
    if (iso === addDays(t, -1)) return 'Yesterday';
    if (iso === addDays(t, 1)) return 'Tomorrow';
    return `${WK[weekdayMon(iso)]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  }

  /* ------------------------------ defaults ------------------------------ */
  function defaultProfile() {
    return {
      name: '', age: 30, programStart: todayISO(), smoker: false, quitDate: '',
      startWeight: null, goalWeight: null, heightCm: null, theme: 'dark',
      repGoals: { pushup: 100, squat: 50, pullup: 20, nordic: 10 },
      waterGoalCups: 8, kcalGoal: null,
      weightKg: null, sex: 'male', nutritionGoal: 'lean-bulk', activityFactor: 16,
      showOptionalNutrients: false,
      foodPresets: [],   // Favorites: saved meals for one-tap logging — [{ id, name, serving, kcal, ...macros/micros }]
      // spine decompression plan (seconds): dead hang 3 × 60s with 60s between (= 5 min) → inversion 2 min → table 5 min
      decomp: { hangSec: 60, hangReps: 3, hangRest: 60, invSec: 120, tableSec: 300 },
      // Mindfulness / Breathing: daily goal (min) + the last-used practice, session length and cue switches
      mind: { goalMin: 10, practice: 'slow', min: 10, sound: true, buzz: true },
      // Rehab program (rx-core.js): next = the day the clinician cleared the "upcoming" moves (null = not yet)
      rx: { next: null },
      // Indoor trainer (ride-core.js): FTP (W) + its tests [{ date, ftp, map, src }], the Zone 2 / Zone 5
      // levels the post-ride check moves (1–10, half steps), and the last Zone 2 length (min)
      ride: { ftp: null, tests: [], levels: { z2: 1, z5: 1 }, z2Min: 60 },
      kcalAdjust: 0,   // running total of accepted weekly check-in adjustments (kcal/day)
      // physique program (training.js): equipment caps, units, heart rate, mesocycle, swaps, check-ins
      train: {
        setup: false, start: null, phaseStart: null, unit: 'lb',
        dbMax: 9.072, belt: false, extraLoad: 0,   // kg — default caps: heaviest dumbbell 20 lb, no dip belt
        restHR: null, maxHR: null, cardioGoal: 150,
        blockLen: 6, deloadWeek: null, swaps: {}, checkins: [],
        flare: null, flares: [],   // Back flare: { since } while on · closed episodes [{ from, to }]
      },
    };
  }
  // merge a stored profile onto the defaults, deep-merging nested objects (repGoals, decomp, mind, rx, train)
  // so keys added in newer versions (e.g. nordic) always exist for older saved data.
  function mergeProfile(raw) {
    const p = Object.assign(defaultProfile(), raw || {});
    // defaultProfile() again → a fresh copy whose repGoals still has every default key
    p.repGoals = Object.assign({}, defaultProfile().repGoals, (raw && raw.repGoals) || {});
    p.decomp = Object.assign({}, defaultProfile().decomp, (raw && raw.decomp) || {});
    p.mind = Object.assign({}, defaultProfile().mind, (raw && raw.mind) || {});
    p.rx = Object.assign({}, defaultProfile().rx, (raw && raw.rx) || {});
    p.ride = Object.assign({}, defaultProfile().ride, (raw && raw.ride) || {});
    p.ride.levels = Object.assign({}, defaultProfile().ride.levels, (raw && raw.ride && raw.ride.levels) || {});
    p.train = Object.assign({}, defaultProfile().train, (raw && raw.train) || {});
    return p;
  }
  function defaultState() {
    return { version: 1, profile: defaultProfile(), logs: {}, updatedAt: null };
  }

  // field-level merge of two diverged states: the newer side wins wherever both
  // touched the same thing, but the older side's days/entries are preserved —
  // so two devices that logged different days both keep their history.
  // A day both sides have is merged per section: setLog stamps the day (_ts) and each
  // section it wrote (_tss.water, _tss.decomp, …), so a device that only changed a
  // setting, or logged a different section of the same day, can't roll back what the
  // other device logged. Per-section merging only applies when BOTH copies are stamped;
  // a day whose newer copy is unstamped (written by an older client, which strips the
  // stamps) is taken whole from the newer side, exactly as before stamps existed —
  // otherwise '' would compare older than any stamp and the stale copy would win.
  function mergeDay(o, n) {
    const to = o._ts || '', tn = n._ts || '';
    if (!tn) return n;
    const [base, other] = to > tn ? [o, n] : [n, o];
    const out = Object.assign({}, base, { _tss: Object.assign({}, base._tss) });
    const ot = other._tss || {};
    Object.keys(ot).forEach((k) => {
      if (String(ot[k] || '') > String(out._tss[k] || '')) { out[k] = other[k]; out._tss[k] = ot[k]; }
    });
    return out;
  }
  // the indoor-trainer settings of a device that rode on its own before it joined: every FTP test from
  // both sides, and the FTP / levels that go with the most recent test
  function mergeRide(main, solo) {
    main = main || {}; solo = solo || {};
    const seen = new Set(), tests = [];
    (main.tests || []).concat(solo.tests || []).forEach((t) => {
      const k = t && `${t.date}|${t.ftp}|${t.src || ''}`;
      if (k && !seen.has(k)) { seen.add(k); tests.push(t); }
    });
    tests.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const lm = (main.tests || []).slice(-1)[0], ls = (solo.tests || []).slice(-1)[0];
    const soloNewer = ls && (!lm || String(ls.date) > String(lm.date));
    return Object.assign({}, main, soloNewer ? { ftp: solo.ftp, levels: solo.levels } : {}, { tests: tests.slice(-60) },
      !main.goal && solo.goal ? { goal: solo.goal } : {});   // a goal first set on the new device survives the merge
  }
  function mergeStates(x, y) {
    const [older, newer] = String((x && x.updatedAt) || '') <= String((y && y.updatedAt) || '') ? [x, y] : [y, x];
    const merged = Object.assign(defaultState(), newer);
    merged.profile = mergeProfile(Object.assign({}, older.profile, newer.profile));
    // `solo` marks a state that began on this device with no server copy to start from (a fresh
    // install, a second phone or a pad). Its profile is mostly untouched defaults, so when it
    // first meets the shared copy, the shared profile wins even though the solo one is newer
    // (days still merge as usual) — a new pad can't reset the weight, plan or FTP everywhere.
    const solo = x && x.solo && !(y && y.solo) ? x : y && y.solo && !(x && x.solo) ? y : null;
    if (solo) {
      const main = solo === x ? y : x;
      merged.profile = mergeProfile(Object.assign({}, main.profile, { ride: mergeRide(main.profile && main.profile.ride, solo.profile && solo.profile.ride) }));
    }
    delete merged.solo;   // merging is always with the shared copy: from here on it's linked
    merged.logs = Object.assign({}, older.logs, newer.logs);
    Object.keys(older.logs || {}).forEach((iso) => {
      if (newer.logs && newer.logs[iso] && older.logs[iso]) merged.logs[iso] = mergeDay(older.logs[iso], newer.logs[iso]);
    });
    merged.updatedAt = newer.updatedAt || older.updatedAt || null;
    return merged;
  }

  function fetchWithTimeout(url, opts, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    return fetch(url, Object.assign({ signal: ctrl.signal }, opts)).finally(() => clearTimeout(t));
  }
  function emptyLog() {
    return {
      aerobic: { done: false, minutes: 0, avgHR: null, type: '', km: null, kind: '' },   // kind: easy | long | tempo | intervals
      // GPS-recorded runs / rides (run-ui.js): [{ id, start, end, type, kind, sec, km, gain, splits, tail, poly, avgHR, src }]
      // — rolled up into `aerobic`; a manual cardio entry made alongside them is kept in aerobicManual
      runs: [],
      // smart-trainer rides (ride-ui.js): [{ id, start, end, wk: z2|z5|ramp, type, kind, sec, km, ftp, lvl, lvlNext,
      // rate, avgW, np, maxW, if, tss, kj, avgCad, avgHR, maxHR, best, dec, done, test, pw, hr, tg }] — rolled
      // into `aerobic` together with runs (pw / hr / tg = 5 s power · heart rate · target, ride-core enc)
      indoor: [],
      aerobicManual: null,
      strength: { done: false },   // set when a program session is finished
      // program sessions keyed by session id (UA / UB / LA / LB):
      // { start, end, ready, deload, blk, ex: { [exerciseId]: { slot, sets:[{w kg, r}|{w, t s}], n, p, tech, tw, tr, tt, eff } } }
      train: {},
      plan: null,   // per-day override of the weekly split ('UB', 'RUN_E', 'REST', …)
      cardioMode: null,   // per-day run / ride choice for a cardio day ('run' | 'ride'; null = the default in Training settings)
      body: {},     // weekly measurements, cm: { waist, chest, arm }
      // Mindfulness / Breathing (mind-core.js): done = daily goal met · sessions = timed sits [{ t, p, s }] ·
      // minutes = what a check without enough timed sessions stands for (the old one-tap check)
      mindfulness: { done: false, minutes: 10, sessions: [] },
      inversion: { done: false },   // inversion: legacy daily check, still set when the decomp inversion station is met
      decomp: { hang: 0, inv: 0, table: 0 },   // spine decompression: dead-hang reps done · inversion / table seconds done
      sleep: { hours: null, quality: 0 },
      weight: null,
      diet: { greens: false, fruit: false, fish: false, nuts: false, oliveOil: false, wholeGrains: false, noSugar: false, noProcessed: false, alcohol: 0 },
      meals: [],   // AI-estimated meals: [{ id, time, name, serving, kcal, protein_g, carbs_g, fat_g, fiber_g, confidence, items, notes }]
      water: { cups: 0 },   // 250 ml per cup; daily goal lives in profile.waterGoalCups
      stress: 0,
      smokeFree: false,
      lowerback: { sets: 0 },   // core circuit (kept this key for streak history)
      flarecare: { sets: 0 },   // back-flare relief routine circuit (shown while the Back flare switch is on)
      back: { pain: null, leg: null },   // daily back check while flaring: pain 0–10 · leg none | better | same | worse
      legs: { sets: 0 },
      tendon: { sets: 0 },
      massage: { sets: 0 },   // massage-gun recovery: 1 = one muscle worked
      neck: { sets: 0 },
      rx: { sets: 0, ex: {} },   // Rehab program (rx-core.js): timer rounds in all · per move { [id]: rounds }
      reps: { pushup: 0, squat: 0, pullup: 0, nordic: 0 },
      closed: {},
      notes: '',
    };
  }
  // deep-merge a stored log onto a fresh template so new fields always exist; keys this
  // version doesn't know are carried through, so an older client can't strip a newer field
  function normalizeLog(raw) {
    const base = emptyLog();
    if (!raw) return base;
    for (const k of Object.keys(raw)) if (!(k in base)) base[k] = raw[k];
    for (const k of Object.keys(emptyLog())) {
      if (raw[k] == null) continue;
      if (typeof base[k] === 'object' && !Array.isArray(base[k]) && base[k] !== null) {
        base[k] = Object.assign(base[k], raw[k]);
      } else {
        base[k] = raw[k];
      }
    }
    return base;
  }

  /* ------------------------------- store -------------------------------- */
  const Store = {
    state: defaultState(),
    _saveTimer: null,
    _online: true,
    listeners: [],

    onChange(fn) { this.listeners.push(fn); },
    emit() { this.listeners.forEach((f) => f(this.state)); },

    _serverStamp: null,   // the server updatedAt this client last synced from
    _dirty: false,

    _gen: 0,   // bumped by every save(); lets load() spot writes made while it was awaiting
    _races: [],   // one per load() in flight: { gen, days: ISO days written meanwhile, other: profile written }

    async load() {
      const N = window.Vital.Native;
      const race = { gen: this._gen, days: new Set(), other: false, all: false };
      this._races.push(race);
      if (N) await N.restoreServerUrl();

      // local candidate: localStorage, and (native) the durable Preferences
      // mirror — pick whichever copy is newer
      let local = null, rawLocal = null;
      try { rawLocal = localStorage.getItem('vital:data'); local = JSON.parse(rawLocal); }
      catch (e) {
        // unparseable bytes are still the best copy we have — keep them for a manual recovery
        try { if (rawLocal) localStorage.setItem('vital:data:corrupt', rawLocal); } catch (e2) {}
      }
      if (N && N.isNative) {
        const pref = await N.prefsGetData();
        if (pref && (!local || String(pref.updatedAt || '') > String(local.updatedAt || ''))) local = pref;
      }

      // server candidate — same-origin on web, configured server on native,
      // skipped entirely in standalone mode (no server configured)
      const api = N ? N.apiUrl('/api/data') : '/api/data';
      let server = null;
      if (api == null) {
        this._setOnline(false);
      } else {
        try {
          const r = await fetchWithTimeout(api, { cache: 'no-store' }, 5000);
          if (!r.ok) throw new Error('bad');
          server = await r.json();
          this._setOnline(true);
        } catch (e) {
          this._setOnline(false);
        }
      }
      // never step the base stamp backwards (a PUT may have finished while the GET was in flight)
      if (server && !(this._serverStamp && String(server.updatedAt || '') < String(this._serverStamp))) this._serverStamp = server.updatedAt || null;

      // resolve local vs server: identical stamps → server copy; diverged →
      // field-level merge (neither device's days are lost) and push the result
      let chosen = server || local;
      let needPush = false;
      if (local && server && String(local.updatedAt || '') !== String(server.updatedAt || '')) {
        try { localStorage.setItem('vital:data:presync', JSON.stringify(local)); } catch (e) {}   // safety net
        chosen = mergeStates(local, server);
        needPush = true;
      }
      // taps / trainer commits that landed while we were awaiting are newer than both
      // snapshots — carry those days (and the profile) over instead of dropping them
      this._races = this._races.filter((r) => r !== race);
      const raced = this._gen !== race.gen && chosen;
      if (raced && race.all) {
        chosen = this.state;   // an import / erase landed meanwhile — a whole-state replacement wins outright
      } else if (raced) {
        const live = this.state;
        chosen = Object.assign({}, chosen, { logs: Object.assign({}, chosen.logs) });
        // the tapped day keeps its newest sections but still takes strictly-newer sections the other device logged meanwhile
        race.days.forEach((iso) => { if (live.logs[iso]) chosen.logs[iso] = chosen.logs[iso] ? mergeDay(chosen.logs[iso], live.logs[iso]) : live.logs[iso]; });
        if (race.other) chosen.profile = live.profile;
      }
      if (chosen) {
        this.state = Object.assign(defaultState(), chosen);
        this.state.profile = mergeProfile(chosen.profile);
      }
      if (raced) this.save();   // fresh stamp + push, so the carried-over edits can't lose a later compare
      else {
        // nothing readable anywhere (fresh install, or both copies unparseable): leave the
        // stores alone instead of overwriting them with defaults — the first real save will write
        if (chosen) this._persistLocal();
        else this.state.solo = true;   // whatever gets logged here starts on its own (see mergeStates)
        if (needPush) { this._dirty = true; this._flush(); }
      }
      return this.state;
    },

    _persistLocal() {
      const json = JSON.stringify(this.state);
      try { localStorage.setItem('vital:data', json); } catch (e) {}
      const N = window.Vital.Native;
      if (N && N.isNative) N.prefsSetData(json);
    },

    _setOnline(v) {
      if (this._online !== v) { this._online = v; this.emit(); }   // topbar icon tracks reality
      else this._online = v;
    },

    // monotonic local stamp: strictly newer than whatever we last synced,
    // even if this device's clock is behind the server's
    _nextStamp() {
      const now = new Date().toISOString();
      const a = this.state.updatedAt || '', b = this._serverStamp || '';
      const prev = a > b ? a : b;
      const prevMs = Date.parse(prev);
      return (now > prev || !Number.isFinite(prevMs)) ? now : new Date(prevMs + 1).toISOString();
    },

    save(fromLog, stamp) {
      this.state.updatedAt = stamp || this._nextStamp();
      this._dirty = true;
      this._gen++;
      if (!fromLog) this._races.forEach((r) => { r.other = true; });
      this._persistLocal();
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => this._flush(), 500);
    },

    // immediate flush for app background/exit — the debounce timer dies with the page
    flushNow() {
      clearTimeout(this._saveTimer);
      if (this._dirty) this._flush({ keepalive: true });
    },

    // one PUT in flight at a time: a second one would carry a stale baseUpdatedAt, 409
    // against this client's own write and could revert the newer edit in the merge
    _flush(opts) {
      if (this._flushing) { this._flushAgain = true; return this._flushing; }
      this._flushing = this._flushOnce(opts).finally(() => {
        this._flushing = null;
        if (this._flushAgain) { this._flushAgain = false; if (this._dirty) this._flush(); }
      });
      return this._flushing;
    },

    async _flushOnce(opts) {
      opts = opts || {};
      const N = window.Vital.Native;
      const api = N ? N.apiUrl('/api/data') : '/api/data';
      if (api == null) { this._setOnline(false); return; }   // standalone — local only
      const sent = this.state.updatedAt;
      const body = JSON.stringify(Object.assign({}, this.state, { baseUpdatedAt: this._serverStamp, solo: undefined }));
      try {
        const r = await fetchWithTimeout(api, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body,
          // keepalive survives page teardown but caps the body at ~64KB
          keepalive: !!opts.keepalive && body.length < 60000,
        }, 8000);
        if (r.status === 409 && !opts.retried) {
          // another device wrote since our last sync — merge its state in and retry once
          const j = await r.json().catch(() => null);
          if (j && j.current) {
            this._serverStamp = j.current.updatedAt || null;
            const merged = mergeStates(this.state, j.current);
            this.state = Object.assign(defaultState(), merged);
            this.state.profile = mergeProfile(merged.profile);
            this._persistLocal();
            this.emit();
            return this._flushOnce({ retried: true });
          }
        }
        if (r.ok) {
          if (this.state.updatedAt === sent) this._dirty = false;   // a save() during the PUT still needs sending
          if (this.state.solo) { delete this.state.solo; this._persistLocal(); }   // the server took it: linked
          // adopt the server's authoritative stamp so both sides share one clock
          // (skip if another save() raced in while the request was in flight)
          const j = await r.json().catch(() => null);
          if (j && j.updatedAt) {
            this._serverStamp = j.updatedAt;
            if (this.state.updatedAt === sent) { this.state.updatedAt = j.updatedAt; this._persistLocal(); }
          }
        }
        this._setOnline(r.ok);
      } catch (e) { this._setOnline(false); }
    },

    /* --- profile --- */
    get profile() { return this.state.profile; },
    setProfile(patch) {
      Object.assign(this.state.profile, patch);
      this.save(); this.emit();
    },

    /* --- Favorites / food presets: quick-add meals that skip the photo+AI step --- */
    get presets() {
      if (!Array.isArray(this.state.profile.foodPresets)) this.state.profile.foodPresets = [];
      return this.state.profile.foodPresets;
    },
    isPreset(name) { const n = String(name || '').trim(); return !!n && this.presets.some((p) => p.name === n); },
    // store a meal's nutrition as a preset (dedupe by name so re-starring just refreshes it)
    addPreset(nutrition) {
      const name = String((nutrition && nutrition.name) || '').trim();
      if (!name) return null;
      const preset = Object.assign({}, nutrition, { name });
      delete preset.time; delete preset.hint; delete preset.confidence;   // these are per-logging, not per-preset
      const list = this.presets;
      const idx = list.findIndex((p) => p.name === name);
      preset.id = (idx >= 0 && list[idx].id) || ('p' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36));
      if (idx >= 0) list[idx] = preset; else list.push(preset);
      this.save(); this.emit();
      return preset;
    },
    removePreset(id) {
      const list = this.presets;
      const i = list.findIndex((p) => p.id === id);
      if (i >= 0) { list.splice(i, 1); this.save(); this.emit(); }
    },
    removePresetByName(name) {
      const n = String(name || '').trim();
      const list = this.presets;
      const i = list.findIndex((p) => p.name === n);
      if (i >= 0) { list.splice(i, 1); this.save(); this.emit(); }
    },

    /* --- logs --- */
    getLog(iso) { return normalizeLog(this.state.logs[iso]); },
    rawLog(iso) { return this.state.logs[iso]; },
    setLog(iso, patch) {
      const cur = this.getLog(iso);
      // shallow-merge nested objects too
      for (const k of Object.keys(patch)) {
        if (typeof patch[k] === 'object' && patch[k] !== null && !Array.isArray(patch[k]) && typeof cur[k] === 'object') {
          cur[k] = Object.assign({}, cur[k], patch[k]);
        } else cur[k] = patch[k];
      }
      const ts = this._nextStamp();
      // when this day / each section was last edited — mergeStates merges days by these
      cur._ts = ts;
      cur._tss = Object.assign({}, cur._tss);
      Object.keys(patch).forEach((k) => { cur._tss[k] = ts; });
      this.state.logs[iso] = cur;
      this._races.forEach((r) => r.days.add(iso));
      this.save(true, ts); this.emit();
    },

    /* ----------------------- derived computations ----------------------- */
    smokeFreeDays() {
      // a set quitDate counts even after the smoker flag is switched off
      if (!this.profile.quitDate) return null;
      return Math.max(0, diffDays(todayISO(), this.profile.quitDate));
    },
    bmi() {
      const h = this.profile.heightCm, w = this.latestWeight();
      if (!h || !w) return null;
      return w / Math.pow(h / 100, 2);
    },
    latestWeight() {
      const dates = Object.keys(this.state.logs).filter((d) => this.state.logs[d].weight != null).sort();
      if (dates.length) return this.state.logs[dates[dates.length - 1]].weight;
      return this.profile.startWeight;
    },

    // weekly aerobic minutes for the Mon-Sun week containing iso
    weekAerobicMinutes(iso) {
      return weekDates(iso || todayISO()).reduce((sum, d) => {
        const l = this.state.logs[d]; return sum + (l && l.aerobic ? Number(l.aerobic.minutes || 0) : 0);
      }, 0);
    },

    // every non-macro nutrient key (matches server analyze-food schema)
    microKeys() {
      return ['calcium_mg', 'iron_mg', 'magnesium_mg', 'zinc_mg', 'potassium_mg', 'vit_d_iu', 'vit_a_ug',
        'vit_c_mg', 'vit_b12_ug', 'folate_ug', 'vit_b6_mg', 'vit_e_mg', 'epa_dha_mg',
        'sodium_mg', 'added_sugar_g', 'saturated_fat_g',
        'iodine_ug', 'selenium_ug', 'vit_k_ug', 'choline_mg', 'thiamin_mg', 'riboflavin_mg', 'niacin_mg'];
    },

    // summed nutrition (macros + micros) across all logged meals for a day
    dayNutrition(iso) {
      const MK = this.microKeys();
      const meals = this.getLog(iso || todayISO()).meals || [];
      const out = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, count: meals.length, micros: {} };
      MK.forEach((k) => { out.micros[k] = 0; });
      meals.forEach((m) => {
        out.kcal += Number(m.kcal) || 0;
        out.protein += Number(m.protein_g) || 0;
        out.carbs += Number(m.carbs_g) || 0;
        out.fat += Number(m.fat_g) || 0;
        out.fiber += Number(m.fiber_g) || 0;
        MK.forEach((k) => { out.micros[k] += Number(m[k]) || 0; });
      });
      return out;
    },

    // personalized daily targets — ISSN protein (1.4–2.0 g/kg, more when cutting) + US DRI/RDA,
    // with athlete bumps for nutrients that matter most under training load.
    // Lean gain = maintenance +250 (the +200–300 band); kcalAdjust = accepted weekly check-ins;
    // a run / ride day (logged, or planned when iso is given) adds its cost back as carbs.
    nutritionTargets(iso) {
      const p = this.profile;
      const kg = this.latestWeight() || p.weightKg || 68;
      const lb = kg * 2.2046;
      const act = p.activityFactor || 16;
      const goal = p.nutritionGoal || 'lean-bulk';
      const maint = Math.round(lb * act / 50) * 50;
      let kcal, gPerKg;
      if (goal === 'cut') { kcal = maint - 400; gPerKg = 2.4; }
      else if (goal === 'recomp') { kcal = maint; gPerKg = 2.1; }
      else { kcal = maint + 250; gPerKg = 2.0; }               // lean-bulk
      const adjust = Number(p.kcalAdjust) || 0;
      kcal += adjust;
      const TR = window.Vital && window.Vital.Training;
      let cardioBonus = 0;
      if (iso && TR) {
        const log = this.getLog(iso);
        const dp = TR.dayPlan(iso, p, log);
        cardioBonus = TR.cardioKcal(log, kg, dp.type === 'cardio' ? dp.cardio : null);
      }
      const protein = Math.round(kg * gPerKg / 5) * 5;
      const fat = Math.round(kcal * 0.25 / 9 / 5) * 5;
      const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9 + cardioBonus) / 4 / 5) * 5);
      const kc = Math.round((kcal + cardioBonus) / 10) * 10;
      return {
        kcal: kc, protein, carbs, fat, fiber: 38, cardioBonus, kcalAdjust: adjust,
        waterCups: p.waterGoalCups || 12,
        // tier-3 daily upper limits (reverse-tracked). Saturated fat = 10% of calories.
        limits: { sodium_mg: 2300, added_sugar_g: 36, saturated_fat_g: Math.round(kc * 0.10 / 9), alcohol: 1 },
      };
    },

    // generic streak: consecutive days (ending today) where pred(log)===true
    streak(pred) {
      let n = 0, cur = todayISO();
      // allow today to be incomplete (don't break streak if today not done yet)
      if (!pred(this.getLog(cur))) cur = addDays(cur, -1);
      while (pred(this.getLog(cur))) { n++; cur = addDays(cur, -1); if (n > 999) break; }
      return n;
    },

    // adherence % over last n days for pred
    adherence(pred, n) {
      let hit = 0;
      for (let i = 0; i < n; i++) { if (pred(this.getLog(addDays(todayISO(), -i)))) hit++; }
      return hit / n;
    },

    // series of {date, value} over last n days (value via fn; null skips)
    series(fn, n) {
      const out = [];
      for (let i = n - 1; i >= 0; i--) {
        const iso = addDays(todayISO(), -i);
        out.push({ date: iso, value: fn(this.getLog(iso), iso) });
      }
      return out;
    },

    export() { return JSON.stringify(this.state, null, 2); },
    import(json) {
      const data = JSON.parse(json);
      // reject anything that isn't a Vital export BEFORE touching state — a
      // mis-picked file must not wipe the history (and then sync the wipe out)
      if (!data || typeof data !== 'object' || Array.isArray(data) ||
          typeof data.profile !== 'object' || data.profile === null ||
          typeof data.logs !== 'object' || data.logs === null) {
        throw new Error('not a Vital export');
      }
      this.state = Object.assign(defaultState(), data);
      this.state.profile = mergeProfile(data.profile);
      this._races.forEach((r) => { r.all = true; });   // a load() in flight must not resurrect the replaced logs
      this.save(); this.emit();
    },
    isOnline() { return this._online; },
    // 'server' = synced with a wellness server · 'standalone' = native app with
    // no server configured (local-only, not an error) · 'offline' = server
    // configured/expected but unreachable
    syncMode() {
      const N = window.Vital.Native;
      if (this._online) return 'server';
      if (N && N.isNative && !N.getServerUrl()) return 'standalone';
      return 'offline';
    },
  };

  // expose
  window.Vital = window.Vital || {};
  Object.assign(window.Vital, {
    Store, todayISO, isoFromDate, dateFromISO, addDays, diffDays, weekdayMon,
    weekDates, humanDate, emptyLog, WK,
  });
})();

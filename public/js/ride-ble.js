/* ============================================================
   ride-ble.js — the Bluetooth side of the indoor trainer: find and connect the smart
   trainer (Wahoo KICKR or any FTMS trainer) and an optional heart-rate
   source, read power / cadence / heart rate, and hold an ERG target.

   Two transports, one link shape { id, name, has, notify, write, close }:
   - web: navigator.bluetooth (Chrome / Edge on a Mac or Android; needs
     https or localhost — Safari and iPhone browsers have no Web Bluetooth)
   - app: the Capacitor Bluetooth LE plugin (public/vendor/ble.js, loaded
     only inside the Android app)
   plus a simulated trainer + heart rate for trying the screens without a bike.

   Control: FTMS (the standard; current KICKR firmware) when the trainer has
   its control point, else Wahoo's own trainer characteristic (older KICKR
   firmware), else power-only (the screen still shows targets to ride by).
   ============================================================ */
(function () {
  'use strict';

  const V = window.Vital;
  const RC = V.RideCore;
  const U = RC.UUID;
  const DEV_KEY = 'vital:ride-devices';   // this device's last trainer / HR (ids are per phone, so not synced)

  // the latest readings; ride-ui.js samples them every second
  const Live = { power: null, cadence: null, speed: null, hr: null, tPower: 0, tCad: 0, tHr: 0, hrSrc: null };
  const slots = { trainer: null, hr: null };   // { link, proto, name, state, wantW, sentW, ... }
  const listeners = [], dataListeners = [];
  const emit = () => listeners.slice().forEach((f) => { try { f(); } catch (e) {} });
  const sub = (list) => (f) => { list.push(f); return () => { const i = list.indexOf(f); if (i >= 0) list.splice(i, 1); }; };
  const now = () => Date.now();

  const native = () => !!(V.Native && V.Native.isNative);
  function support() {
    if (native()) return V.Native.platform === 'android' ? { ok: true, via: 'app' } : { ok: false, why: 'The iOS app does not support Bluetooth trainers yet · use the Android app or Chrome on a computer' };
    if (!navigator.bluetooth) return { ok: false, why: 'This browser has no Web Bluetooth — use Chrome / Edge on a computer or Android, or the Vital Android app (Safari / iPhone are not supported)' };
    if (!window.isSecureContext) return { ok: false, why: 'Browsers only allow Bluetooth over https or on localhost — open http://localhost:9999 on the computer running the server, or use the Vital Android app' };
    return { ok: true, via: 'web' };
  }

  function remembered() { try { return JSON.parse(localStorage.getItem(DEV_KEY)) || {}; } catch (e) { return {}; } }
  function remember(kind, d) {
    const all = remembered();
    if (d) all[kind] = d; else delete all[kind];
    try { localStorage.setItem(DEV_KEY, JSON.stringify(all)); } catch (e) {}
  }

  /* ------------------------------ web transport ------------------------------ */
  const FILTERS = {
    trainer: { filters: [{ services: [U.FTMS] }, { services: [U.CPS] }, { namePrefix: 'KICKR' }], optionalServices: [U.FTMS, U.CPS, U.DIS] },
    hr: { filters: [{ services: [U.HRS] }], optionalServices: [U.HRS] },
  };
  async function webLink(kind, device, onDrop) {
    const server = await device.gatt.connect();
    const chars = {};
    for (const s of kind === 'trainer' ? [U.FTMS, U.CPS] : [U.HRS]) {
      try {
        const svc = await server.getPrimaryService(s);
        (await svc.getCharacteristics()).forEach((c) => { chars[s + '|' + c.uuid.toLowerCase()] = c; });
      } catch (e) { /* the trainer doesn't have this service */ }
    }
    const drop = () => onDrop();
    device.addEventListener('gattserverdisconnected', drop);
    let q = Promise.resolve();   // GATT allows one operation at a time
    const serial = (fn) => (q = q.then(fn, fn));
    return {
      id: device.id, name: device.name || (kind === 'hr' ? 'Heart rate' : 'Trainer'), device,
      has: (s, c) => !!chars[s + '|' + c],
      notify: (s, c, cb) => serial(async () => {
        const ch = chars[s + '|' + c];
        ch.addEventListener('characteristicvaluechanged', (e) => cb(e.target.value));
        await ch.startNotifications();
      }),
      write: (s, c, bytes) => serial(() => chars[s + '|' + c].writeValueWithResponse(Uint8Array.from(bytes))),
      close: () => { device.removeEventListener('gattserverdisconnected', drop); try { device.gatt.disconnect(); } catch (e) {} },
    };
  }
  async function webPick(kind) { return navigator.bluetooth.requestDevice(FILTERS[kind]); }
  async function webKnown(id) {
    if (!navigator.bluetooth.getDevices) return null;
    try { return (await navigator.bluetooth.getDevices()).find((d) => d.id === id) || null; } catch (e) { return null; }
  }

  /* ------------------------------ app transport ------------------------------ */
  // the plugin's own English errors, said the way the screen says things
  const APP_ERR = [
    [/Permission denied/i, 'No Bluetooth permission · go to Settings → Apps → Vital → Permissions and allow "Nearby devices"'],
    [/not supported|not available/i, 'This device has no Bluetooth Low Energy'],
    [/Not connected|timeout|timed out|Connection failed|disconnected/i, "Can't connect · is the trainer awake (give the pedals a turn)? Close Zwift / the Wahoo app first"],
  ];
  const appErr = (e) => {
    const m = String((e && e.message) || e);
    const hit = APP_ERR.find(([re]) => re.test(m));
    return hit ? new Error(hit[1]) : e;
  };
  // Android ≤ 11 only finds Bluetooth devices with Location switched on (12+ asks for Nearby devices instead)
  const oldAndroid = () => { const m = /Android (\d+)/.exec(navigator.userAgent); return !!m && Number(m[1]) < 12; };
  let bleReady = null;
  function loadBle() {
    if (bleReady) return bleReady;
    bleReady = new Promise((res, rej) => {
      if (window.VitalBle) return res(window.VitalBle.BleClient);
      const s = document.createElement('script');
      s.src = '/vendor/ble.js';
      s.onload = () => (window.VitalBle ? res(window.VitalBle.BleClient) : rej(new Error('Bluetooth module failed to load')));
      s.onerror = () => rej(new Error('Bluetooth module failed to load'));
      document.head.appendChild(s);
    }).then(async (BC) => {
      // neverForLocation (with the matching manifest flag): Android 12+ asks only for Nearby devices, not location
      await BC.initialize({ androidNeverForLocation: true });
      BC.setDisplayStrings({ scanning: 'Searching…', cancel: 'Cancel', availableDevices: 'Tap to connect', noDeviceFound: 'None found · turn the pedals to wake the trainer' }).catch(() => {});
      return BC;
    });
    bleReady.catch(() => { bleReady = null; });
    return bleReady.catch((e) => { throw appErr(e); });
  }
  // Bluetooth switched off → the system's "turn on Bluetooth?" prompt; old Android also needs Location on
  async function appReady() {
    const BC = await loadBle();
    if (!(await BC.isEnabled())) {
      try { await BC.requestEnable(); } catch (e) { throw new Error('Bluetooth is off · turn it on and connect again'); }
      if (!(await BC.isEnabled())) throw new Error('Bluetooth is off · turn it on and connect again');
    }
    if (oldAndroid() && !(await BC.isLocationEnabled().catch(() => true))) {
      BC.openLocationSettings().catch(() => {});
      throw new Error('This device runs Android 11 or older: turn on Location first to find Bluetooth devices');
    }
    return BC;
  }
  async function appLink(kind, dev, onDrop) {
    const BC = await loadBle();
    try { await BC.connect(dev.deviceId, () => onDrop(), { timeout: 15000 }); } catch (e) { throw appErr(e); }
    const chars = {};
    try {
      (await BC.getServices(dev.deviceId)).forEach((s) => (s.characteristics || []).forEach((c) => { chars[s.uuid.toLowerCase() + '|' + c.uuid.toLowerCase()] = true; }));
    } catch (e) { BC.disconnect(dev.deviceId).catch(() => {}); throw appErr(e); }
    return {
      id: dev.deviceId, name: dev.name || (kind === 'hr' ? 'Heart rate' : 'Trainer'),
      has: (s, c) => !!chars[s + '|' + c],
      notify: (s, c, cb) => BC.startNotifications(dev.deviceId, s, c, cb),
      write: (s, c, bytes) => BC.write(dev.deviceId, s, c, new DataView(Uint8Array.from(bytes).buffer)),
      close: () => BC.disconnect(dev.deviceId).catch(() => {}),
    };
  }
  async function appPick(kind) {
    const BC = await appReady();
    // one scan filter per service = either one matches (KICKR advertises Cycling Power, newer firmware FTMS too)
    return BC.requestDevice({ services: kind === 'trainer' ? [U.FTMS, U.CPS] : [U.HRS] });
  }

  /* ------------------------------ simulator ------------------------------ */
  // a rider with a 250 W FTP who holds ~88 rpm, and can't hold more than 125 % for long
  // (so a ramp test ends on its own); heart rate follows power with a slow lag and drifts
  // Its packets come from a page timer, which Chrome slows to once a minute behind another app;
  // pump() steps it from the Android ride bar's native beat instead (a real trainer's packets are
  // Bluetooth events and need nothing).
  const SIM = { ftp: 250, map: 330 };
  const simSteps = new Set();
  function simLink(kind) {
    const subs = [];
    let target = 0, power = 0, hr = 62, t0 = now(), over = 0, timer = null;
    const pedal = () => (window.__rideSimStop ? 0 : 1);   // tests can stop the simulated legs
    const step = () => {
      const legs = pedal();
      const tgt = legs ? Math.max(target, 90) : 0;
      if (tgt > SIM.map) over += 1; else over = Math.max(0, over - 2);
      const fading = over > 50;   // ~12 s above MAP and the legs give out
      power += ((fading ? tgt * 0.7 : tgt) - power) * 0.35;
      const p = Math.max(0, Math.round(power + (legs ? (Math.random() - 0.5) * 14 : 0)));
      const cad = legs ? Math.round((fading ? 52 : 88) + (Math.random() - 0.5) * 6) : 0;
      const drift = (now() - t0) / 60000 * 0.15;
      const hrT = legs ? 58 + (p / SIM.ftp) * 105 + drift : 60;
      hr += (hrT - hr) * 0.04;
      subs.forEach(([k, cb]) => cb(k === 'bike' ? { power: p, cadence: cad, speed: legs ? 18 + p / 12 : 0 } : { hr: Math.round(hr) }));
    };
    timer = setInterval(step, 250);
    simSteps.add(step);
    return {
      id: 'sim-' + kind, name: kind === 'hr' ? 'Simulated HR' : 'Simulated trainer', sim: true,
      has: () => false,
      simOn: (k, cb) => subs.push([k, cb]),
      simTarget: (w) => { target = w; },
      notify: async () => {}, write: async () => {},
      close: () => { clearInterval(timer); simSteps.delete(step); },
    };
  }
  const pump = () => simSteps.forEach((f) => f());

  /* ------------------------------ trainer protocol ------------------------------ */
  function onBike(r, src) {
    const t = now();
    if (r.power != null) { Live.power = Math.max(0, r.power); Live.tPower = t; }
    if (r.cadence != null) { Live.cadence = r.cadence; Live.tCad = t; }
    if (r.speed != null) Live.speed = r.speed;
    // heart rate relayed by the trainer only when no heart-rate device is connected
    if (r.hr > 0 && !(slots.hr && slots.hr.state === 'on')) { Live.hr = r.hr; Live.tHr = t; Live.hrSrc = 'trainer'; }
    if (src) Live.src = src;
    dataListeners.slice().forEach((f) => { try { f(); } catch (e) {} });
  }
  async function setupTrainer(slot) {
    const L = slot.link;
    if (L.sim) {
      slot.proto = 'sim';
      L.simOn('bike', (r) => onBike(r, 'sim'));
      return;
    }
    let lastCrank = null, lastCrankAt = 0;
    const cps = (dv) => {
      const r = RC.parseCyclingPower(dv);
      const c = RC.crankCadence(lastCrank, r);
      if (c != null) { r.cadence = c; lastCrankAt = now(); }
      else if (r.crankRevs != null && now() - lastCrankAt > 2500) r.cadence = 0;   // no crank event for 2.5 s = stopped
      else delete r.cadence;
      if (r.crankRevs != null && (!lastCrank || r.crankRevs !== lastCrank.crankRevs)) lastCrank = r;
      onBike(r, 'cps');
    };
    if (L.has(U.FTMS, U.FTMS_CP)) {
      slot.proto = 'ftms';
      // the control point only accepts writes once its indications are on
      await L.notify(U.FTMS, U.FTMS_CP, (dv) => {
        const rep = RC.parseFtmsReply(dv);
        if (rep && !rep.ok && rep.op === 0x05) slot.err = 'Trainer rejected the power target';
        if (rep && !rep.ok && rep.op === 0x00) slot.err = 'Another app is controlling the trainer (close Zwift / the Wahoo app and retry)';
      });
      if (L.has(U.FTMS, U.IBD)) await L.notify(U.FTMS, U.IBD, (dv) => onBike(RC.parseIndoorBike(dv), 'ftms'));
      else if (L.has(U.CPS, U.CPM)) await L.notify(U.CPS, U.CPM, cps);
      await L.write(U.FTMS, U.FTMS_CP, RC.FTMS.requestControl());
      await L.write(U.FTMS, U.FTMS_CP, RC.FTMS.start()).catch(() => {});
    } else if (L.has(U.CPS, U.WAHOO_CP)) {
      slot.proto = 'wahoo';
      await L.notify(U.CPS, U.WAHOO_CP, () => {}).catch(() => {});
      if (L.has(U.CPS, U.CPM)) await L.notify(U.CPS, U.CPM, cps);
      await L.write(U.CPS, U.WAHOO_CP, RC.WAHOO.unlock()).catch(() => {});
    } else if (L.has(U.CPS, U.CPM)) {
      slot.proto = 'power';   // a power source without resistance control
      await L.notify(U.CPS, U.CPM, cps);
    } else {
      throw new Error('This device sends no power data (not a smart trainer?)');
    }
  }
  async function setupHr(slot) {
    const L = slot.link;
    if (L.sim) { L.simOn('hr', (r) => { Live.hr = r.hr; Live.tHr = now(); Live.hrSrc = 'hr'; }); return; }
    await L.notify(U.HRS, U.HRM, (dv) => {
      const h = RC.parseHeartRate(dv);
      if (h > 0) { Live.hr = h; Live.tHr = now(); Live.hrSrc = 'hr'; }
    });
  }

  // ERG: only the newest target matters, so writes coalesce instead of queueing up
  async function pumpErg(slot) {
    if (slot.pumping) return;
    slot.pumping = true;
    try {
      while (slot.state === 'on' && slot.wantW != null && slot.wantW !== slot.sentW) {
        const w = slot.wantW;
        const L = slot.link;
        if (slot.proto === 'sim') L.simTarget(w);
        else if (slot.proto === 'ftms') await L.write(U.FTMS, U.FTMS_CP, RC.FTMS.setPower(w));
        else if (slot.proto === 'wahoo') await L.write(U.CPS, U.WAHOO_CP, RC.WAHOO.setErg(w));
        slot.sentW = w;
      }
    } catch (e) {
      slot.err = "Power target didn't send · retrying";
      slot.sentW = null;
      setTimeout(() => pumpErg(slot), 1500);
    }
    slot.pumping = false;
  }
  function setErg(w) {
    const s = slots.trainer;
    if (!s) return;
    s.wantW = Math.max(0, Math.round(w));
    pumpErg(s);
  }
  // let the flywheel go after a ride (FTMS reset ends ERG; older Wahoo firmware keeps the
  // last target until the app disconnects, so it is set low)
  async function releaseErg() {
    const s = slots.trainer;
    if (!s || s.state !== 'on') return;
    s.wantW = null;
    try {
      if (s.proto === 'ftms') await s.link.write(U.FTMS, U.FTMS_CP, RC.FTMS.reset());
      else if (s.proto === 'wahoo') await s.link.write(U.CPS, U.WAHOO_CP, RC.WAHOO.setErg(60));
      else if (s.proto === 'sim') s.link.simTarget(0);
    } catch (e) {}
    s.sentW = null;
  }

  /* ------------------------------ connect / reconnect ------------------------------ */
  async function open(kind, how) {
    const sup = support();
    if (how !== 'sim' && !sup.ok) throw new Error(sup.why);
    const prev = slots[kind];
    if (prev) { prev.closing = true; prev.link.close(); }
    const slot = { kind, state: 'connecting', name: '', proto: null, err: null, wantW: prev ? prev.wantW : null, sentW: null };
    slots[kind] = slot;
    emit();
    try {
      let dev = null;
      if (how === 'sim') slot.link = simLink(kind);
      else if (sup.via === 'web') {
        // the last device straight away where the browser allows it, else the chooser
        const known = how === 'known' && remembered()[kind];
        dev = known ? await webKnown(known.id) : null;
        if (!dev) dev = await webPick(kind);
        slot.dev = dev;
        slot.link = await webLink(kind, dev, () => dropped(slot));
      } else {
        // the last device straight away by its address; if it doesn't answer, the scan list
        const known = how === 'known' && remembered()[kind];
        if (known) {
          await appReady();
          dev = { deviceId: known.id, name: known.name };
          slot.link = await appLink(kind, dev, () => dropped(slot)).catch(() => null);
        }
        if (!slot.link) {
          dev = await appPick(kind);
          slot.link = await appLink(kind, dev, () => dropped(slot));
        }
        slot.dev = dev;
      }
      slot.name = slot.link.name;
      if (kind === 'trainer') await setupTrainer(slot); else await setupHr(slot);
      slot.state = 'on';
      if (!slot.link.sim) remember(kind, { id: slot.link.id, name: slot.name });
      emit();
      if (slot.wantW != null) pumpErg(slot);
      return slot;
    } catch (e) {
      if (slots[kind] === slot) slots[kind] = null;
      try { slot.link && slot.link.close(); } catch (e2) {}
      emit();
      throw e;
    }
  }
  // a dropped trainer mid-ride retries by itself (the same device needs no new pick)
  function dropped(slot) {
    // only a link that was up counts (a failed connect can also report a disconnect; open() handles that)
    if (slot.closing || slots[slot.kind] !== slot || slot.state !== 'on') return;
    slot.state = 'lost';
    slot.sentW = null;
    if (slot.kind === 'hr') { Live.hr = null; }
    emit();
    let tries = 0;
    const retry = async () => {
      if (slots[slot.kind] !== slot || slot.closing || slot.state === 'on') return;
      tries++;
      try {
        slot.link.close();
        slot.link = slot.dev && slot.dev.gatt ? await webLink(slot.kind, slot.dev, () => dropped(slot)) : await appLink(slot.kind, slot.dev, () => dropped(slot));
        if (slot.kind === 'trainer') await setupTrainer(slot); else await setupHr(slot);
        slot.state = 'on';
        slot.err = null;
        emit();
        if (slot.wantW != null) pumpErg(slot);
      } catch (e) {
        if (tries < 40) setTimeout(retry, 3000);
        else { slot.state = 'off'; emit(); }
      }
    };
    setTimeout(retry, 1500);
  }
  function close(kind) {
    const s = slots[kind];
    if (!s) return;
    s.closing = true;
    s.link && s.link.close();
    slots[kind] = null;
    if (kind === 'hr') Live.hr = null;
    if (kind === 'trainer') Object.assign(Live, { power: null, cadence: null, speed: null });
    emit();
  }
  function forget(kind) { close(kind); remember(kind, null); }

  // what the screen shows for a slot
  function status(kind) {
    const s = slots[kind];
    if (!s) return { state: 'off', name: (remembered()[kind] || {}).name || '' };
    return { state: s.state, name: s.name, proto: s.proto, err: s.err, sim: !!(s.link && s.link.sim) };
  }
  // readings older than 3 s count as gone (a stopped flywheel stops sending)
  function read() {
    const t = now();
    return {
      power: t - Live.tPower < 3000 ? Live.power : 0,
      cadence: t - Live.tCad < 3000 ? Live.cadence : (t - Live.tPower < 3000 && Live.power === 0 ? 0 : null),
      hr: t - Live.tHr < 5000 ? Live.hr : null,
      speed: t - Live.tPower < 3000 ? Live.speed : 0,
    };
  }
  const PROTO = { ftms: 'ERG · FTMS', wahoo: 'ERG · Wahoo', power: 'Power only (no resistance control)', sim: 'Simulated · ERG' };

  V.RideBLE = { support, open, close, forget, status, read, setErg, releaseErg, remembered, onChange: sub(listeners), onData: sub(dataListeners), PROTO, SIM, pump, isSim: () => !!(slots.trainer && slots.trainer.link && slots.trainer.link.sim) };
})();

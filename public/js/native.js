/* ============================================================
   native.js — Capacitor (Android / iOS app) bridge
   Loaded on every platform; every helper degrades to a no-op
   in a plain browser so the web app keeps working unchanged.
   In the native app there is no same-origin server, so the API
   base becomes a user-configurable server URL (Me tab), and
   state is mirrored into durable native Preferences storage
   (WebView localStorage can be evicted; health data must not).
   ============================================================ */
(function () {
  'use strict';

  const C = window.Capacitor;
  const isNative = !!(C && C.isNativePlatform && C.isNativePlatform());
  const platform = (C && C.getPlatform && C.getPlatform()) || 'web';   // 'android' | 'ios' | 'web'
  const plugin = (name) => (C && C.Plugins && C.Plugins[name]) || null;

  const SERVER_KEY = 'vital:server';

  function getServerUrl() {
    if (!isNative) return '';
    try { return (localStorage.getItem(SERVER_KEY) || '').trim(); } catch (e) { return ''; }
  }
  function setServerUrl(url) {
    url = String(url || '').trim().replace(/\/+$/, '');
    // scheme-less input ("192.168.1.5:9999") would make apiUrl produce relative
    // garbage and brick sync silently — normalize the way testServer expects
    if (url && !/^https?:\/\//i.test(url)) url = 'http://' + url;
    try {
      if (url) localStorage.setItem(SERVER_KEY, url);
      else localStorage.removeItem(SERVER_KEY);
    } catch (e) {}
    const p = plugin('Preferences');
    if (p) p.set({ key: SERVER_KEY, value: url }).catch(() => {});
    return url;
  }
  // restore the server URL from durable storage if localStorage was wiped
  async function restoreServerUrl() {
    if (!isNative || getServerUrl()) return;
    const p = plugin('Preferences');
    if (!p) return;
    try {
      const r = await p.get({ key: SERVER_KEY });
      if (r && r.value) localStorage.setItem(SERVER_KEY, r.value);
    } catch (e) {}
  }

  // API base resolution: web → same-origin relative path;
  // native → configured server, or null when standalone (no server set).
  function apiUrl(path) {
    if (!isNative) return path;
    const base = getServerUrl();
    return base ? base + path : null;
  }

  /* ---- durable state mirror (native Preferences) ---- */
  async function prefsGetData() {
    const p = plugin('Preferences');
    if (!p) return null;
    try {
      const r = await p.get({ key: 'vital:data' });
      return r && r.value ? JSON.parse(r.value) : null;
    } catch (e) { return null; }
  }
  function prefsSetData(json) {
    const p = plugin('Preferences');
    if (p) p.set({ key: 'vital:data', value: json }).catch(() => {});
  }

  /* ---- generic durable mirror helpers (native Preferences) ---- */
  async function prefsGet(key) {
    const p = plugin('Preferences');
    if (!p) return null;
    try { const r = await p.get({ key }); return r && r.value != null ? r.value : null; } catch (e) { return null; }
  }
  function prefsSet(key, value) {
    const p = plugin('Preferences');
    if (!p) return;
    (value == null ? p.remove({ key }) : p.set({ key, value })).catch(() => {});
  }

  /* ---- direct AI endpoint (Me → AI food estimation) ---- */
  // { baseUrl, apiKey, model }: lets 📷 / ✏️ estimates run from this device against an
  // OpenAI-compatible endpoint, so the phone no longer depends on the Mac server for
  // them. Kept in this WebView's localStorage ONLY — never in the synced state and
  // never in the Preferences mirror, because CapacitorStorage.xml is what Android backs
  // up / transfers and what scripts/ship.sh snapshots. Re-entered after a restore.
  const AI_KEY = 'vital:ai';
  function getAiConfig() {
    let c = null;
    try { c = JSON.parse(localStorage.getItem(AI_KEY) || 'null'); } catch (e) {}
    c = c && typeof c === 'object' ? c : {};
    // provider: 'openai' = any OpenAI-compatible Chat Completions endpoint (nutrition-ai.js)
    //           'anthropic' = Claude via the Anthropic SDK (claude-ai.js)
    const provider = c.provider === 'anthropic' ? 'anthropic' : 'openai';
    return { provider, baseUrl: String(c.baseUrl || ''), apiKey: String(c.apiKey || ''), model: String(c.model || '') };
  }
  function setAiConfig(cfg) {
    cfg = cfg || {};
    const NA = window.Vital && window.Vital.NutritionAI;
    const baseUrl = NA ? NA.normalizeBaseUrl(cfg.baseUrl) : String(cfg.baseUrl || '').trim();
    const out = { provider: cfg.provider === 'anthropic' ? 'anthropic' : 'openai', baseUrl, apiKey: String(cfg.apiKey || '').trim(), model: String(cfg.model || '').trim() };
    const json = out.apiKey || out.baseUrl || out.model ? JSON.stringify(out) : null;
    try { if (json) localStorage.setItem(AI_KEY, json); else localStorage.removeItem(AI_KEY); } catch (e) {}
    if (isNative) prefsSet(AI_KEY, null);   // scrub any mirrored copy (see above)
    return out;
  }

  /* ---- status bar follows the app theme ---- */
  function setStatusBarTheme(theme) {
    const sb = plugin('StatusBar');
    if (!sb) return;
    const dark = theme !== 'light';
    // Style.Dark = light icons on a dark background
    sb.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
    if (sb.setBackgroundColor) sb.setBackgroundColor({ color: dark ? '#0a0d12' : '#f3f5f8' }).catch(() => {});
  }

  /* ---- Android hardware back button ---- */
  function onBackButton(handler) {
    const app = plugin('App');
    if (!app || !app.addListener) return;
    app.addListener('backButton', () => {
      const exit = handler();
      if (exit && app.exitApp) app.exitApp();
    });
  }

  /* ---- keep the screen on ---- */
  // Two reasons to hold it. (1) A guided session is running — keepAwake(true) … keepAwake(false):
  // the user is hanging from a bar / lying inverted and can't touch the phone, and a
  // screen that sleeps takes the countdown beeps with it. (2) This device is set to stay
  // on whenever Vital is open (awakePref): a pad on a stand is the training screen, and
  // between sessions — picking a ride, pairing the trainer, reading the plan — the system
  // timeout (30 s on the pad) would dim and lock it. Android's own "Stay awake" developer
  // option only works while charging.
  // Native: the in-app KeepAwake plugin (FLAG_KEEP_SCREEN_ON, see KeepAwakePlugin.java).
  // Web: the Screen Wake Lock API — the browser drops that lock whenever the page is
  // hidden, so it's re-requested on return while a session still wants it.
  const AWAKE_KEY = 'vital:awake';   // per device: 'on' | 'off'; unset = on for a pad, off for a phone
  const isPad = () => { try { return Math.min(screen.width, screen.height) >= 600; } catch (e) { return false; } };
  // the app only: in a desktop browser every screen is "pad-sized", and a tab must not pin the monitor on
  const canStayAwake = () => !!plugin('KeepAwake');
  function awakePref() {
    if (!canStayAwake()) return false;
    let v = null;
    try { v = localStorage.getItem(AWAKE_KEY); } catch (e) {}
    return v === 'on' || (v !== 'off' && isPad());
  }
  function setAwakePref(on) {
    try { localStorage.setItem(AWAKE_KEY, on ? 'on' : 'off'); } catch (e) {}
    applyAwake();
  }
  let wantAwake = false, wakeLock = null, wakePending = false;
  async function requestWakeLock() {
    if (wakeLock || wakePending || !navigator.wakeLock) return;
    wakePending = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!wantAwake) { lock.release().catch(() => {}); return; }   // session ended while we waited
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch (e) {
    } finally { wakePending = false; }
  }
  // a session ending (keepAwake(false)) never releases a screen the device setting holds
  function applyAwake() {
    const on = wantAwake || awakePref();
    if (!on && wakeLock) { const l = wakeLock; wakeLock = null; l.release().catch(() => {}); }
    const ka = plugin('KeepAwake');
    if (ka) {
      try { (on ? ka.keepAwake() : ka.allowSleep()).catch(() => { if (wantAwake) requestWakeLock(); }); return; } catch (e) {}
    }
    if (on) requestWakeLock();
  }
  function keepAwake(on) {
    wantAwake = !!on;
    applyAwake();
  }
  // false on e.g. the LAN http:// PWA — the Wake Lock API needs a secure context
  function canKeepAwake() { return !!plugin('KeepAwake') || 'wakeLock' in navigator; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && wantAwake && !plugin('KeepAwake')) requestWakeLock(); });
  if (awakePref()) applyAwake();   // from launch, not from the first session

  /* ---- which build is installed (shown in the Me tab so an update can be confirmed) ---- */
  async function buildInfo() {
    const app = plugin('App');
    if (!isNative || !app || !app.getInfo) return null;
    try {
      const i = await app.getInfo();
      return { version: String(i.version || ''), build: String(i.build || '') };
    } catch (e) { return null; }
  }

  async function testServer(url) {
    url = String(url || '').trim().replace(/\/+$/, '');
    if (url && !/^https?:\/\//i.test(url)) url = 'http://' + url;
    if (!/^https?:\/\/[^\s\/]+$/.test(url)) throw new Error('Invalid address. Example: http://192.168.1.5:9999');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    try {
      const r = await fetch(url + '/api/health', { cache: 'no-store', signal: ctrl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!j.ok) throw new Error('Unexpected response');
      return true;
    } finally {
      clearTimeout(t);
    }
  }

  window.Vital = window.Vital || {};
  window.Vital.Native = {
    isNative, platform, getServerUrl, setServerUrl, restoreServerUrl,
    apiUrl, prefsGetData, prefsSetData, prefsGet, prefsSet, getAiConfig, setAiConfig,
    setStatusBarTheme, onBackButton, keepAwake, canKeepAwake, canStayAwake, awakePref, setAwakePref, buildInfo, testServer,
  };
})();

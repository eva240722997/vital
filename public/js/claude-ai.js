/* ============================================================
   claude-ai.js — meal estimation on Claude (default: Claude Sonnet 5.5)
   through the official Anthropic SDK. Same contract as nutrition-ai.js
   (the OpenAI-compatible path): takes { image | text, hint } and resolves
   to the normalized nutrition object.

   Claude Sonnet 5.5 rejects a forced tool_choice, so the fixed shape comes
   from structured outputs (output_config.format) instead of a tool call.

   UMD, like nutrition-ai.js: the phone / browser calls it directly
   (window.Vital.ClaudeAI; the SDK is shipped as public/vendor/anthropic-sdk.js,
   built by `npm run vendor:anthropic`, and loaded on first use), and
   server.js require()s it for /api/analyze-food (SDK from node_modules).
   ============================================================ */
(function (root, factory) {
  const inNode = typeof module === 'object' && module.exports;
  const C = factory(root, inNode);
  if (inNode) module.exports = C;
  else { root.Vital = root.Vital || {}; root.Vital.ClaudeAI = C; }
})(typeof self !== 'undefined' ? self : this, function (root, inNode) {
  'use strict';

  const DEFAULT_MODEL = 'claude-sonnet-5-5';
  const DEFAULT_BASE = 'https://api.anthropic.com';
  const SDK_SRC = '/vendor/anthropic-sdk.js';
  // models that take output_config.effort (Haiku 4.5 and older Sonnets reject it)
  const EFFORT_OK = /^claude-(?:(?:fable|mythos|opus|sonnet)-(?:[5-9])|opus-4-[5-8]|sonnet-4-6)/;

  const NA = () => (inNode ? require('./nutrition-ai.js') : root.Vital.NutritionAI);

  let sdkPromise = null;
  function loadSdk() {
    if (inNode) {
      try { return Promise.resolve(require('@anthropic-ai/sdk').default); }
      catch (e) { return Promise.reject(new Error('Claude needs the official Anthropic SDK: run npm install in the project folder')); }
    }
    if (root.AnthropicSDK) return Promise.resolve(root.AnthropicSDK);
    if (!sdkPromise) {
      sdkPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = SDK_SRC;
        s.async = true;
        s.onload = () => (root.AnthropicSDK ? resolve(root.AnthropicSDK) : reject(new Error('Anthropic SDK failed to load')));
        s.onerror = () => { sdkPromise = null; reject(new Error('Anthropic SDK failed to load')); };
        document.head.appendChild(s);
      });
    }
    return sdkPromise;
  }

  // Structured outputs need additionalProperties:false on every object; requiring every
  // field also guarantees the full nutrient set comes back (0 where a nutrient is absent).
  function strict(node) {
    if (Array.isArray(node)) return node.map(strict);
    if (!node || typeof node !== 'object') return node;
    const out = {};
    Object.keys(node).forEach((k) => { out[k] = strict(node[k]); });
    if (out.type === 'object' && out.properties) {
      out.additionalProperties = false;
      out.required = Object.keys(out.properties);
    }
    return out;
  }
  let schemaCache = null;
  const schema = () => (schemaCache = schemaCache || strict(NA().NUTRITION_SCHEMA));

  function imageBlock(dataUrl) {
    const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/.exec(String(dataUrl || ''));
    if (!m) throw new Error('Unsupported image format');
    return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
  }

  function isFirstParty(baseUrl) {
    try { return /(^|\.)anthropic\.com$/i.test(new URL(baseUrl).hostname); } catch (e) { return false; }
  }

  // Messages API parameters for one estimate (exported so tests can check the contract)
  function buildParams(opts) {
    const n = NA();
    const model = opts.model || DEFAULT_MODEL;
    const text = { type: 'text', text: n.userPrompt(opts) };
    const params = {
      model,
      max_tokens: 16000,   // thinking counts toward it; the JSON itself is ~1–2K tokens
      system: n.SYSTEM_PROMPT,
      messages: [{ role: 'user', content: opts.image ? [imageBlock(opts.image), text] : [text] }],
      output_config: { format: { type: 'json_schema', schema: schema() } },
    };
    // a lookup-style extraction: low effort keeps latency and cost down with thinking still on
    if (EFFORT_OK.test(model)) params.output_config.effort = 'low';
    return params;
  }

  function parseMessage(msg) {
    if (msg.stop_reason === 'refusal') {
      const cat = msg.stop_details && msg.stop_details.category;
      const e = new Error('Claude declined this estimate' + (cat ? ' (' + cat + ')' : ''));
      e.code = 'refusal';
      throw e;
    }
    if (msg.stop_reason === 'max_tokens') throw new Error("Claude's answer was cut off (max_tokens); please try again");
    const block = (msg.content || []).find((b) => b.type === 'text');
    if (!block) throw new Error('No response with nutrition data from the AI');
    let parsed;
    try { parsed = JSON.parse(block.text); } catch (e) { throw new Error('Could not parse nutrition JSON'); }
    return NA().normalizeNutrition(parsed);
  }

  // One call → normalized nutrition. Errors carry .status (HTTP) or .code
  // ('timeout' | 'network' | 'refusal' | 'aborted') so the UI can explain what went wrong.
  async function analyze(opts) {
    const Anthropic = opts.sdk || await loadSdk();
    const baseUrl = NA().normalizeBaseUrl(opts.baseUrl) || DEFAULT_BASE;
    const client = new Anthropic({
      apiKey: opts.apiKey,
      baseURL: baseUrl,
      dangerouslyAllowBrowser: !inNode,   // on a phone the key belongs to its owner and stays on the device
      timeout: opts.timeoutMs || 60000,
      maxRetries: 1,
    });
    const params = buildParams(opts);
    const reqOpts = opts.signal ? { signal: opts.signal } : undefined;
    let msg;
    try {
      msg = isFirstParty(baseUrl)
        // server-side fallback (Claude API only): a policy decline is re-run on a fallback model in the same call
        ? await client.beta.messages.create(Object.assign(params, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }), reqOpts)
        : await client.messages.create(params, reqOpts);
    } catch (err) {
      let e;
      if (err instanceof Anthropic.APIUserAbortError) { e = new Error('Canceled'); e.code = 'aborted'; }
      else if (err instanceof Anthropic.APIConnectionTimeoutError) { e = new Error('AI request timed out'); e.code = 'timeout'; }
      else if (err instanceof Anthropic.APIConnectionError) { e = new Error('AI connection failed: ' + err.message); e.code = 'network'; }
      else if (err instanceof Anthropic.APIError) {
        const detail = (err.error && err.error.error && err.error.error.message) || err.message;
        e = new Error('Claude API HTTP ' + err.status + ': ' + String(detail).slice(0, 300));
        e.status = err.status;
      } else throw err;
      throw e;
    }
    return parseMessage(msg);
  }

  return { analyze, buildParams, parseMessage, loadSdk, isFirstParty, DEFAULT_MODEL, DEFAULT_BASE };
});

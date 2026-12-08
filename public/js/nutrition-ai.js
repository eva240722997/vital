/* ============================================================
   nutrition-ai.js — the food-estimation contract, shared by the
   app (direct cloud calls from the device) and server.js (proxy
   mode). Builds the forced-tool-call request for any OpenAI-
   compatible Chat Completions endpoint, parses the reply and
   normalizes it into the fixed shape the app stores.
   UMD: `require()` in Node, `window.Vital.NutritionAI` in the page.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.Vital = root.Vital || {}; root.Vital.NutritionAI = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // JSON Schema the model is forced to fill via a tool call (the only reliable way
  // to get clean, fixed-shape JSON out of an LLM — plain prompting drifts/fences).
  const NUTRITION_SCHEMA = {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'short dish name' },
      serving: { type: 'string', description: 'estimated portion, e.g. "1 plate ~400g"' },
      kcal: { type: 'number' },
      protein_g: { type: 'number' },
      carbs_g: { type: 'number' },
      fat_g: { type: 'number' },
      fiber_g: { type: 'number' },
      // tier 2 — high-value micronutrients
      calcium_mg: { type: 'number' }, iron_mg: { type: 'number' }, magnesium_mg: { type: 'number' },
      zinc_mg: { type: 'number' }, potassium_mg: { type: 'number' }, vit_d_iu: { type: 'number' },
      vit_a_ug: { type: 'number' }, vit_c_mg: { type: 'number' }, vit_b12_ug: { type: 'number' },
      folate_ug: { type: 'number' }, vit_b6_mg: { type: 'number' }, vit_e_mg: { type: 'number' },
      epa_dha_mg: { type: 'number', description: 'marine EPA+DHA omega-3 ONLY, exclude plant ALA' },
      // tier 3 — limits (reverse-tracked)
      sodium_mg: { type: 'number' },
      added_sugar_g: { type: 'number', description: 'added/free sugars only, exclude natural sugars in fruit/milk' },
      saturated_fat_g: { type: 'number' },
      // tier 4 — optional / lower-confidence
      iodine_ug: { type: 'number' }, selenium_ug: { type: 'number' }, vit_k_ug: { type: 'number' },
      choline_mg: { type: 'number' }, thiamin_mg: { type: 'number' }, riboflavin_mg: { type: 'number' }, niacin_mg: { type: 'number' },
      confidence: { type: 'number', description: '0..1' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' }, kcal: { type: 'number' },
            protein_g: { type: 'number' }, carbs_g: { type: 'number' }, fat_g: { type: 'number' },
          },
          required: ['name', 'kcal'],
        },
      },
      notes: { type: 'string' },
    },
    required: ['name', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'confidence', 'items'],
  };

  // every non-macro nutrient estimated per meal (summed into daily totals client-side)
  const MICRO_KEYS = [
    'calcium_mg', 'iron_mg', 'magnesium_mg', 'zinc_mg', 'potassium_mg', 'vit_d_iu', 'vit_a_ug',
    'vit_c_mg', 'vit_b12_ug', 'folate_ug', 'vit_b6_mg', 'vit_e_mg', 'epa_dha_mg',          // tier 2
    'sodium_mg', 'added_sugar_g', 'saturated_fat_g',                                        // tier 3 limits
    'iodine_ug', 'selenium_ug', 'vit_k_ug', 'choline_mg', 'thiamin_mg', 'riboflavin_mg', 'niacin_mg', // tier 4
  ];

  // shared nutrient-estimation instructions for both photo and text modes
  const NUTRIENT_INSTRUCTIONS =
    'Also estimate, from typical food composition, EVERY nutrient field in the schema: ' +
    'minerals calcium/iron/magnesium/zinc/potassium/sodium (mg); vitamins A (µg RAE), C (mg), D (IU), ' +
    'E (mg), K (µg), B6 (mg), B12 (µg), folate (µg), and thiamin/riboflavin/niacin (mg); choline (mg); ' +
    'iodine/selenium (µg); added_sugar_g (added/free sugars only — exclude natural sugars in fruit/milk); ' +
    'saturated_fat_g; and epa_dha_mg (count ONLY marine EPA+DHA from fish/seafood/algae, NOT plant ALA). ' +
    'Use 0 for any nutrient genuinely absent.';

  // How to estimate — shared by every provider (the OpenAI-compatible path here and the
  // Claude path in claude-ai.js), so both apply the same portion and hidden-fat rules.
  const SYSTEM_PROMPT = [
    'You are a registered dietitian estimating the nutrition of one meal, from a photo or a short description, for a personal food log.',
    'How to estimate:',
    '- Identify every component (mains, sides, sauces, drinks) and size each portion in grams or ml from visual cues: plate and bowl size (a dinner plate is about 26 cm across; a rice bowl holds about 150–200 g of cooked rice), utensils, hands, packaging.',
    '- Count the hidden calories: cooking oil (a restaurant stir-fry or fried dish usually carries 1–2 tablespoons per serving), butter, dressings, sauces, and sugar in drinks.',
    '- When the user states a portion or detail (for example "300ml", "2 slices", "half a bowl", "light on oil"), treat it as authoritative and size the estimate to it.',
    '- Use standard food-composition values (USDA FoodData Central, or the national food-composition table for the cuisine). Round sensibly; do not invent precision.',
    '- ' + NUTRIENT_INSTRUCTIONS,
    '- confidence: 0.8–1 when the food and portion are clear, 0.5–0.8 when the portion is uncertain, below 0.5 when the food itself is unclear.',
    'Output: write name, serving, item names and notes in English. serving gives the total amount (for example "1 plate, about 450 g"). notes is one short sentence on the main uncertainty (for example the amount of oil).',
    'If there is no food, set name to "not food", confidence to 0 and every number to 0.',
  ].join('\n');

  // the per-request user text (the photo, if any, travels as its own content part)
  function userPrompt(opts) {
    if (!opts.image && opts.text) return 'Estimate the nutrition of this meal. Meal description: ' + clampStr(opts.text, 500);
    return "Estimate this meal's nutrition from the photo." + (opts.hint ? ' User note about the food: ' + clampStr(opts.hint, 400) : '');
  }

  function clampNum(v) { const x = Number(v); return Number.isFinite(x) ? Math.round(x * 10) / 10 : 0; }
  function clampStr(v, n) { return String(v == null ? '' : v).slice(0, n); }

  function normalizeNutrition(n) {
    n = n && typeof n === 'object' ? n : {};
    const out = {
      name: clampStr(n.name || 'Unknown food', 80),
      serving: clampStr(n.serving, 80),
      kcal: Math.round(clampNum(n.kcal)),
      protein_g: clampNum(n.protein_g),
      carbs_g: clampNum(n.carbs_g),
      fat_g: clampNum(n.fat_g),
      fiber_g: clampNum(n.fiber_g),
      confidence: Math.max(0, Math.min(1, clampNum(n.confidence))),
      items: Array.isArray(n.items) ? n.items.slice(0, 20).map((it) => ({
        name: clampStr(it && it.name, 60),
        kcal: Math.round(clampNum(it && it.kcal)),
        protein_g: clampNum(it && it.protein_g),
        carbs_g: clampNum(it && it.carbs_g),
        fat_g: clampNum(it && it.fat_g),
      })) : [],
      notes: clampStr(n.notes, 300),
    };
    for (const k of MICRO_KEYS) out[k] = clampNum(n[k]);
    return out;
  }

  // "https://api.openai.com/v1/" → "https://api.openai.com"; scheme-less input gets https
  function normalizeBaseUrl(url) {
    let u = String(url || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '').replace(/\/v1$/i, '').replace(/\/+$/, '');
    if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u;
  }

  // Real OpenAI models (GPT-6 family) reject `max_tokens` and allow temperature /
  // function calling on Chat Completions only with reasoning_effort "none"; OpenAI-
  // compatible proxies (CLIProxyAPI → Claude) take the classic parameters.
  function dialectFor(baseUrl) {
    try {
      const h = new URL(normalizeBaseUrl(baseUrl)).hostname;
      return /(^|\.)openai\.com$/i.test(h) ? 'openai' : 'compat';
    } catch (e) { return 'compat'; }
  }

  function buildRequest(opts) {
    const image = opts.image || null, text = opts.text || null, hint = opts.hint || '';
    const dialect = opts.dialect || 'compat';
    const isText = !image && text;
    const userText = userPrompt({ image, text, hint }) + ' Record it with the record_nutrition function.';
    const content = isText
      ? [{ type: 'text', text: userText }]
      : [{ type: 'text', text: userText }, { type: 'image_url', image_url: { url: image } }];
    const payload = {
      model: opts.model,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content }],
      tools: [{
        type: 'function',
        function: {
          name: 'record_nutrition',
          description: 'Record the estimated nutrition for the food shown in the photo or described in the text.',
          parameters: NUTRITION_SCHEMA,
        },
      }],
      tool_choice: { type: 'function', function: { name: 'record_nutrition' } },
    };
    if (dialect === 'openai') {
      payload.max_completion_tokens = 2048;   // headroom for the full tiered nutrient set + item breakdown
      payload.reasoning_effort = 'none';      // required for function calling on Chat Completions (GPT-6)
      payload.temperature = 0;
    } else {
      payload.max_tokens = 2048;
      payload.temperature = 0;
    }
    return payload;
  }

  function parseResponse(data) {
    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    const call = msg && msg.tool_calls && msg.tool_calls[0];
    let raw = call && call.function && call.function.arguments;
    if (raw && typeof raw === 'object') raw = JSON.stringify(raw);   // some gateways hand back parsed arguments
    if (!raw && msg && typeof msg.content === 'string') {
      // fallback if the endpoint ever returns content instead of a tool call
      const m = msg.content.replace(/```(?:json)?/gi, '').match(/\{[\s\S]*\}/);
      raw = m ? m[0] : null;
    }
    if (!raw) throw new Error('No response with nutrition data from the AI');
    let parsed;
    try { parsed = JSON.parse(raw); } catch (e) { throw new Error('Could not parse nutrition JSON'); }
    return normalizeNutrition(parsed);
  }

  // One call: POST {baseUrl}/v1/chat/completions → normalized nutrition.
  // Errors carry .status (HTTP) or .code ('timeout' | 'network') so the UI can explain.
  async function analyze(opts) {
    const baseUrl = normalizeBaseUrl(opts.baseUrl);
    if (!baseUrl) throw new Error('AI endpoint not configured');
    if (!opts.model) throw new Error('AI model not configured');
    const dialect = opts.dialect || dialectFor(baseUrl);
    const payload = buildRequest({ model: opts.model, image: opts.image, text: opts.text, hint: opts.hint, dialect });
    const f = opts.fetch || (typeof fetch === 'function' ? fetch : null);
    if (!f) throw new Error('fetch unavailable');
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), opts.timeoutMs || 45000) : null;
    let resp, respText;
    try {
      resp = await f(baseUrl + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (opts.apiKey || '') },
        body: JSON.stringify(payload),
        signal: ctrl ? ctrl.signal : undefined,
      });
      respText = await resp.text();   // the timeout stays armed until the whole body is in
    } catch (err) {
      const timedOut = err && err.name === 'AbortError';
      const e = new Error(timedOut ? 'AI request timed out' : 'AI connection failed: ' + ((err && err.message) || err));
      e.code = timedOut ? 'timeout' : 'network';
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!resp.ok) {
      let detail = respText.slice(0, 300);
      try { const j = JSON.parse(respText); if (j && j.error && j.error.message) detail = String(j.error.message).slice(0, 300); } catch (e) {}
      const e = new Error('AI endpoint HTTP ' + resp.status + ': ' + detail);
      e.status = resp.status;
      throw e;
    }
    let data;
    try { data = JSON.parse(respText); } catch (e) { throw new Error('AI endpoint did not return JSON'); }
    return parseResponse(data);
  }

  return { NUTRITION_SCHEMA, MICRO_KEYS, NUTRIENT_INSTRUCTIONS, SYSTEM_PROMPT, userPrompt, normalizeNutrition, normalizeBaseUrl, dialectFor, buildRequest, parseResponse, analyze };
});

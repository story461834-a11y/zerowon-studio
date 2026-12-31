export class NoApiKeyError extends Error {
  constructor(
    message = 'No AI API keys configured (GROQ_API_KEY / GH_MODELS_TOKEN / OPENROUTER_API_KEY / ANTHROPIC_API_KEY / OPENAI_API_KEY / MISTRAL_API_KEY / GEMINI_API_KEY / PERPLEXITY_API_KEY)'
  ) {
    super(message);
    this.name = 'NoApiKeyError';
  }
}

export class AllProvidersRateLimitedError extends Error {
  constructor(details = []) {
    super(`All AI providers temporarily unavailable: ${details.join(' | ')}`);
    this.name = 'AllProvidersRateLimitedError';
    this.details = details;
  }
}

const NON_CHAT_MODEL_RE =
  /(whisper|tts|audio|speech|embed|guard|safeguard|moderation|orpheus|playai|allam|rerank|vision-preview|transcribe|imagen|veo|lyria|compound-beta)/i;

const VENDOR_DISPLAY = {
  anthropic: 'Claude',
  openai: 'GPT',
  qwen: 'Qwen',
  meta: 'Llama',
  deepseek: 'DeepSeek',
  mistral: 'Mistral',
  google: 'Gemini',
  xai: 'Grok',
  perplexity: 'Perplexity',
  moonshot: 'Kimi',
  cohere: 'Cohere',
  other: 'AI',
};

export function detectVendor(modelId = '', hostFamily = '') {
  const s = `${hostFamily}:${modelId}`.toLowerCase();
  if (/(anthropic|claude)/.test(s)) return 'anthropic';
  if (/(qwen)/.test(s)) return 'qwen';
  if (/(deepseek)/.test(s)) return 'deepseek';
  if (/(mistral|ministral|mixtral|codestral)/.test(s)) return 'mistral';
  if (/(meta-llama|meta\/llama|llama)/.test(s)) return 'meta';
  if (/(xai|grok)/.test(s)) return 'xai';
  if (/(perplexity|sonar)/.test(s)) return 'perplexity';
  if (/(moonshot|kimi)/.test(s)) return 'moonshot';
  if (/(cohere|command)/.test(s)) return 'cohere';
  if (/(gemini|gemma|google)/.test(s)) return 'google';
  if (/(openai|gpt-|gpt\/|o1|o3|o4)/.test(s)) return 'openai';
  return 'other';
}

export function formatModelBadge(providerId, vendor) {
  const v = vendor || detectVendor(providerId);
  const name = VENDOR_DISPLAY[v] || 'AI';
  const shortModel = String(providerId || '')
    .split(':')
    .slice(1)
    .join(':')
    .split('/')
    .pop();
  return shortModel ? `${name}(${shortModel})` : name;
}

function scoreModelId(id) {
  const s = id.toLowerCase();
  let score = 50;
  if (/(claude-sonnet|claude-opus|gpt-5|gpt-4\.1|gpt-4o|gemini-3|gemini-2\.5-flash|llama-4|qwen3|deepseek-r1|deepseek-v3|kimi|gpt-oss-120b|mistral-medium|mistral-large|grok-3)/.test(s)) {
    score += 40;
  }
  if (/(120b|70b|maverick|versatile|pro|large|coder|instruct|sonnet)/.test(s)) score += 20;
  if (/(32b|27b|20b|scout|mini|flash|haiku|small)/.test(s)) score += 12;
  if (/(8b|instant|lite|nano)/.test(s)) score += 5;
  if (/(compound|preview|experimental)/.test(s)) score -= 5;
  return score;
}

function pickDiverseByVendor(modelIds, maxPerVendor = 2, maxTotal = 8) {
  const byVendor = new Map();
  for (const id of modelIds) {
    const v = detectVendor(id);
    if (!byVendor.has(v)) byVendor.set(v, []);
    const list = byVendor.get(v);
    if (list.length < maxPerVendor) list.push(id);
  }
  const result = [];
  for (let round = 0; round < maxPerVendor && result.length < maxTotal; round++) {
    for (const list of byVendor.values()) {
      if (list[round] && result.length < maxTotal) result.push(list[round]);
    }
  }
  return result;
}

async function discoverGroqModels(apiKey) {
  const fallback = [
    'openai/gpt-oss-120b',
    'qwen/qwen3.8-27b',
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'openai/gpt-oss-20b',
    'llama-3.1-8b-instant',
  ];
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const sorted = (data?.data || [])
      .filter((m) => m?.id && m.active !== false && !NON_CHAT_MODEL_RE.test(m.id))
      .map((m) => m.id)
      .sort((a, b) => scoreModelId(b) - scoreModelId(a));
    if (sorted.length) {
      const diverse = pickDiverseByVendor(sorted, 2, 8);
      console.log(`[LLM Router] Discovered active Groq chat models: ${diverse.join(', ')}`);
      return diverse;
    }
  } catch (err) {
    console.warn('[LLM Router] Groq model discovery fallback:', err.message);
  }
  return fallback;
}

async function discoverGitHubModels(token) {
  const fallback = [
    'openai/gpt-4.1-mini',
    'meta/llama-4-scout-17b-16e-instruct',
    'deepseek/deepseek-v3-0324',
    'mistral-ai/mistral-medium-2505',
    'openai/gpt-4o-mini',
  ];
  try {
    const res = await fetch('https://models.github.ai/catalog/models', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return fallback;
    if (!(res.headers.get('content-type') || '').includes('json')) return fallback;
    const list = await res.json();
    if (!Array.isArray(list)) return fallback;
    const chatIds = list
      .filter((m) => {
        const id = String(m?.id || '');
        const modalities = Array.isArray(m?.supported_output_modalities) ? m.supported_output_modalities : ['text'];
        return id && modalities.includes('text') && !NON_CHAT_MODEL_RE.test(id) && !/\/o1|\/o3|\/o4/i.test(id);
      })
      .map((m) => m.id)
      .sort((a, b) => scoreModelId(b) - scoreModelId(a));
    if (chatIds.length) {
      const diverse = pickDiverseByVendor(chatIds, 1, 6);
      console.log(`[LLM Router] Discovered GitHub Models: ${diverse.join(', ')}`);
      return diverse;
    }
  } catch (err) {
    console.warn('[LLM Router] GitHub Models discovery fallback:', err.message);
  }
  return fallback;
}

async function discoverOpenRouterFreeModels(apiKey) {
  const fallback = [
    'deepseek/deepseek-chat-v3-0324:free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'mistralai/mistral-small-3.1-24b-instruct:free',
    'qwen/qwen3-32b:free',
    'openrouter/free',
  ];
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const freeIds = (data?.data || [])
      .filter((m) => {
        const id = String(m?.id || '');
        const isFree =
          id.endsWith(':free') ||
          (String(m?.pricing?.prompt || '') === '0' && String(m?.pricing?.completion || '') === '0');
        return id && isFree && !NON_CHAT_MODEL_RE.test(id);
      })
      .map((m) => m.id)
      .sort((a, b) => scoreModelId(b) - scoreModelId(a));
    if (freeIds.length) {
      const diverse = pickDiverseByVendor(freeIds, 1, 6);
      if (!diverse.includes('openrouter/free')) diverse.push('openrouter/free');
      console.log(`[LLM Router] Discovered OpenRouter free models: ${diverse.join(', ')}`);
      return diverse;
    }
  } catch (err) {
    console.warn('[LLM Router] OpenRouter discovery fallback:', err.message);
  }
  return fallback;
}

async function discoverGeminiModels(apiKey) {
  const fallback = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(12_000) }
    );
    if (!res.ok) return fallback;
    const data = await res.json();
    const models = (data?.models || [])
      .filter(
        (m) =>
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          /gemini/i.test(m.name || '') &&
          /flash/i.test(m.name || '') &&
          !NON_CHAT_MODEL_RE.test(m.name || '')
      )
      .map((m) => String(m.name).replace(/^models\//, ''))
      .sort((a, b) => scoreModelId(b) - scoreModelId(a));
    if (models.length) return models.slice(0, 3);
  } catch {
    // Use fallback
  }
  return fallback;
}

async function buildDynamicProviderChain() {
  const chain = [];

  if (process.env.ANTHROPIC_API_KEY) {
    for (const model of ['claude-sonnet-4-5', 'claude-haiku-4-5']) {
      chain.push({
        id: `anthropic:${model}`,
        family: 'anthropic',
        vendor: 'anthropic',
        kind: 'anthropic',
        model,
        apiKey: process.env.ANTHROPIC_API_KEY,
      });
    }
  }

  if (process.env.OPENAI_API_KEY) {
    for (const model of ['gpt-4.1-mini', 'gpt-4o-mini']) {
      chain.push({
        id: `openai:${model}`,
        family: 'openai',
        vendor: 'openai',
        kind: 'openai_compat',
        baseUrl: 'https://api.openai.com/v1/chat/completions',
        model,
        apiKey: process.env.OPENAI_API_KEY,
      });
    }
  }

  if (process.env.GROQ_API_KEY) {
    const groqModels = await discoverGroqModels(process.env.GROQ_API_KEY);
    for (const model of groqModels) {
      chain.push({
        id: `groq:${model}`,
        family: 'groq',
        vendor: detectVendor(model, 'groq'),
        kind: 'openai_compat',
        baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
        model,
        apiKey: process.env.GROQ_API_KEY,
      });
    }
  }

  if (process.env.MISTRAL_API_KEY) {
    for (const model of ['mistral-small-latest', 'codestral-latest']) {
      chain.push({
        id: `mistral:${model}`,
        family: 'mistral',
        vendor: 'mistral',
        kind: 'openai_compat',
        baseUrl: 'https://api.mistral.ai/v1/chat/completions',
        model,
        apiKey: process.env.MISTRAL_API_KEY,
      });
    }
  }

  if (process.env.OPENROUTER_API_KEY) {
    const orModels = await discoverOpenRouterFreeModels(process.env.OPENROUTER_API_KEY);
    for (const model of orModels) {
      chain.push({
        id: `openrouter:${model}`,
        family: 'openrouter',
        vendor: detectVendor(model, 'openrouter'),
        kind: 'openai_compat',
        baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
        model,
        apiKey: process.env.OPENROUTER_API_KEY,
        extraHeaders: {
          'HTTP-Referer': 'https://zerowon-arcade.cloud.run',
          'X-Title': 'ZeroWon Studio',
        },
      });
    }
  }

  const ghToken = process.env.GH_MODELS_TOKEN || '';
  if (ghToken) {
    const ghModels = await discoverGitHubModels(ghToken);
    for (const model of ghModels) {
      chain.push({
        id: `github-models:${model}`,
        family: 'github-models',
        vendor: detectVendor(model, 'github-models'),
        kind: 'openai_compat',
        baseUrl: 'https://models.github.ai/inference/chat/completions',
        model,
        apiKey: ghToken,
        extraHeaders: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
    }
  }

  if (process.env.PERPLEXITY_API_KEY) {
    chain.push({
      id: 'perplexity:sonar',
      family: 'perplexity',
      vendor: 'perplexity',
      kind: 'openai_compat',
      baseUrl: 'https://api.perplexity.ai/chat/completions',
      model: 'sonar',
      apiKey: process.env.PERPLEXITY_API_KEY,
    });
  }

  if (process.env.GEMINI_API_KEY) {
    const geminiModels = await discoverGeminiModels(process.env.GEMINI_API_KEY);
    for (const model of geminiModels) {
      chain.push({
        id: `gemini:${model}`,
        family: 'gemini',
        vendor: 'google',
        kind: 'gemini',
        model,
        apiKey: process.env.GEMINI_API_KEY,
      });
    }
  }

  return chain;
}

async function callAnthropic(provider, { systemPrompt, userPrompt, maxTokens, temperature }) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': provider.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: provider.model,
      max_tokens: maxTokens ?? 4096,
      temperature: temperature ?? 0.7,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const text = (data?.content || []).map((c) => c.text || '').join('');
  if (!text.trim()) throw new Error('Empty Anthropic response');
  return text;
}

async function callGemini(provider, { systemPrompt, userPrompt, expectJson, maxTokens, temperature }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(provider.apiKey)}`;
  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: temperature ?? 0.7,
      maxOutputTokens: maxTokens ?? 4096,
      ...(expectJson ? { responseMimeType: 'application/json' } : {}),
    },
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!text.trim()) throw new Error('Empty Gemini response');
  return text;
}

async function callOpenAiCompat(provider, { systemPrompt, userPrompt, expectJson, maxTokens, temperature }) {
  const send = async (useJsonFormat) => {
    const body = {
      model: provider.model,
      temperature: temperature ?? 0.7,
      max_tokens: maxTokens ?? 4096,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      ...(useJsonFormat && provider.family !== 'perplexity' ? { response_format: { type: 'json_object' } } : {}),
    };
    const res = await fetch(provider.baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
        ...(provider.extraHeaders || {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
      err.status = res.status;
      err.isJsonValidateFailed = res.status === 400 && errText.includes('json_validate_failed');
      throw err;
    }
    if (!ct.includes('json')) {
      const raw = await res.text().catch(() => '');
      const err = new Error(`Non-JSON response from retired/invalid endpoint: ${raw.slice(0, 60)}`);
      err.status = 410;
      err.deadFamily = true;
      throw err;
    }
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || '';
    if (!text.trim()) throw new Error('Empty OpenAI-compatible response');
    return text;
  };

  try {
    return await send(Boolean(expectJson));
  } catch (err) {
    if (err.isJsonValidateFailed && expectJson) {
      return await send(false);
    }
    throw err;
  }
}

export function extractJson(raw) {
  const cleaned = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Failed to parse structured JSON from LLM output');
  }
}

export function extractHtml(raw) {
  let cleaned = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();

  const fenceMatch = cleaned.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  const docIdx = cleaned.search(/<!doctype\s+html/i);
  if (docIdx > 0) {
    cleaned = cleaned.slice(docIdx);
  } else if (docIdx === -1) {
    const htmlIdx = cleaned.search(/<html[\s>]/i);
    if (htmlIdx >= 0) cleaned = '<!DOCTYPE html>\n' + cleaned.slice(htmlIdx);
  }

  const closeIdx = cleaned.lastIndexOf('</html>');
  if (closeIdx !== -1) {
    cleaned = cleaned.slice(0, closeIdx + '</html>'.length);
  }

  if (!/<html[\s>]/i.test(cleaned) || !/<body[\s>]/i.test(cleaned)) {
    throw new Error('LLM output did not contain a complete HTML document');
  }
  return cleaned;
}

function orderCandidates(chain, { preferVendors = [], excludeVendors = [], excludeModelIds = [] } = {}) {
  const exV = new Set((excludeVendors || []).filter(Boolean));
  const exId = new Set((excludeModelIds || []).filter(Boolean));
  const prefIndex = new Map((preferVendors || []).map((v, idx) => [v, idx]));

  const rank = (p) => {
    const excludedVendor = exV.has(p.vendor) ? 1 : 0;
    const excludedId = exId.has(p.id) ? 1 : 0;
    const pref = prefIndex.has(p.vendor) ? prefIndex.get(p.vendor) : 99;
    // Tier 0: not excluded vendor & not excluded model -> Tier 1: excluded vendor only -> Tier 2: excluded exact model
    const tier = excludedVendor * 2 + excludedId;
    return tier * 1000 + pref;
  };

  return [...chain].sort((a, b) => rank(a) - rank(b));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createLlmRouter() {
  let chainPromise = null;
  let lastProvider = '탐색 중';
  let lastVendor = 'other';
  const deadFamilies = new Set();
  const deadModels = new Set();
  const usedBadges = new Set();

  function hasAnyKeyEnv() {
    return Boolean(
      process.env.ANTHROPIC_API_KEY ||
        process.env.OPENAI_API_KEY ||
        process.env.GROQ_API_KEY ||
        process.env.MISTRAL_API_KEY ||
        process.env.OPENROUTER_API_KEY ||
        process.env.GH_MODELS_TOKEN ||
        process.env.PERPLEXITY_API_KEY ||
        process.env.GEMINI_API_KEY
    );
  }

  async function getChain() {
    if (!chainPromise) {
      chainPromise = buildDynamicProviderChain();
    }
    return chainPromise;
  }

  async function callRaw(opts) {
    if (!hasAnyKeyEnv()) {
      throw new NoApiKeyError();
    }
    const chain = await getChain();
    if (!chain.length) {
      throw new NoApiKeyError();
    }

    const ordered = orderCandidates(chain, opts);
    let lastErrors = [];

    for (let wave = 0; wave < 2; wave++) {
      const errors = [];
      let sawRateLimit = false;

      for (const provider of ordered) {
        if (deadFamilies.has(provider.family) || deadModels.has(provider.id)) continue;
        try {
          let text;
          if (provider.kind === 'anthropic') {
            text = await callAnthropic(provider, opts);
          } else if (provider.kind === 'gemini') {
            text = await callGemini(provider, opts);
          } else {
            text = await callOpenAiCompat(provider, opts);
          }
          lastProvider = provider.id;
          lastVendor = provider.vendor;
          const badge = formatModelBadge(provider.id, provider.vendor);
          usedBadges.add(badge);
          return { text, provider: provider.id, vendor: provider.vendor, badge };
        } catch (err) {
          const code = err.status || 'ERR';
          errors.push(`${provider.id}(${code})`);
          console.warn(`[LLM Router] ${provider.id} failed (${code}): ${err.message}`);
          if (code === 429) {
            sawRateLimit = true;
          } else if (err.deadFamily || code === 401 || code === 402 || code === 403) {
            deadFamilies.add(provider.family);
          } else if (code === 404 || code === 410) {
            deadModels.add(provider.id);
          }
        }
      }

      lastErrors = errors;
      if (sawRateLimit && wave === 0) {
        console.log('[LLM Router] All free models hit per-minute TPM limit; pausing 22s for rate-limit window reset...');
        await sleep(22_000);
        continue;
      }
      break;
    }

    throw new AllProvidersRateLimitedError(lastErrors);
  }

  return {
    hasKeys: hasAnyKeyEnv,
    getLastProvider: () => lastProvider,
    getLastVendor: () => lastVendor,
    getPanelSummary: () => {
      const list = [...usedBadges];
      if (!list.length) return lastProvider;
      return `크로스-AI (${list.slice(0, 3).join(' × ')})`.slice(0, 80);
    },
    async callJson(systemPrompt, userPrompt, opts = {}) {
      const { text, provider, vendor, badge } = await callRaw({
        systemPrompt,
        userPrompt,
        expectJson: true,
        maxTokens: opts.maxTokens ?? 2048,
        temperature: opts.temperature ?? 0.65,
        preferVendors: opts.preferVendors,
        excludeVendors: opts.excludeVendors,
        excludeModelIds: opts.excludeModelIds,
      });
      return { data: extractJson(text), provider, vendor, badge };
    },
    async callHtml(systemPrompt, userPrompt, opts = {}) {
      const { text, provider, vendor, badge } = await callRaw({
        systemPrompt,
        userPrompt,
        expectJson: false,
        maxTokens: opts.maxTokens ?? 8192,
        temperature: opts.temperature ?? 0.55,
        preferVendors: opts.preferVendors,
        excludeVendors: opts.excludeVendors,
        excludeModelIds: opts.excludeModelIds,
      });
      return { html: extractHtml(text), provider, vendor, badge };
    },
  };
}

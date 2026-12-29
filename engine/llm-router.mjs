export class NoApiKeyError extends Error {
  constructor(message = 'No free LLM API keys configured (GEMINI_API_KEY / GROQ_API_KEY / GH_MODELS_TOKEN / OPENROUTER_API_KEY)') {
    super(message);
    this.name = 'NoApiKeyError';
  }
}

export class AllProvidersRateLimitedError extends Error {
  constructor(details = []) {
    super(`All free LLM providers temporarily unavailable: ${details.join(' | ')}`);
    this.name = 'AllProvidersRateLimitedError';
    this.details = details;
  }
}

const NON_CHAT_MODEL_RE = /(whisper|tts|audio|speech|embed|guard|safeguard|moderation|orpheus|playai|allam|rerank|vision-preview|transcribe|imagen|veo|lyria)/i;

function scoreModelId(id) {
  const s = id.toLowerCase();
  let score = 50;
  if (/(gpt-5|gpt-4\.1|gpt-4o|claude|gemini-3|gemini-2\.5-flash|llama-4|qwen3|deepseek|kimi|gpt-oss-120b)/.test(s)) score += 40;
  if (/(120b|70b|maverick|versatile|pro|large|coder|instruct)/.test(s)) score += 20;
  if (/(32b|20b|scout|mini|flash)/.test(s)) score += 12;
  if (/(8b|instant|lite|nano)/.test(s)) score += 5;
  if (/(compound|preview|experimental)/.test(s)) score -= 5;
  return score;
}

async function discoverGroqModels(apiKey) {
  const fallback = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant', 'meta-llama/llama-4-scout-17b-16e-instruct'];
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const models = (data?.data || [])
      .filter((m) => m?.id && m.active !== false && !NON_CHAT_MODEL_RE.test(m.id))
      .map((m) => m.id)
      .sort((a, b) => scoreModelId(b) - scoreModelId(a));
    if (models.length) {
      console.log(`[LLM Router] Discovered active Groq chat models: ${models.slice(0, 6).join(', ')}`);
      return models.slice(0, 5);
    }
  } catch (err) {
    console.warn('[LLM Router] Groq model discovery fallback:', err.message);
  }
  return fallback;
}

async function discoverGitHubModels(token) {
  const fallback = ['openai/gpt-4.1-mini', 'openai/gpt-4o-mini', 'openai/gpt-4.1', 'meta/llama-4-scout-17b-16e-instruct'];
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
        return id && modalities.includes('text') && !NON_CHAT_MODEL_RE.test(id) && !/o1|o3|o4/i.test(id);
      })
      .map((m) => m.id)
      .sort((a, b) => scoreModelId(b) - scoreModelId(a));
    if (chatIds.length) {
      const preferred = [
        ...fallback.filter((id) => chatIds.includes(id)),
        ...chatIds.filter((id) => !fallback.includes(id)),
      ];
      console.log(`[LLM Router] Discovered GitHub Models: ${preferred.slice(0, 5).join(', ')}`);
      return preferred.slice(0, 4);
    }
  } catch (err) {
    console.warn('[LLM Router] GitHub Models discovery fallback:', err.message);
  }
  return fallback;
}

async function discoverGeminiModels(apiKey) {
  const fallback = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {
      signal: AbortSignal.timeout(12_000),
    });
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

  if (process.env.GROQ_API_KEY) {
    const groqModels = await discoverGroqModels(process.env.GROQ_API_KEY);
    for (const model of groqModels) {
      chain.push({
        id: `groq:${model}`,
        family: 'groq',
        kind: 'openai_compat',
        baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
        model,
        apiKey: process.env.GROQ_API_KEY,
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
        kind: 'openai_compat',
        baseUrl: 'https://models.github.ai/inference/chat/completions',
        model,
        apiKey: ghToken,
      });
    }
  }

  if (process.env.GEMINI_API_KEY) {
    const geminiModels = await discoverGeminiModels(process.env.GEMINI_API_KEY);
    for (const model of geminiModels) {
      chain.push({
        id: `gemini:${model}`,
        family: 'gemini',
        kind: 'gemini',
        model,
        apiKey: process.env.GEMINI_API_KEY,
      });
    }
  }

  if (process.env.OPENROUTER_API_KEY) {
    chain.push({
      id: 'openrouter:free',
      family: 'openrouter',
      kind: 'openai_compat',
      baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
      model: 'openrouter/free',
      apiKey: process.env.OPENROUTER_API_KEY,
      extraHeaders: {
        'HTTP-Referer': 'https://github.com/story461834-a11y/zerowon-studio',
        'X-Title': 'ZeroWon Studio',
      },
    });
  }

  return chain;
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
  const body = {
    model: provider.model,
    temperature: temperature ?? 0.7,
    max_tokens: maxTokens ?? 4096,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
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
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '';
  if (!text.trim()) throw new Error('Empty OpenAI-compatible response');
  return text;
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

export function createLlmRouter() {
  let chainPromise = null;
  let lastProvider = '탐색 중';
  const deadFamilies = new Set();

  function hasAnyKeyEnv() {
    return Boolean(
      process.env.GROQ_API_KEY ||
        process.env.GH_MODELS_TOKEN ||
        process.env.GEMINI_API_KEY ||
        process.env.OPENROUTER_API_KEY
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
    const errors = [];
    for (const provider of chain) {
      if (deadFamilies.has(provider.family)) continue;
      try {
        const text =
          provider.kind === 'gemini'
            ? await callGemini(provider, opts)
            : await callOpenAiCompat(provider, opts);
        lastProvider = provider.id;
        return { text, provider: provider.id };
      } catch (err) {
        const code = err.status || 'ERR';
        errors.push(`${provider.id}(${code})`);
        console.warn(`[LLM Router] ${provider.id} failed (${code}): ${err.message}`);
        // Skip entire family immediately on billing/auth failures (401/402/403)
        if (code === 401 || code === 402 || code === 403) {
          deadFamilies.add(provider.family);
        }
      }
    }
    throw new AllProvidersRateLimitedError(errors);
  }

  return {
    hasKeys: hasAnyKeyEnv,
    getLastProvider: () => lastProvider,
    async callJson(systemPrompt, userPrompt, opts = {}) {
      const { text, provider } = await callRaw({
        systemPrompt,
        userPrompt,
        expectJson: true,
        maxTokens: opts.maxTokens ?? 2048,
        temperature: opts.temperature ?? 0.65,
      });
      return { data: extractJson(text), provider };
    },
    async callHtml(systemPrompt, userPrompt, opts = {}) {
      const { text, provider } = await callRaw({
        systemPrompt,
        userPrompt,
        expectJson: false,
        maxTokens: opts.maxTokens ?? 8192,
        temperature: opts.temperature ?? 0.55,
      });
      return { html: extractHtml(text), provider };
    },
  };
}

const SERPAPI_URL = 'https://serpapi.com/search.json';

const fetchWithTimeout = async (url, options = {}, timeoutMs = 8000) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
};

const getSerpApiGeminiReply = async (message) => {
  const apiKey = process.env.SERPAPI_GEMINI_API_KEY;
  if (!apiKey) return null;

  const url = new URL(SERPAPI_URL);
  url.searchParams.set('engine', 'google_gemini');
  url.searchParams.set('q', message);
  url.searchParams.set('api_key', apiKey);

  const response = await fetchWithTimeout(url, {
    headers: { Accept: 'application/json' },
  });
  const data = await response.json().catch(() => null);

  if (!response.ok || data?.error) {
    throw new Error(data?.error || `SerpApi returned ${response.status}`);
  }

  return data?.reconstructed_markdown
    || (Array.isArray(data?.text_blocks)
      ? data.text_blocks
        .map((block) => block.snippet || block.text)
        .filter(Boolean)
        .join('\n\n')
      : '')
    || null;
};

const getGeminiReply = async (message) => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY;
  if (!apiKey) return null;

  const url = new URL(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent'
  );
  url.searchParams.set('key', apiKey);

  const response = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: message }] }],
      generationConfig: { temperature: 0.3 },
    }),
  });
  const data = await response.json().catch(() => null);

  if (!response.ok || data?.error) {
    throw new Error(data?.error?.message || `Gemini returned ${response.status}`);
  }

  return data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text)
    .filter(Boolean)
    .join('\n') || null;
};

module.exports = async function chat(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) return res.status(400).json({ error: 'Message is required' });
  if (message.length > 1000) return res.status(400).json({ error: 'Message is too long' });

  const hasSerpApi = Boolean(process.env.SERPAPI_GEMINI_API_KEY);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY);

  if (!hasSerpApi && !hasGemini) {
    return res.status(503).json({
      error: 'Chat is not configured. Add SERPAPI_GEMINI_API_KEY or GEMINI_API_KEY in Vercel Environment Variables.',
    });
  }

  const errors = [];

  if (hasSerpApi) {
    try {
      const reply = await getSerpApiGeminiReply(message);
      if (reply) return res.status(200).json({ reply, provider: 'serpapi-google-gemini' });
    } catch (error) {
      errors.push(`SerpApi: ${error.message}`);
    }
  }

  if (hasGemini) {
    try {
      const reply = await getGeminiReply(message);
      if (reply) return res.status(200).json({ reply, provider: 'google-gemini' });
    } catch (error) {
      errors.push(`Gemini: ${error.message}`);
    }
  }

  console.error('Chat providers failed:', errors.join(' | '));
  return res.status(502).json({
    error: 'Chat providers are temporarily unavailable. Check the Vercel function logs and API key status.',
  });
};

module.exports.config = {
  maxDuration: 30,
};

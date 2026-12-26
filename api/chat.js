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

module.exports = async function chat(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) return res.status(400).json({ error: 'Message is required' });
  if (message.length > 1000) return res.status(400).json({ error: 'Message is too long' });

  if (!process.env.SERPAPI_GEMINI_API_KEY) {
    return res.status(503).json({
      error: 'Chat is not configured. Add SERPAPI_GEMINI_API_KEY in Vercel Environment Variables.',
    });
  }

  try {
    const reply = await getSerpApiGeminiReply(message);
    if (reply) return res.status(200).json({ reply, provider: 'serpapi-google-gemini' });
  } catch (error) {
    console.error('SerpApi Google Gemini failed:', error.message);
  }

  return res.status(502).json({
    error: 'Google Search chat is temporarily unavailable. Check SERPAPI_GEMINI_API_KEY and SerpApi credits.',
  });
};

module.exports.config = {
  maxDuration: 30,
};

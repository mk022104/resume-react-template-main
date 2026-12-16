const getSerpApiGeminiReply = async (message) => {
  const apiKey = process.env.SERPAPI_GEMINI_API_KEY;
  if (!apiKey) return null;

  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_gemini');
  url.searchParams.set('q', message);
  url.searchParams.set('api_key', apiKey);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  let response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) return null;

  return data?.reconstructed_markdown
    || (Array.isArray(data?.text_blocks)
      ? data.text_blocks.map((block) => block.snippet || block.text).filter(Boolean).join('\n\n')
      : '')
    || null;
};

module.exports = async function chat(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) return res.status(400).json({ error: 'Message is required' });
  if (message.length > 1000) return res.status(400).json({ error: 'Message is too long' });

  try {
    const reply = await getSerpApiGeminiReply(message);
    if (reply) return res.status(200).json({ reply });
    return res.status(503).json({ error: 'Chat AI is not configured.' });
  } catch (error) {
    return res.status(502).json({ error: 'Chat AI is temporarily unavailable.' });
  }
};

module.exports.config = {
  maxDuration: 30,
};

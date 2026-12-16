import { GoogleGenAI } from '@google/genai';
import { PORTFOLIO_SYSTEM_PROMPT } from './_shared/portfolioContext.mjs';

const getCorsHeaders = (request) => {
  const origin = request.headers.get('origin');
  const allowedOrigins = new Set([
    'https://madhuresume.netlify.app',
    'http://localhost:3000',
    'http://localhost:8888',
  ]);
  return {
    'Access-Control-Allow-Origin': allowedOrigins.has(origin) ? origin : 'https://madhuresume.netlify.app',
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
};

const withCors = (request, init = {}) => ({
  ...init,
  headers: { ...getCorsHeaders(request), ...(init.headers || {}) },
});

const fetchWithTimeout = async (resource, init = {}, timeoutMs = 8000) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(resource, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
};

const promiseWithTimeout = async (promise, timeoutMs = 8000) => {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('Request timed out.')), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timeoutId);
  }
};

const askSerpApiGemini = async (message) => {
  const apiKey = process.env.SERPAPI_GEMINI_API_KEY;
  if (!apiKey) return null;

  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_gemini');
  url.searchParams.set('q', message);
  url.searchParams.set('api_key', apiKey);

  const response = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) return null;

  return data?.reconstructed_markdown
    || (Array.isArray(data?.text_blocks)
      ? data.text_blocks.map((block) => block.snippet || block.text).filter(Boolean).join('\n\n')
      : '')
    || null;
};

const chatHandler = async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('', withCors(req, { status: 204 }));
  }

  if (req.method !== 'POST') {
    return Response.json(
      { error: 'Method not allowed' },
      withCors(req, { status: 405 })
    );
  }

  let message = '';
  try {
    const body = await req.json();
    message = (body?.message || '').trim();

    if (!message) {
      return Response.json(
        { error: 'Message is required' },
        withCors(req, { status: 400 })
      );
    }

    if (message.length > 1000) {
      return Response.json(
        { error: 'Message is too long' },
        withCors(req, { status: 400 })
      );
    }

    if (process.env.SERPAPI_GEMINI_API_KEY) {
      const serpApiReply = await askSerpApiGemini(message);
      if (serpApiReply) return Response.json({ reply: serpApiReply }, withCors(req));
    }

    // Netlify AI Gateway injects GEMINI_API_KEY + GOOGLE_GEMINI_BASE_URL — do not set your own keys.
    const ai = new GoogleGenAI({});

    const response = await promiseWithTimeout(
      ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: message,
        config: {
          systemInstruction: PORTFOLIO_SYSTEM_PROMPT,
          tools: [{ googleSearch: {} }],
        },
      }),
    );

    const reply =
      response.text ||
      'I could not generate a reply. Please try again.';

    return Response.json({ reply }, withCors(req));
  } catch (err) {
    console.error('chat function error:', err);
    try {
      const serpApiReply = await askSerpApiGemini(message);
      if (serpApiReply) return Response.json({ reply: serpApiReply }, withCors(req));
    } catch (fallbackError) {
      console.error('SerpApi Gemini fallback error:', fallbackError);
    }
    return Response.json(
      {
        error:
          'Chat service unavailable. Enable AI on your Netlify site and deploy once, or ask again later.',
      },
      withCors(req, { status: 502 })
    );
  }
};

export default chatHandler;

export const config = {
  path: '/api/chat',
  method: ['POST', 'OPTIONS'],
};

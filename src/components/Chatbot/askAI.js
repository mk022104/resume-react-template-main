/**
 * Call Netlify Function /api/chat (Gemini via Netlify AI Gateway when deployed).
 */
async function askNetlifyChat(message) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data?.reply || null;
}

/** ChatGPT-style answer through the server-side SerpApi Google Gemini route. */
export async function askChatGPTStyle(message) {
  try {
    const fromNetlify = await askNetlifyChat(message);
    if (fromNetlify) return fromNetlify;
  } catch (err) {
    // The server route is unavailable; the caller will show the Google error state.
  }
  return null;
}

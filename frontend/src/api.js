// Helpers for talking to the backend. Requests to /api/... are proxied to port 8000 (see vite.config.js).

export async function getJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error('Die Anfrage ist fehlgeschlagen. Bitte versuche es erneut.');
  }
  return response.json();
}

export function writeJson(url, method, data) {
  return getJson(url, {
    method, // 'PUT' | 'POST' | 'PATCH'
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

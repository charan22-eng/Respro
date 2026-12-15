import { log } from './http.js';

const endpoint = new URL('/api/embed', process.env.OLLAMA_BASE_URL || 'http://localhost:11434');
const model = process.env.OLLAMA_EMBEDDING_MODEL;

export async function getEmbedding(text, signal) {
  if (!model) return null;
  const deadline = AbortSignal.timeout(10000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: text }),
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
    if (!response.ok) {
      log('error', 'embedding_unavailable', { status: response.status });
      return null;
    }
    const vector = (await response.json()).embeddings?.[0];
    return Array.isArray(vector) && vector.length && vector.every(Number.isFinite) ? vector : null;
  } catch {
    return null;
  }
}
export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0;
  let numerator = 0;
  let aNorm = 0;
  let bNorm = 0;
  for (let index = 0; index < a.length; index++) {
    numerator += a[index] * b[index];
    aNorm += a[index] ** 2;
    bNorm += b[index] ** 2;
  }
  return aNorm && bNorm ? numerator / Math.sqrt(aNorm * bNorm) : 0;
}

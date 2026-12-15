import { HttpError } from './http.js';

const ollama = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const defaultModel = process.env.OLLAMA_CHAT_MODEL || process.env.OLLAMA_MODEL || 'llama3.2';
const providers = {
  openai: 'https://api.openai.com/v1/chat/completions',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  claude: 'https://api.anthropic.com/v1/messages',
};
const localName = name => typeof name === 'string' && name.length <= 180 && !/cloud|embed/i.test(name);

export async function localModels() {
  try {
    const response = await fetch(new URL('/api/tags', ollama), { signal: AbortSignal.timeout(3000), redirect: 'error' });
    if (!response.ok) throw new Error();
    const { models } = await response.json();
    const names = models.filter(m => !m.remote_host && !m.remote_model && localName(m.name)).map(m => m.name);
    return { models: names, preferred: names.includes(defaultModel) ? defaultModel : names[0], online: true };
  } catch {
    return { models: [], online: false };
  }
}

// Use only fixed API origins. A request cannot supply a URL or override headers.
export async function chatTarget(options = {}, allowLocal = true) {
  const { provider = 'ollama', model, apiKey, consent } = options ?? {};
  if (provider === 'ollama') {
    if (!allowLocal) throw new HttpError(401, 'LOCAL_SIGN_IN', 'Sign in to use the server’s Ollama models.');
    if (!localName(model ?? defaultModel)) throw new HttpError(400, 'INVALID_MODEL', 'Choose a local chat model.');
    if (model !== undefined) {
      const catalog = await localModels();
      if (!catalog.online) throw new HttpError(503, 'OLLAMA_OFFLINE', 'Start Ollama and refresh the model list.');
      if (!catalog.models.includes(model)) throw new HttpError(400, 'MISSING_MODEL', 'Refresh the list and choose an installed Ollama model.');
    }
    return { provider, model: model ?? defaultModel, url: new URL('/api/chat', ollama), headers: {} };
  }
  if (typeof provider !== 'string' || !Object.hasOwn(providers, provider)) {
    throw new HttpError(400, 'INVALID_PROVIDER', 'Choose a supported provider.');
  }
  if (consent !== true) throw new HttpError(400, 'CHAT_CONSENT', 'Confirm sharing the question and context with this provider.');
  if (typeof apiKey !== 'string' || !/^[!-~]{8,1024}$/.test(apiKey)) {
    throw new HttpError(400, 'INVALID_KEY', 'Enter your provider API key.');
  }
  if (typeof model !== 'string' || !/^[\w.-]{1,120}$/.test(model)) throw new HttpError(400, 'INVALID_MODEL', 'Enter a valid model ID.');
  const headers = provider === 'claude'
    ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
    : { Authorization: 'Bearer ' + apiKey };
  return { provider, model, url: providers[provider], headers };
}

function modelError(status) {
  if (status === 401 || status === 403) return new HttpError(400, 'KEY_REJECTED', 'Check your API key and access to this model.');
  if (status === 429) return new HttpError(429, 'CHAT_QUOTA', 'The provider is rate limiting requests. Check your quota or try again later.');
  if (status === 400 || status === 404) return new HttpError(400, 'MODEL_REQUEST', 'Check the model ID and its context limit, or clear the chat and try again.');
  return new HttpError(503, 'MODEL_UNAVAILABLE', 'The model could not answer. Check the provider or switch models.');
}

export async function streamModel(target, system, messages, onChunk, signal) {
  const { provider, model, url, headers } = target;
  const local = provider === 'ollama';
  const claude = provider === 'claude';
  const body = { model, stream: true, messages: claude ? messages : [{ role: 'system', content: system }, ...messages] };
  if (claude) Object.assign(body, { system, max_tokens: 1200 });
  else if (local) body.options = { num_predict: 1000 };
  else if (provider === 'openai') body.max_completion_tokens = 1800;
  else body.max_tokens = 1800;

  let answer = '';
  let done = false;
  let truncated = false;
  function consume(line) {
    if (!line || (!local && !line.startsWith('data:'))) return;
    const data = local ? line : line.slice(5).trim();
    if (data === '[DONE]') { done = true; return; }
    if (!data) return;
    const frame = JSON.parse(data);
    if (frame.error || frame.type === 'error') throw modelError();
    const choice = frame.choices?.[0];
    const text = local ? frame.message?.content : claude
      ? (frame.delta?.type === 'text_delta' ? frame.delta.text : '') : choice?.delta?.content;
    if (typeof text === 'string' && text) {
      answer += text;
      onChunk(text);
    }
    truncated ||= ['length', 'max_tokens'].includes(choice?.finish_reason ?? frame.delta?.stop_reason ?? frame.done_reason);
    done ||= local ? frame.done === true : claude ? frame.type === 'message_stop' : choice?.finish_reason === 'stop';
  }

  try {
    const response = await fetch(url, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), redirect: 'error', signal,
    });
    if (!response.ok || !response.body) throw modelError(response.status);
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const packet of response.body) {
      buffer += decoder.decode(packet, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) consume(line.trim());
    }
    consume((buffer + decoder.decode()).trim());
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (signal.aborted) throw new HttpError(504, 'CHAT_TIMEOUT', 'Response timed out. Try a smaller model or a shorter question.');
    throw modelError();
  }
  if (!done || !answer.trim() || truncated) throw new HttpError(503, 'MODEL_INCOMPLETE', 'The model returned an incomplete answer. Try a shorter question or switch models.');
  return answer;
}

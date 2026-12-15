import test from 'node:test';
import assert from 'node:assert/strict';
import { chatTarget, localModels, streamModel } from '../services/chatModels.js';
import { findHelp } from '../services/helpGuide.js';

const key = 'fixture-only-key';
const messages = [{ role: 'user', content: 'Show the latest commit' }];

test('Guide matches common questions and avoids guessing outside Respro', () => {
  for (const [question, topic] of [
    ['How do I open a private repository?', /Private/],
    ['How do I open a GitHub repository?', /Opening/],
    ['Why are my commits missing after sync?', /Missing/],
    ['How do I add tasks?', /task board/],
    ['How can I use Claude?', /answer source/],
    ['How do I check merge conflicts?', /Reviewing/],
    ['What is Respro?', /Getting started/],
  ]) assert.match(findHelp(question)[0].title, topic, question);
  assert.deepEqual(findHelp('capital of France'), []);
});

test('Only installed local models are selectable and remote Ollama entries are excluded', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ models: [
    { name: 'atlas:1b' }, { name: 'another:cloud' }, { name: 'remote', remote_model: 'remote' }, { name: 'nomic-embed-text' },
  ] }));
  assert.deepEqual((await localModels()).models, ['atlas:1b']);
  assert.equal((await chatTarget({ provider: 'ollama', model: 'atlas:1b' })).model, 'atlas:1b');
  await assert.rejects(chatTarget({ provider: 'ollama', model: 'other' }), { code: 'MISSING_MODEL' });
  await assert.rejects(chatTarget({}, false), { code: 'LOCAL_SIGN_IN' });
});

test('Cloud requests require consent, a fixed provider and a key', async () => {
  await assert.rejects(chatTarget({ provider: 'openai', apiKey: key }), { code: 'CHAT_CONSENT' });
  await assert.rejects(chatTarget({ provider: 'gemini', consent: true }), { code: 'INVALID_KEY' });
  await assert.rejects(chatTarget({ provider: 'unknown' }), { code: 'INVALID_PROVIDER' });
});

for (const [provider, host] of Object.entries({
  claude: 'api.anthropic.com', openai: 'api.openai.com', gemini: 'generativelanguage.googleapis.com',
})) {
  test(provider + ' submits the selected model and streams text without credentials in the body', async t => {
    const target = await chatTarget({ provider, apiKey: key, model: 'test-model', consent: true });
    let sent;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      sent = { url, ...options };
      const parts = provider === 'claude'
        ? ['event: content_block_delta', 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello"}}', 'data: {"type":"message_stop"}']
        : ['data: {"choices":[{"delta":{"content":"Hello"}}]}', 'data: [DONE]'];
      const bytes = new TextEncoder().encode(parts.join('\r\n\r\n'));
      return new Response(new ReadableStream({
        start(controller) { controller.enqueue(bytes.slice(0, 19)); controller.enqueue(bytes.slice(19)); controller.close(); },
      }));
    });
    const chunks = [];
    const answer = await streamModel(target, 'system', messages, text => chunks.push(text), AbortSignal.timeout(5000));
    assert.equal(answer, 'Hello');
    assert.deepEqual(chunks, ['Hello']);
    assert.equal(new URL(sent.url).hostname, host);
    assert.equal(sent.redirect, 'error');
    assert.equal(JSON.parse(sent.body).model, 'test-model');
    assert.equal(sent.body.includes(key), false);
    assert.equal(provider === 'claude' ? sent.headers['x-api-key'] : sent.headers.Authorization, provider === 'claude' ? key : 'Bearer ' + key);
  });
}

test('Incomplete streams and provider failures yield safe errors', async t => {
  const target = await chatTarget({ provider: 'openai', apiKey: key, consent: true, model: 'test' });
  const send = () => streamModel(target, 'system', messages, () => {}, AbortSignal.timeout(5000));
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(key, { status: 401 }));
  await assert.rejects(send(), error => error.code === 'KEY_REJECTED' && !error.message.includes(key));
  mock.mock.mockImplementation(async () => new Response('data: {"choices":[{"delta":{"content":"unfinished"}}]}'));
  await assert.rejects(send(), { code: 'MODEL_INCOMPLETE' });
});

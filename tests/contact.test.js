import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createContactHandler } from '../src/lib/contact.js';

const form = {
  name: 'HDP Test Visitor', email: 'visitor@example.com', company: 'Test Company',
  interest: 'development', message: 'Testing the inquiry workflow.', website: '',
  submissionId: '12345678-1234-4123-8123-123456789abc',
};
const env = { RESEND_API_KEY: 'test-fixture-only', CONTACT_FROM_EMAIL: 'HDP Website <website@notifications.example.com>' };
const request = (data = form, headers = {}) => new Request('https://example.com/api/contact', {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: 'https://example.com', ...headers },
  body: JSON.stringify(data),
});
const successfulProvider = () => Response.json({ id: 'email-test-id' });
const setup = (opts = {}) => {
  const sent = [];
  const logs = [];
  const handler = createContactHandler({
    env, log: { error: (...args) => logs.push(args) },
    fetchEmail: async (...args) => { sent.push(args); return successfulProvider(); },
    ...opts,
  });
  return { handler, sent, logs };
};

test('sends all fields to the fixed HDP inbox with visitor reply-to and provider acceptance', async () => {
  const { handler, sent } = setup();
  const result = await handler(request({ ...form, to: 'attacker@example.com', from: 'attacker@example.com', subject: 'untrusted' }));
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { ok: true });
  assert.equal(sent.length, 1);
  const [url, options] = sent[0];
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.Authorization, 'Bearer test-fixture-only');
  const email = JSON.parse(options.body);
  assert.deepEqual(email.to, ['info@hrtgdev.com']);
  assert.equal(email.from, env.CONTACT_FROM_EMAIL);
  assert.equal(email.reply_to, form.email);
  assert.equal(email.subject, 'HDP website inquiry — Development Opportunity');
  assert(email.text.includes(form.name) && email.text.includes(form.message) && email.text.includes(form.company));
  assert(!('html' in email) && !('cc' in email) && !('bcc' in email));
});

test('identical request retries reuse the idempotency key; updated content gets a new one', async () => {
  const { handler, sent } = setup();
  await handler(request());
  await handler(request());
  await handler(request({ ...form, message: 'Updated message' }));
  assert.equal(sent[0][1].headers['Idempotency-Key'], sent[1][1].headers['Idempotency-Key']);
  assert.notEqual(sent[0][1].headers['Idempotency-Key'], sent[2][1].headers['Idempotency-Key']);
});

test('invalid, spam-trap, injection and overlong input cannot send email', async () => {
  const { handler, sent } = setup();
  for (const invalid of [
    { name: '' }, { email: 'not-an-email' }, { email: 'visitor@example.com, spam@example.com' },
    { email: 'visitor@example.com\nBCC:spam@example.com' }, { message: ' ' },
    { name: 'a'.repeat(121) }, { message: 'a'.repeat(5001) },
    { website: 'https://spam.example.com' }, { interest: '__proto__' },
    { submissionId: 'not-a-uuid' }, { company: {} },
  ]) assert.equal((await handler(request({ ...form, ...invalid }))).status, 400);
  assert.equal(sent.length, 0);
});

test('rejects foreign origin, unsupported media and oversized request bodies', async () => {
  const { handler, sent } = setup();
  assert.equal((await handler(request(form, { origin: 'https://unrelated.test' }))).status, 403);
  assert.equal((await handler(request(form, { 'sec-fetch-site': 'cross-site' }))).status, 403);
  assert.equal((await handler(request(form, { 'content-type': 'text/plain' }))).status, 415);
  assert.equal((await handler(request({ ...form, message: 'a'.repeat(33000) }))).status, 413);
  const malformed = new Request('https://example.com/api/contact', {
    method: 'POST', headers: { origin: 'https://example.com', 'content-type': 'application/json' }, body: '{',
  });
  assert.equal((await handler(malformed)).status, 400);
  assert.equal(sent.length, 0);
});

test('missing credentials return a visible error rather than false success', async () => {
  const { handler, sent } = setup({ env: {} });
  const result = await handler(request());
  assert.equal(result.status, 503);
  assert.equal((await result.json()).ok, false);
  assert.equal(sent.length, 0);
});

test('provider failure, network timeout and missing receipt never show success', async () => {
  for (const fetchEmail of [
    async () => Response.json({ message: 'provider internal details' }, { status: 401 }),
    async () => { throw new Error('private network error'); },
    async () => Response.json({}),
    async () => new Response('invalid JSON', { status: 200 }),
  ]) {
    const { handler } = setup({ fetchEmail });
    const result = await handler(request());
    assert.equal(result.status, 502);
    const data = await result.json();
    assert.equal(data.ok, false);
    assert(data.error.includes('info@hrtgdev.com'));
    assert(!data.error.includes('provider internal details'));
  }
});

test('burst limiter returns retry guidance and resets after its time window', async () => {
  let time = 0;
  const { handler, sent } = setup({ now: () => time });
  for (let i = 0; i < 5; i++) assert.equal((await handler(request())).status, 200);
  const throttled = await handler(request());
  assert.equal(throttled.status, 429);
  assert.equal(throttled.headers.get('Retry-After'), '900');
  assert.equal(sent.length, 5);
  time = 15 * 60 * 1000;
  assert.equal((await handler(request())).status, 200);
});

// Exercise the exact submit callback from the React component, including retry
// and error state, without a browser or any actual outgoing message.
test('client waits for server acceptance and preserves failed submissions for retry', async () => {
  const source = fs.readFileSync(new URL('../src/views/Contact.jsx', import.meta.url), 'utf8');
  const handler = source.match(/const handleSubmit = async \(e\) => \{[\s\S]*?\n  \};/)[0];
  const events = [];
  const requests = [];
  let reply = Response.json({ ok: false, error: 'Delivery unavailable' }, { status: 503 });
  const context = vm.createContext({
    inFlight: { current: false },
    submissionId: { current: null },
    crypto: { randomUUID: () => form.submissionId },
    formData: form,
    setIsSubmitting: v => events.push(['submitting', v]),
    setIsSubmitted: v => events.push(['submitted', v]),
    setError: v => events.push(['error', v]),
    fetch: async (url, options) => { requests.push({ url, options }); return reply; },
  });
  await vm.runInContext(handler + '\nhandleSubmit({preventDefault() {}})', context);
  assert(!events.some(e => e[0] === 'submitted'));
  assert(events.some(e => e[0] === 'error' && e[1] === 'Delivery unavailable'));
  reply = Response.json({ ok: true });
  await vm.runInContext('handleSubmit({preventDefault() {}})', context);
  assert(events.some(e => e[0] === 'submitted' && e[1] === true));
  assert.equal(requests[0].url, '/api/contact');
  assert.equal(requests[0].options.body, requests[1].options.body);
  assert.equal(context.inFlight.current, false);
});

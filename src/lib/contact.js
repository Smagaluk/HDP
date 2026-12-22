import { createHash } from 'node:crypto';

const MAX_BODY_BYTES = 32 * 1024;
const RECIPIENT = 'info@hrtgdev.com';
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_PER_INSTANCE = 40;
const interests = Object.freeze({
  investment: 'Investment Partnership',
  development: 'Development Opportunity',
  municipal: 'Municipal Partnership',
  general: 'General Inquiry',
});

const response = (status, body, headers = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const failure = (status, error, headers) => response(status, { ok: false, error }, headers);
const unavailable = 'The message could not be sent right now. Please try again or email info@hrtgdev.com directly.';

function validOrigin(request) {
  const origin = request.headers.get('origin');
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  if (!origin) return false;
  try {
    const originUrl = new URL(origin);
    const host = request.headers.get('host') || new URL(request.url).host;
    return ['http:', 'https:'].includes(originUrl.protocol) && originUrl.host === host;
  } catch {
    return false;
  }
}

async function readJson(request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return { status: 415 };
  }
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return { status: 413 };
  if (!request.body) return { status: 400 };
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        return { status: 413 };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { data: JSON.parse(text) };
  } catch {
    return { status: 400 };
  } finally {
    reader.releaseLock();
  }
}

const field = (value, max, required = false, singleLine = false) => {
  if (value == null && !required) return '';
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if ((required && !trimmed) || trimmed.length > max || /\x00/.test(trimmed) ||
      (singleLine && /[\r\n]/.test(trimmed))) return null;
  return trimmed;
};

function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (data.website !== undefined && data.website !== '') return null;
  const name = field(data.name, 120, true, true);
  const email = field(data.email, 254, true, true);
  const company = field(data.company, 150, false, true);
  const interest = field(data.interest, 40, false, true);
  const message = field(data.message, 5000, true);
  const submissionId = field(data.submissionId, 36, true, true);
  if ([name, email, company, interest, message, submissionId].some(v => v === null)) return null;
  // Reject header injection, display-name formats and multiple recipients.
  if (!/^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(email)) return null;
  if (interest && !Object.hasOwn(interests, interest)) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId)) return null;
  return { name, email, company, interest: interests[interest] || 'General Inquiry', message, submissionId };
}

// This limits bursts in one warm server instance. It is not a distributed firewall.
function createLimiter(now) {
  const buckets = new Map();
  let globalCount = 0;
  let expiresAt = 0;
  return (request) => {
    const time = now();
    if (time >= expiresAt) {
      buckets.clear();
      globalCount = 0;
      expiresAt = time + WINDOW_MS;
    }
    const ip = request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for') || 'unknown';
    const key = ip.split(',')[0].trim().slice(0, 100);
    const count = buckets.get(key) || 0;
    if (globalCount >= MAX_PER_INSTANCE || count >= MAX_PER_IP) {
      return Math.max(1, Math.ceil((expiresAt - time) / 1000));
    }
    buckets.set(key, count + 1);
    globalCount += 1;
    return 0;
  };
}

/** Dependency injection permits testing the real handler without sending email. */
export function createContactHandler({
  env = process.env,
  fetchEmail = (...args) => fetch(...args),
  now = Date.now,
  log = console,
} = {}) {
  const limit = createLimiter(now);

  return async (request) => {
    if (!validOrigin(request)) return failure(403, 'Please submit the form from the HDP website.');

    const result = await readJson(request);
    if (result.status) return failure(result.status, 'Invalid form submission.');
    const entry = validate(result.data);
    if (!entry) return failure(400, 'Please check your name, email address, and message and try again.');

    const apiKey = env.RESEND_API_KEY?.trim();
    const sender = env.CONTACT_FROM_EMAIL?.trim();
    if (!apiKey || !sender) {
      log.error('HDP contact: email delivery is not configured');
      return failure(503, unavailable);
    }

    const retryAfter = limit(request);
    if (retryAfter) return failure(429, 'Too many submissions. Please try again later or email info@hrtgdev.com directly.', { 'Retry-After': String(retryAfter) });

    // No visitor-controlled From, To, CC, BCC, subject or HTML.
    const mail = {
      from: sender,
      to: [RECIPIENT],
      reply_to: entry.email,
      subject: 'HDP website inquiry — ' + entry.interest,
      text: [
        'New inquiry submitted through the Heritage Development Partners website.',
        '',
        'Name: ' + entry.name,
        'Email: ' + entry.email,
        'Company: ' + (entry.company || 'Not provided'),
        'Area of interest: ' + entry.interest,
        '',
        'Message:',
        entry.message,
        '',
        'Submission reference: ' + entry.submissionId,
      ].join('\n'),
      tags: [{ name: 'source', value: 'hdp_contact_form' }],
    };
    // Identical retries with the same form ID and message use the same provider key.
    const fingerprint = createHash('sha256').update(JSON.stringify(mail)).digest('hex');

    try {
      const sent = await fetchEmail('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'Idempotency-Key': 'hdp-contact/' + fingerprint,
        },
        body: JSON.stringify(mail),
        signal: AbortSignal.timeout(10000),
        cache: 'no-store',
      });
      if (!sent.ok) {
        // Do not log the message, email address, API key, or provider response body.
        log.error('HDP contact: provider rejected submission (HTTP ' + sent.status + ')');
        return failure(502, unavailable);
      }
      const confirmation = await sent.json();
      if (!confirmation || typeof confirmation.id !== 'string' || !confirmation.id) {
        log.error('HDP contact: provider returned no message ID');
        return failure(502, unavailable);
      }
      return response(200, { ok: true });
    } catch {
      log.error('HDP contact: email provider could not be reached');
      return failure(502, unavailable);
    }
  };
}

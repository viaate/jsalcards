// What the posting tool prints: times a person reads, and errors without the key or any header.

/** `text` with the key, any bearer token and the signature of an upload address taken out. */
export function redact(text, key = process.env.ZERNIO_API_KEY) {
  let clean = String(text);
  if (key) clean = clean.replaceAll(key, '[key]');
  return clean
    .replace(/\bsk_[A-Za-z0-9_-]{8,}/g, '[key]')
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [key]')
    .replace(/\bX-Amz-([A-Za-z-]+)=[^&\s"']+/gi, 'X-Amz-$1=[hidden]');
}

/** A 401 with one of these is about a connected account, any other about the key. */
const OF_AN_ACCOUNT = ['reconnect_required', 'platform_api_error'];

/**
 * An error as lines to print. Only fields the API is known to use for its own words are read, so
 * a request, its headers or its body can never come along.
 */
export function explain(error, env = process.env) {
  const e = error ?? {};
  const status = e.status ?? e.statusCode;
  if (status === 401 && !env.ZERNIO_API_KEY && !OF_AN_ACCOUNT.includes(e.code)) {
    return "Zernio's key is missing in both places: ZERNIO_API_KEY is not in the .env file at the top of the repository, and this machine's network adds none for api.zernio.com and zernio.com.";
  }
  const about = [status || null, e.code].filter(Boolean).join(' ');
  const lines = [`${e.message ?? String(error)}${about ? ` (${about})` : ''}`];
  if (e.param) lines.push(`  field: ${e.param}`);
  for (const i of e.issues ?? []) lines.push(`  ${i.path}: ${i.message}`);
  if (e.accepted?.length) lines.push(`  accepted: ${e.accepted.join(', ')}`);
  if (e.platformError?.message) lines.push(`  the platform said: ${e.platformError.message}`);
  if (e.requestId) lines.push(`  request id for Zernio's support: ${e.requestId}`);
  return redact(lines.join('\n'));
}

const EASTERN = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** An instant as "Wed, Dec 16, 7:15 AM ET". */
export function when(instant) {
  const date = new Date(instant ?? NaN);
  return Number.isNaN(date.getTime())
    ? 'no time'
    : `${EASTERN.format(date).replaceAll('\u202f', ' ')} ET`;
}

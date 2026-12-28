/**
 * Snowlight accounts API (Cloudflare Worker, D1). Routes are all under /v1, but for the API for
 * other people's programs, which is under /open/v1 and off (src/open/, docs/open-api.md).
 *
 * CPU budget: the free plan allows 10 ms of CPU per request. Every route here
 * is a few D1 queries and at most a couple of SHA-256s over short inputs; the
 * slow password work (PBKDF2, 600,000 iterations) happens in the browser, so
 * the Worker never sees a password. Keep it that way: no slow hashing and no
 * parsing of large files in this Worker.
 */

import * as account from './account';
import * as admin from './admin';
import * as friends from './friends';
import * as google from './google';
import * as names from './names';
import * as notify from './notify';
import * as phones from './phones';
import * as open from './open/index';
import { sweepOpen } from './open/keys';
import * as trips from './trips';
import { sweep } from './auth';
import { HttpError, allowedOrigin, corsHeaders, json, type Env } from './http';
import { prepareBlocklist } from './usernames/check';
import { search } from './search';

// The username lists compile here, at startup, which has its own time limit,
// and a few checks run so the code is compiled too: no request pays for either.
prepareBlocklist(true);
// The Flights alert email's words too (google.ts prepareEmail).
google.prepareEmail();

export type { Env } from './http';

type Handler = (env: Env, request: Request, now: number, param: string) => Promise<Response>;

const routes: [method: string, pattern: RegExp, handler: Handler][] = [
  ['POST', /^\/v1\/signup$/, account.signup],
  ['POST', /^\/v1\/login$/, account.login],
  ['POST', /^\/v1\/login\/salt$/, names.loginSalt],
  ['GET', /^\/v1\/usernames\/check$/, names.checkName],
  ['PUT', /^\/v1\/me\/username$/, names.putUsername],
  ['GET', /^\/v1\/admin\/moderation$/, names.moderation],
  ['POST', /^\/v1\/admin\/moderation\/terms$/, names.addTerm],
  ['DELETE', /^\/v1\/admin\/moderation\/terms\/([^/]+)$/, names.removeTerm],
  ['GET', /^\/v1\/admin\/moderation\/scan$/, names.scanNames],
  ['POST', /^\/v1\/admin\/users\/([^/]+)\/rename$/, names.renameUser],
  ['POST', /^\/v1\/logout$/, account.logout],
  ['GET', /^\/v1\/me$/, account.me],
  ['PATCH', /^\/v1\/me$/, account.updateMe],
  ['DELETE', /^\/v1\/me$/, account.deleteMe],
  ['PUT', /^\/v1\/me\/schools$/, account.putSchools],
  ['PUT', /^\/v1\/me\/push$/, notify.putPush],
  ['DELETE', /^\/v1\/me\/push$/, notify.deletePush],
  ['GET', /^\/v1\/me\/notify$/, notify.getNotify],
  ['PATCH', /^\/v1\/me\/notify$/, notify.patchNotify],
  ['GET', /^\/v1\/me\/trips$/, trips.listTrips],
  ['POST', /^\/v1\/me\/trips$/, trips.addTrip],
  ['PATCH', /^\/v1\/me\/trips\/([^/]+)$/, trips.patchTrip],
  ['DELETE', /^\/v1\/me\/trips\/([^/]+)$/, trips.deleteTrip],
  ['GET', /^\/v1\/me\/flights\/notify$/, trips.getFlightsNotify],
  ['PATCH', /^\/v1\/me\/flights\/notify$/, trips.patchFlightsNotify],
  ['GET', /^\/v1\/me\/google$/, google.getGoogle],
  ['POST', /^\/v1\/me\/google\/start$/, google.startGoogle],
  ['POST', /^\/v1\/me\/google\/finish$/, google.finishGoogle],
  ['POST', /^\/v1\/me\/google\/calendar$/, google.importCalendar],
  ['DELETE', /^\/v1\/me\/google$/, google.disconnectGoogle],
  ['POST', /^\/v1\/internal\/flights\/mail$/, google.sendAlertMail],
  ['GET', /^\/v1\/admin\/summary$/, admin.summary],
  ['GET', /^\/v1\/admin\/users$/, admin.users],
  ['POST', /^\/v1\/admin\/users\/([^/]+)\/reset-password$/, admin.resetPassword],
  [
    'POST',
    /^\/v1\/admin\/users\/([^/]+)\/disable$/,
    (e, r, n, id) => admin.setDisabled(e, r, n, id, true),
  ],
  [
    'POST',
    /^\/v1\/admin\/users\/([^/]+)\/enable$/,
    (e, r, n, id) => admin.setDisabled(e, r, n, id, false),
  ],
  ['DELETE', /^\/v1\/admin\/users\/([^/]+)$/, admin.deleteUser],
  ['GET', /^\/v1\/admin\/overrides$/, admin.listOverrides],
  ['PUT', /^\/v1\/admin\/overrides$/, admin.putOverride],
  ['DELETE', /^\/v1\/admin\/overrides\/([^/]+)$/, admin.deleteOverride],
  ['GET', /^\/v1\/admin\/audit$/, admin.auditLog],
  ['GET', /^\/v1\/admin\/sources$/, admin.liveSources],
  // The app's own routes, with no account. Off unless PHONES and FRIENDS say on; DELETE always works.
  ['POST', /^\/v1\/phones$/, phones.addPhone],
  ['PUT', /^\/v1\/phones\/me$/, phones.putPhone],
  ['DELETE', /^\/v1\/phones\/me$/, phones.deletePhone],
  ['POST', /^\/v1\/friends$/, friends.makeGroup],
  ['GET', /^\/v1\/friends$/, friends.getGroup],
  ['POST', /^\/v1\/friends\/join$/, friends.join],
  ['PUT', /^\/v1\/friends\/me$/, friends.putPick],
  ['DELETE', /^\/v1\/friends\/me$/, friends.leave],
  ['POST', /^\/v1\/friends\/look$/, friends.look],
  ['POST', /^\/v1\/friends\/code$/, friends.newCode],
  ['DELETE', /^\/v1\/friends\/members\/([^/]+)$/, friends.removeMember],
  ['DELETE', /^\/v1\/admin\/friends\/([^/]+)$/, friends.adminDelete],
];

function withCors(response: Response, cors: Record<string, string>): Response {
  for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
  return response;
}

export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  const url = new URL(request.url);
  // The API for other people's programs, before the origins: it answers any (docs/open-api.md).
  const openOn = env.OPEN_API === 'on';
  if (openOn && open.isReading(url.pathname)) return open.openApi(request, env, now);
  const originHeader = request.headers.get('Origin');
  const origin = allowedOrigin(env, originHeader);
  const cors = corsHeaders(origin);
  // A browser on another site gets no CORS grant; a state-changing call from one is refused outright.
  if (originHeader !== null && origin === null && request.method !== 'GET')
    return json(403, { error: 'origin' });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  try {
    if (request.method === 'GET' && url.pathname === '/v1/health')
      return json(200, { ok: true, api: 1 }, cors);
    if (request.method === 'GET' && url.pathname === '/v1/push/key')
      return withCors(await notify.pushKey(env), cors);
    if (request.method === 'GET' && url.pathname === '/v1/google/config')
      return withCors(google.googleConfig(env), cors);
    if (request.method === 'GET' && url.pathname === '/v1/overrides')
      return await admin.publicOverrides(env, now, cors);
    // Open to any origin: the site's own public name lists and id files, as JSON.
    if (request.method === 'GET' && url.pathname === '/v1/search') return await search(url);
    for (const [method, pattern, handler] of openOn ? [...routes, ...open.ownRoutes] : routes) {
      const match = pattern.exec(url.pathname);
      if (match === null) continue;
      if (request.method !== method) continue;
      let param = '';
      try {
        param = match[1] === undefined ? '' : decodeURIComponent(match[1]);
      } catch {
        throw new HttpError(404, 'not_found');
      }
      return withCors(await handler(env, request, now, param), cors);
    }
    return json(404, { error: 'not_found' }, cors);
  } catch (error) {
    if (error instanceof HttpError)
      return json(error.status, { error: error.code, ...error.extra }, cors);
    console.error('unhandled', error instanceof Error ? error.message : 'error');
    return json(500, { error: 'server' }, cors);
  }
}

/**
 * The daily run (wrangler.toml [triggers]): drops expired sessions with their
 * push subscriptions and expired username holds (auth.ts sweep), trips long past (trips.ts) and
 * Google connects never finished (google.ts). Then, on their own so that neither can stop the
 * rest, phones not seen for 90 days (phones.ts), friends not seen for 60, old invite codes and
 * last school year's groups (friends.ts), and the API's old days and unused keys (open/keys.ts),
 * whether their switches are on or off. A failed run logs one line without any data and the next
 * day's run tries again.
 */
export async function daily(env: Env, now: number): Promise<void> {
  try {
    await sweep(env, now);
    await env.DB.batch([...trips.sweepTrips(env, now), google.sweepGoogle(env, now)]);
  } catch {
    console.error('daily sweep failed');
  }
  try {
    await env.DB.batch(phones.sweepPhones(env, now));
  } catch {
    console.error('daily phones sweep failed');
  }
  try {
    await env.DB.batch(friends.sweepFriends(env, now));
  } catch {
    console.error('daily friends sweep failed');
  }
  try {
    await env.DB.batch(sweepOpen(env, now));
  } catch {
    console.error('daily open sweep failed');
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
  scheduled(controller: ScheduledController, env: Env): Promise<void> {
    return daily(env, controller.scheduledTime);
  },
} satisfies ExportedHandler<Env>;

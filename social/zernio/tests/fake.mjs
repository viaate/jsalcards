// Zernio's API v2 as far as the tool uses it, in memory: the official SDK talks to it through a
// `fetch` that never leaves this file. It keeps idempotency keys the way the docs say: 24 hours,
// the same key with another body refused.
import { clientOf } from '../client.mjs';

export const KEY = 'sk_test0000000000000000000000000000';
const DAY = 86_400_000;

const account = (platform, more = {}) => ({
  id: `acc-${platform}`,
  platform,
  username: 'snowlightmap',
  status: 'connected',
  isActive: true,
  needsReconnection: false,
  isEnabled: true,
  ...more,
});

export function fakeZernio({
  accounts = [account('instagram'), account('tiktok')],
  env = { ZERNIO_API_KEY: KEY },
} = {}) {
  const api = {
    accounts,
    posts: [],
    keys: new Map(),
    calls: [],
    clock: 0,
    uploads: 0,
    /** TikTok's lists by country: the clip ids on each. One that is not here is refused. */
    lists: {},
    /** Set to change or break the next answer: (call) => Response or undefined. */
    meddle: () => undefined,
  };
  const json = (status, body) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const refuse = (status, code, message) =>
    json(status, {
      error: {
        code,
        type: 'invalid_request_error',
        message,
        param: null,
        issues: [],
        requestId: 'req-1',
        retryable: false,
        docUrl: '',
      },
    });
  const page = (data) => json(200, { data, pagination: { nextCursor: null, hasMore: false } });

  function createPost(call) {
    const key = call.headers.get('idempotency-key');
    const sent = JSON.stringify(call.body);
    const used = api.keys.get(key);
    if (used && api.clock - used.at < DAY) {
      return used.sent === sent
        ? json(201, used.answer)
        : refuse(422, 'idempotency_key_reused', 'This key was used with another body.');
    }
    const post = {
      id: `post-${api.keys.size + 1}`,
      status: call.body.isDraft ? 'draft' : 'scheduled',
      content: call.body.content,
      externalId: call.body.externalId ?? null,
      scheduledFor: new Date(call.body.scheduledFor ?? 0).toISOString(),
      mediaItems: call.body.mediaItems,
      platforms: call.body.platforms.map((p) => ({
        ...p,
        status: 'pending',
        platformPostId: null,
        platformPostUrl: null,
        publishedAt: null,
        error: null,
        platformError: null,
        deferral: null,
        removedFromPlatformAt: null,
      })),
    };
    api.posts.push(post);
    api.keys.set(key, { sent, answer: post, at: api.clock });
    return json(201, post);
  }

  function route(call) {
    const { method, pathname, query } = call;
    const id = /^\/v2\/posts\/([^/]+)$/.exec(pathname)?.[1];
    if (method === 'GET' && pathname === '/v2/accounts') return page(api.accounts);
    if (method === 'POST' && pathname === '/v2/media/uploads') {
      api.uploads += 1;
      return json(201, {
        id: `up-${api.uploads}`,
        uploadUrl: `https://store.test/${api.uploads}?X-Amz-Signature=secret`,
        url: '',
        expiresIn: 3600,
      });
    }
    if (method === 'GET' && pathname.endsWith('/tiktok/commercial-music')) {
      const clips = api.lists[query.get('countryCode')];
      return clips === undefined
        ? json(500, { error: 'The list is not there.' })
        : json(200, { tracks: clips.map((id) => ({ name: 'A song', clip: { id } })) });
    }
    const done = /^\/v2\/media\/uploads\/up-(\d+)\/complete$/.exec(pathname)?.[1];
    if (method === 'POST' && done)
      return json(200, { id: `up-${done}`, url: `https://media.test/${done}.mp4` });
    if (method === 'POST' && pathname === '/v2/posts/validations')
      return json(200, { valid: true, issues: [], destinations: [] });
    if (method === 'GET' && pathname === '/v2/posts') {
      return page(
        api.posts.filter(
          (p) =>
            ['externalId', 'status'].every((f) => !query.has(f) || p[f] === query.get(f)) &&
            (!query.has('platform') ||
              p.platforms.some((leg) => query.get('platform').split(',').includes(leg.platform))),
        ),
      );
    }
    if (method === 'POST' && pathname === '/v2/posts') return createPost(call);
    const post = api.posts.find((p) => p.id === id);
    if (id && !post) return refuse(404, 'post_not_found', 'No such post.');
    if (method === 'GET' && id) return json(200, post);
    if (method === 'DELETE' && id) {
      api.posts = api.posts.filter((p) => p !== post);
      return json(200, { id, deleted: true });
    }
    throw new Error(`The fake has no ${method} ${pathname}`);
  }

  /** The answer to one request, `path` as in "/v2/posts?limit=100". */
  const answer = async (path, { method = 'GET', headers, body } = {}) => {
    const url = new URL(path, 'https://zernio.test');
    const call = {
      method,
      pathname: url.pathname,
      query: url.searchParams,
      headers: new Headers(headers),
      body: typeof body === 'string' && body !== '' ? JSON.parse(body) : undefined,
    };
    api.calls.push(call);
    return (await api.meddle(call)) ?? route(call);
  };

  const zernio = clientOf(env, {
    v2: { maxRetries: 0 },
    fetch: (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      return answer(`${url.pathname}${url.search}`, init);
    },
  });
  const count = (method, pathname) =>
    api.calls.filter((c) => c.method === method && c.pathname === pathname).length;
  return Object.assign(api, { v2: zernio.v2, zernio, json, refuse, count, answer });
}

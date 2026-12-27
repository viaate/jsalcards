// The one door to Zernio, and the two ways its key gets there: ZERNIO_API_KEY in the environment, or,
// with ZERNIO_KEY_FROM_PROXY=1, a network whose proxy puts it on each request to api.zernio.com (API v2) and
// zernio.com (v1) by itself. Then this program never sees it, and sends a placeholder where it goes.
import Zernio from '@zernio/node';

/** Sent with the switch: the network puts the real key in its place, or Zernio says 401. */
export const PLACEHOLDER = 'placeholder-the-network-puts-the-key-here';

/** Whether the network adds the key: only when somebody says so. A key of its own is then not used. */
export const fromProxy = (env) => env.ZERNIO_KEY_FROM_PROXY === '1';

/** Why Zernio cannot be asked, or null. Known before the first request. */
export function noKey(env) {
  if (!fromProxy(env)) {
    return env.ZERNIO_API_KEY
      ? null
      : "Zernio's key is missing: put ZERNIO_API_KEY in the .env file at the top of the repository, or set ZERNIO_KEY_FROM_PROXY=1 on a machine whose network adds the key by itself. Nothing was asked.";
  }
  // Past the proxy only the placeholder would get there.
  return (env.HTTPS_PROXY || env.https_proxy) && [undefined, '1'].includes(env.NODE_USE_ENV_PROXY)
    ? null
    : 'ZERNIO_KEY_FROM_PROXY=1 says that the proxy adds the key, but there is no proxy (HTTPS_PROXY), or NODE_USE_ENV_PROXY turns it off. Nothing was asked.';
}

export function clientOf(env, more = {}) {
  const why = noKey(env);
  if (why !== null) throw new Error(why);
  return new Zernio({ ...more, apiKey: fromProxy(env) ? PLACEHOLDER : env.ZERNIO_API_KEY });
}

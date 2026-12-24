// The one door to Zernio. The key is ZERNIO_API_KEY; on a machine without it the network may add the
// Authorization header by itself for zernio.com, in place of whatever is sent.
import Zernio from '@zernio/node';

/** Sent where there is no key: the network puts the real one in its place, or Zernio says 401. */
export const STAND_IN = 'added-by-the-network';

export const hasKey = (env) => Boolean(env.ZERNIO_API_KEY);

export const clientOf = (env, more = {}) =>
  new Zernio({ ...more, apiKey: hasKey(env) ? env.ZERNIO_API_KEY : STAND_IN });

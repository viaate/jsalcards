/**
 * Some machines have a network that adds a service's key to each request by itself, and it does so
 * in its proxy; Node's own fetch goes past a proxy unless it is told to use it before it starts.
 */
import { spawnSync } from 'node:child_process';
import process from 'node:process';

/** Node says of its own proxy support that it is new: not news for who runs this. */
export const QUIET = '--disable-warning=UNDICI-EHPA';

/**
 * Starts this same command again with the proxy in use, where there is one, and ends with it.
 * To be called before anything else is done; answers when there is nothing to do.
 */
export function throughProxy(): void {
  const { HTTPS_PROXY, https_proxy, NODE_USE_ENV_PROXY } = process.env;
  if (NODE_USE_ENV_PROXY !== undefined || (HTTPS_PROXY ?? https_proxy ?? '') === '') return;
  const { status } = spawnSync(
    process.execPath,
    [QUIET, ...process.execArgv, ...process.argv.slice(1)],
    { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } },
  );
  process.exit(status ?? 1);
}

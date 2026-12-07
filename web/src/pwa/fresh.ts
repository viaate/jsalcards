/**
 * Opens the newest version of the site a visit has already downloaded, before the page starts.
 *
 * After a deploy, the worker that holds the old version keeps serving it while the new one
 * installs in the background; the new one then waits (register.ts). A reload alone does not
 * switch: the waiting worker takes over only once every Snowlight tab has closed, or this one is
 * hidden. So a visitor who reloads, or opens the site again with a tab still open elsewhere, kept
 * the old version, with whatever a deploy had fixed still broken in it.
 *
 * Here, at the start of each visit, a version that is downloaded and waiting takes over and the
 * page reloads into it at once, before the map or any panel has started: nothing is lost, and old
 * code never runs against the new version's files. With nothing waiting, the page starts as it
 * is. It waits at most SWITCH_WAIT_MS in all, so a browser that never answers cannot hold the
 * page up.
 */

import { SKIP_WAITING_MESSAGE } from './config';

type Container = Pick<
  ServiceWorkerContainer,
  'controller' | 'getRegistration' | 'addEventListener' | 'removeEventListener'
>;

/** The parts of `window` the switch uses, so tests can hand it a fake. */
export interface FreshHost {
  readonly navigator: { readonly serviceWorker?: Container };
  readonly location: { reload(): void };
  setTimeout(handler: () => void, timeout: number): number;
  clearTimeout(id: number | undefined): void;
}

/** The longest the page waits for a waiting version to take over before it starts as it is. */
export const SWITCH_WAIT_MS = 2_000;

/**
 * Resolves true once a version that was downloaded and waiting, or already taking over, has taken
 * over this page, which then reloads into it; false, as soon as that is known, when no worker
 * controls the page or none is newer, and after `waitMs` when the switch has not happened, the
 * page then starting as it is. Never rejects.
 */
export function switchToWaitingVersion(
  host: FreshHost = window,
  waitMs: number = SWITCH_WAIT_MS,
): Promise<boolean> {
  const container = host.navigator.serviceWorker;
  // No worker support, or a first visit: there is no other version to switch to.
  if (container === undefined) return Promise.resolve(false);
  if (container.controller === null) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const onControllerChange = (): void => {
      finish(true);
    };
    const finish = (switched: boolean): void => {
      if (settled) return;
      settled = true;
      host.clearTimeout(timer);
      container.removeEventListener('controllerchange', onControllerChange);
      if (switched) host.location.reload();
      resolve(switched);
    };
    const timer = host.setTimeout(() => {
      finish(false);
    }, waitMs);
    container
      .getRegistration()
      .then((registration) => {
        if (settled) return;
        const waiting = registration?.waiting ?? null;
        const active = registration?.active ?? null;
        // Taking over right now, though this page came from the old one: as when another tab
        // switched it a moment ago. Only while it activates, so a steady page never waits.
        const takingOver =
          active !== null && active.state === 'activating' && active !== container.controller;
        if (waiting === null && !takingOver) {
          finish(false);
          return;
        }
        // The new version claims every open page as it takes over (config.ts, clientsClaim).
        container.addEventListener('controllerchange', onControllerChange);
        waiting?.postMessage(SKIP_WAITING_MESSAGE);
      })
      .catch(() => {
        finish(false);
      });
  });
}

/**
 * The trips host, with a made-up account and a stub client. Its reads: one at a time, never
 * started again by the effect that asked, a pause after one that failed, and Try again for the
 * reader. Its Google state on a return from Google (SAFE-R4-B1): the finish's answer is the
 * state, no read of it is ever sent beside the finish, even when two panels each asked for the
 * trips, and a panel that closes before the finish leaves nothing waiting.
 */
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SharedAccount } from '../../../account/shared';
import { tripsCopy } from '../../../copy-trips';
import type { FlightsFiles } from '../data';
import type * as Trips from '../trips';
import { GOOGLE_RETURN_KEY } from '../trips';
import type { GoogleConfig, GoogleState, Trip, TripsClient } from '../trips';

let account: SharedAccount | null = null;
/** Who is told of the page's account, in the order they asked. */
const watching = new Set<(account: SharedAccount | null) => void>();

vi.mock('../../../account/shared', () => ({
  watchAccount: (listener: (account: SharedAccount | null) => void) => {
    watching.add(listener);
    listener(account);
    return () => watching.delete(listener);
  },
}));

let client: TripsClient | null = null;

vi.mock('../trips', async (importOriginal) => ({
  ...(await importOriginal<typeof Trips>()),
  createTripsClient: () => client,
}));

const { TripsHost, RETRY_PAUSE_MS } = await import('../trips-host.svelte');
const { default: TripsPanel } = await import('../TripsPanel.svelte');

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: () => void;
}

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  let reject: () => void = () => undefined;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = () => {
      fail(new Error('made up'));
    };
  });
  return { promise, resolve, reject };
}

const CONFIG: GoogleConfig = {
  configured: true,
  client_id: 'made-up.apps.googleusercontent.com',
  gmail_demo: false,
  gmail_client_id: null,
};
const OLD: GoogleState = { configured: true, connected: true, email: 'old@example.com' };
const NEW: GoogleState = { configured: true, connected: true, email: 'pat@example.com' };

type Listener = (state: { ready: boolean; user: { id: string } | null }) => void;

/** A stub client whose trip lists answer only when the test says so, one per read. */
function stub(): {
  sent: string[];
  lists: Deferred<Trip[]>[];
  finish: Deferred<GoogleState>;
  /** Another account signs in on this page (null: signed out). */
  become: (user: string | null) => void;
} {
  const sent: string[] = [];
  const listeners: Listener[] = [];
  const lists: Deferred<Trip[]>[] = [];
  const finish = deferred<GoogleState>();
  client = {
    list: () => {
      sent.push('list');
      const answer = deferred<Trip[]>();
      lists.push(answer);
      return answer.promise;
    },
    googleConfig: () => Promise.resolve(CONFIG),
    google: () => {
      sent.push('google');
      return Promise.resolve(OLD);
    },
    finishGoogle: () => {
      sent.push('finish');
      return finish.promise;
    },
  } as unknown as TripsClient;
  account = {
    store: {
      subscribe: (listener: Listener) => {
        listeners.push(listener);
        listener({ ready: true, user: { id: 'made-up-user' } });
        return () => undefined;
      },
    },
  } as unknown as SharedAccount;
  const become = (user: string | null): void => {
    for (const listener of listeners)
      listener({ ready: true, user: user === null ? null : { id: user } });
  };
  return { sent, lists, finish, become };
}

/** A made-up saved trip. */
const TRIP: Trip = {
  id: 'made-up-trip',
  carrier: 'WN',
  number: 1234,
  from: 'MCI',
  to: 'LAX',
  day: '2026-01-05',
  leaves: 600,
  lands: 720,
  ticket: 'unsure',
  ticket_asked: true,
  need_by: null,
  source: 'typed',
};

const alive: AbortController[] = [];

function start(): InstanceType<typeof TripsHost> {
  const life = new AbortController();
  alive.push(life);
  return new TripsHost(life.signal);
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await new Promise((done) => setTimeout(done, 0));
}

afterEach(() => {
  for (const life of alive.splice(0)) life.abort();
  account = null;
  client = null;
  sessionStorage.clear();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/** The page's clock, moved on by hand. */
function clock(): (ms: number) => void {
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  return (ms) => {
    now += ms;
  };
}

/** My trips over `host`, as the mode shows it; returns the panel and what closes it. */
function open(host: InstanceType<typeof TripsHost>): { panel: HTMLElement; close: () => void } {
  const panel = document.createElement('div');
  document.body.append(panel);
  const shown = mount(TripsPanel, {
    target: panel,
    props: {
      host,
      byCode: new Map(),
      live: null,
      files: {} as FlightsFiles,
      now: Date.UTC(2026, 0, 5, 14),
      onopen: () => undefined,
      onclose: () => undefined,
      onsettle: () => undefined,
    },
  });
  flushSync();
  return {
    panel,
    close: () => {
      void unmount(shown);
      flushSync();
    },
  };
}

describe('reading the trips', () => {
  it('sends one read when two panels ask at once, and shows its answer', async () => {
    const { sent, lists } = stub();
    const host = start();
    host.load();
    host.load();
    expect(sent).toEqual(['list']);
    lists[0]?.resolve([TRIP]);
    await settle();
    expect(host.status).toBe('ready');
    expect(host.trips).toEqual([TRIP]);
    host.load();
    expect(sent.filter((call) => call === 'list')).toHaveLength(1);
  });

  it('reads again for an account that signs in while a read is out, and never shows the old one’s trips', async () => {
    const { lists, become } = stub();
    const host = start();
    host.load();
    become('another-made-up-user');
    expect(lists).toHaveLength(2);
    lists[0]?.resolve([TRIP]);
    await settle();
    expect(host.trips).toEqual([]);
    expect(host.status).toBe('loading');
    lists[1]?.resolve([]);
    await settle();
    expect(host.status).toBe('ready');
    expect(host.trips).toEqual([]);
  });

  it('shows no trips to a page signed out while the read was out', async () => {
    const { lists, become } = stub();
    const host = start();
    host.load();
    become(null);
    expect(host.status).toBe('signedOut');
    lists[0]?.resolve([TRIP]);
    await settle();
    expect(host.status).toBe('signedOut');
    expect(host.trips).toEqual([]);
  });

  it('keeps the trips a newer read brought when an older one fails after it', async () => {
    const pass = clock();
    const { lists } = stub();
    const host = start();
    host.load();
    pass(RETRY_PAUSE_MS);
    host.load();
    lists[1]?.resolve([TRIP]);
    await settle();
    lists[0]?.reject();
    await settle();
    expect(host.status).toBe('ready');
    expect(host.trips).toEqual([TRIP]);
  });

  it.each([true, false])(
    'shows the next person nothing of a change the last one sent (answered: %s)',
    async (answered) => {
      const { lists, become } = stub();
      const added = deferred<Trip>();
      const changed = deferred<Trip>();
      const removed = deferred<undefined>();
      Object.assign(client ?? {}, {
        add: () => added.promise,
        change: () => changed.promise,
        remove: () => removed.promise,
      });
      const host = start();
      host.load();
      lists[0]?.resolve([TRIP]);
      await settle();
      const sent = [
        host.save(TRIP),
        host.change(TRIP.id, { ticket: 'basic' }),
        host.remove(TRIP.id),
      ];
      become(null);
      become('another-made-up-user');
      const theirs = { ...TRIP, id: 'another-made-up-trip' };
      lists[1]?.resolve([theirs]);
      await settle();
      if (answered) {
        added.resolve(TRIP);
        changed.resolve(TRIP);
        removed.resolve(undefined);
      } else for (const each of [added, changed, removed]) each.reject();
      expect((await Promise.all(sent))[0]).toBeNull();
      expect(host.trips).toEqual([theirs]);
      expect(host.note).toBeNull();
    },
  );

  it('goes on following the page’s account through each change of it, and stops with the mode', () => {
    stub();
    const first = account;
    const host = start();
    expect(host.status).toBe('loading');
    // The account goes, comes back and goes again: each is heard.
    for (const [now, status] of [
      [null, 'none'],
      [first, 'loading'],
      [null, 'none'],
    ] as const) {
      expect(watching.size).toBe(1);
      for (const listener of watching) listener(now);
      expect(host.status).toBe(status);
    }
    for (const life of alive.splice(0)) life.abort();
    expect(watching.size).toBe(0);
  });

  it('is not started again by the effect that asked for it, however it ends', async () => {
    clock();
    const { sent, lists } = stub();
    const host = start();
    let ran = 0;
    const stop = $effect.root(() => {
      $effect(() => {
        ran += 1;
        host.load();
      });
    });
    flushSync();
    lists[0]?.reject();
    await settle();
    flushSync();
    expect(host.status).toBe('failed');
    expect(sent).toEqual(['list']);
    expect(ran).toBe(1);
    stop();
  });

  it('waits after a read that failed before a panel that opens asks again', async () => {
    const pass = clock();
    const { lists } = stub();
    const host = start();
    host.load();
    lists[0]?.reject();
    await settle();
    expect(host.status).toBe('failed');
    pass(RETRY_PAUSE_MS - 1);
    host.load();
    expect(lists).toHaveLength(1);
    pass(1);
    host.load();
    expect(lists).toHaveLength(2);
    lists[1]?.resolve([TRIP]);
    await settle();
    expect(host.trips).toEqual([TRIP]);
  });

  it('asks again for a panel that opens once a read has gone unanswered as long, and shows the newer', async () => {
    const pass = clock();
    const { lists } = stub();
    const host = start();
    host.load();
    pass(RETRY_PAUSE_MS);
    host.load();
    expect(lists).toHaveLength(2);
    lists[1]?.resolve([TRIP]);
    await settle();
    expect(host.trips).toEqual([TRIP]);
    // The first answers at last: it is not shown over the newer.
    lists[0]?.resolve([]);
    await settle();
    expect(host.trips).toEqual([TRIP]);
    expect(host.status).toBe('ready');
  });

  it('offers Try again after a read that failed, which asks at once and keeps the keyboard in the panel', async () => {
    clock();
    const { lists } = stub();
    const { panel, close } = open(start());
    const again = (): HTMLButtonElement | null =>
      panel.querySelector<HTMLButtonElement>('[data-testid="trips-retry"]');
    expect(panel.textContent).toContain(tripsCopy.loading);
    expect(again()).toBeNull();
    lists[0]?.reject();
    await settle();
    expect(panel.textContent).toContain(tripsCopy.failed);
    expect(again()?.textContent).toBe('Try again');
    again()?.focus();
    again()?.click();
    flushSync();
    expect(lists).toHaveLength(2);
    expect(panel.textContent).toContain(tripsCopy.loading);
    expect(document.activeElement).toBe(panel.querySelector('.detail'));
    lists[1]?.resolve([]);
    await settle();
    expect(panel.querySelector('[data-testid="trips-none"]')).not.toBeNull();
    close();
  });
});

describe('flights found in a calendar', () => {
  const EVENT = {
    summary: 'WN 1234 to Los Angeles',
    location: '',
    description: '',
    start: null,
    start_day: '2026-01-06',
    zone: null,
    end: null,
  };
  it.each(['shown', 'still on their way'])(
    'are never the next person’s: %s as someone else logs in',
    async (when) => {
      const { lists, become } = stub();
      const answer = deferred<(typeof EVENT)[]>();
      Object.assign(client ?? {}, {
        google: () => Promise.resolve({ ...OLD, calendar: true }),
        calendar: () => answer.promise,
      });
      const { panel, close } = open(start());
      const theirs = (): boolean => panel.textContent.includes('1234');
      lists[0]?.resolve([]);
      await settle();
      const button = [...panel.querySelectorAll('button')].find(
        (each) => each.textContent.trim() === tripsCopy.google.calendar,
      );
      expect(button).toBeDefined();
      button?.click();
      if (when === 'shown') {
        answer.resolve([EVENT]);
        await settle();
        expect(theirs()).toBe(true);
      }
      become(null);
      become('another-made-up-user');
      lists[1]?.resolve([]);
      answer.resolve([EVENT]);
      await settle();
      expect(panel.querySelector('[data-testid="trips-none"]')).not.toBeNull();
      expect(theirs()).toBe(false);
      close();
    },
  );
});

describe('the Google state on a return from Google', () => {
  it.each([
    ['the panel holds before both ask', ['hold', 'load', 'load']],
    ['the mode asks first, then the panel holds and asks', ['load', 'hold', 'load']],
  ] as const)(
    'is the finish’s answer, with no read sent beside it or after it, when %s',
    async (_name, order) => {
      const { sent, lists, finish } = stub();
      const host = start();
      for (const step of order) {
        if (step === 'hold') host.holdGoogle();
        else host.load();
      }
      // The flights mode and the trips panel each asked: one read of the trips answers both, so
      // none is left to answer after the finish.
      expect(sent).toEqual(['list']);
      lists[0]?.resolve([]);
      await settle();
      expect(host.status).toBe('ready');
      const finished = host.finishGoogle('made-up-code', 'made-up-state');
      finish.resolve(NEW);
      expect(await finished).toBe(true);
      host.load();
      await settle();
      expect(sent).toEqual(['list', 'finish']);
      expect(host.googleState).toEqual(NEW);
    },
  );

  it('is read once the trips are read when no return waits', async () => {
    const { sent, lists } = stub();
    const host = start();
    host.load();
    lists[0]?.resolve([]);
    await settle();
    expect(sent).toEqual(['list', 'google']);
    expect(host.googleState).toEqual(OLD);
  });

  it('is read, once, when the panel that waited to finish a return closes before the trips are read', async () => {
    sessionStorage.setItem(
      GOOGLE_RETURN_KEY,
      JSON.stringify({ code: 'made-up-code', state: 'made-up-state' }),
    );
    const { sent, lists } = stub();
    const host = start();
    host.load();
    open(host).close();
    lists[0]?.resolve([]);
    await settle();
    expect(sent).toEqual(['list', 'google']);
    expect(host.googleState).toEqual(OLD);
  });

  it('is read, once, when a hold is let go after the trips are read', async () => {
    const { sent, lists } = stub();
    const host = start();
    host.holdGoogle();
    host.load();
    lists[0]?.resolve([]);
    await settle();
    expect(sent).toEqual(['list']);
    host.releaseGoogle();
    await settle();
    expect(sent).toEqual(['list', 'google']);
    expect(host.googleState).toEqual(OLD);
  });

  it('is not read beside the finish when the panel closes while the finish is out', async () => {
    sessionStorage.setItem(
      GOOGLE_RETURN_KEY,
      JSON.stringify({ code: 'made-up-code', state: 'made-up-state' }),
    );
    const { sent, lists, finish } = stub();
    const host = start();
    const { close } = open(host);
    lists[0]?.resolve([]);
    await settle();
    expect(sent).toEqual(['list', 'finish']);
    close();
    finish.resolve(NEW);
    await settle();
    expect(sent).toEqual(['list', 'finish']);
    expect(host.googleState).toEqual(NEW);
  });
});

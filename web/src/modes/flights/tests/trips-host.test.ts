/**
 * The trips host's Google state on a return from Google (SAFE-R4-B1), with a made-up account and
 * a stub client: the finish's answer is the state, and no read of it is ever sent beside the
 * finish, even when two panels each asked for the trips and the second read answers last.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SharedAccount } from '../../../account/shared';
import type * as Trips from '../trips';
import type { GoogleConfig, GoogleState, Trip, TripsClient } from '../trips';

let account: SharedAccount | null = null;

vi.mock('../../../account/shared', () => ({
  watchAccount: (listener: (account: SharedAccount | null) => void) => {
    listener(account);
    return () => undefined;
  },
}));

let client: TripsClient | null = null;

vi.mock('../trips', async (importOriginal) => ({
  ...(await importOriginal<typeof Trips>()),
  createTripsClient: () => client,
}));

const { TripsHost } = await import('../trips-host.svelte');

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const CONFIG: GoogleConfig = {
  configured: true,
  client_id: 'made-up.apps.googleusercontent.com',
  gmail_demo: false,
  gmail_client_id: null,
};
const OLD: GoogleState = { configured: true, connected: true, email: 'old@example.com' };
const NEW: GoogleState = { configured: true, connected: true, email: 'pat@example.com' };

/** A stub client whose trip lists answer only when the test says so, one per read. */
function stub(): { sent: string[]; lists: Deferred<Trip[]>[]; finish: Deferred<GoogleState> } {
  const sent: string[] = [];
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
      subscribe: (listener: (state: { ready: boolean; user: { id: string } }) => void) => {
        listener({ ready: true, user: { id: 'made-up-user' } });
        return () => undefined;
      },
    },
  } as unknown as SharedAccount;
  return { sent, lists, finish };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await new Promise((done) => setTimeout(done, 0));
}

afterEach(() => {
  account = null;
  client = null;
});

describe('the Google state on a return from Google', () => {
  it.each([
    ['the panel holds before both reads', ['hold', 'load', 'load']],
    ['the mode reads first, then the panel holds and reads', ['load', 'hold', 'load']],
  ] as const)(
    'is the finish’s answer, with no read sent after it, when %s and the second read answers last',
    async (_name, order) => {
      const { sent, lists, finish } = stub();
      const host = new TripsHost(new AbortController().signal);
      for (const step of order) {
        if (step === 'hold') host.holdGoogle();
        else host.load();
      }
      // The flights mode and the trips panel each asked: two reads of the trips are out.
      expect(sent).toEqual(['list', 'list']);
      lists[0]?.resolve([]);
      await settle();
      expect(host.status).toBe('ready');
      const finished = host.finishGoogle('made-up-code', 'made-up-state');
      finish.resolve(NEW);
      expect(await finished).toBe(true);
      // The second read answers only now, after the finish.
      lists[1]?.resolve([]);
      await settle();
      expect(sent).toEqual(['list', 'list', 'finish']);
      expect(host.googleState).toEqual(NEW);
    },
  );

  it('is read once the trips are read when no return waits', async () => {
    const { sent, lists } = stub();
    const host = new TripsHost(new AbortController().signal);
    host.load();
    lists[0]?.resolve([]);
    await settle();
    expect(sent).toEqual(['list', 'google']);
    expect(host.googleState).toEqual(OLD);
  });
});

/**
 * Flights' trips as the panels read them (flights spec D12): the signed-in account (shared by the
 * account code, account/shared.ts), its trips, its Google state, and the calls that change them.
 * One per Flights start; it stops with the mode. Nothing is read until a panel asks (load), so
 * opening Flights asks the API for nothing.
 */
import { tick, untrack } from 'svelte';

import { watchAccount, type SharedAccount } from '../../account/shared';
import { tripsCopy } from '../../copy-trips';
import { ApiError } from '../../account/api';
import {
  GOOGLE_OFF,
  createTripsClient,
  type GoogleConfig,
  type GoogleState,
  type NewTrip,
  type Trip,
  type TripChange,
  type TripsClient,
} from './trips';

export type TripsStatus = 'none' | 'signedOut' | 'loading' | 'failed' | 'ready';

/**
 * How long a read of the trips that failed, or has not answered, keeps the next panel that opens
 * from asking again. The reader need not wait (`retry`).
 */
export const RETRY_PAUSE_MS = 30_000;

export class TripsHost {
  /** No accounts on this page (no API, or it did not answer): no trips at all. */
  status = $state<TripsStatus>('none');
  trips = $state<readonly Trip[]>([]);
  google = $state<GoogleConfig>(GOOGLE_OFF);
  googleState = $state<GoogleState | null>(null);
  /** A short line after a change ("Added to your trips"), or a failure's words. */
  note = $state<string | null>(null);
  /** Whose trips these are: the account's id, or null. */
  person = $state<string | null>(null);
  #account: SharedAccount | null = null;
  #client: TripsClient | null = null;
  #user: string | null = null;
  #wanted = false;
  /** The read of the trips that is out, if any: one at a time, and only its answer is shown. */
  #reading: object | null = null;
  /** When the last read was sent, on the page's own clock. */
  #askedAt = -Infinity;
  readonly #signal: AbortSignal;
  /** Stops following the account's store, the one in `#account`. */
  #stopStore: (() => void) | null = null;
  /**
   * The Google state's turn (SAFE-R4-B1): every change of it (a finish, a disconnect) starts a
   * new one, and an answer read in an earlier turn is never shown. While a return from Google
   * waits to be finished, the page does not read the state at all: the finish's answer is it.
   */
  #googleTurn = 0;
  #googleHeld = false;

  constructor(signal: AbortSignal) {
    this.#signal = signal;
    const stopAccount = watchAccount((account) => {
      this.#account = account;
      this.#follow();
    });
    signal.addEventListener(
      'abort',
      () => {
        stopAccount();
        this.#stopStore?.();
        this.#stopStore = null;
      },
      { once: true },
    );
  }

  #follow(): void {
    const account = this.#account;
    this.#stopStore?.();
    this.#stopStore = null;
    if (account === null) {
      this.#client = null;
      this.#user = null;
      this.person = null;
      this.#reading = null;
      this.status = 'none';
      this.trips = [];
      return;
    }
    this.#client = createTripsClient(account.store);
    this.#stopStore = account.store.subscribe((state) => {
      const user = state.user?.id ?? null;
      if (!state.ready) return;
      if (user === this.#user && this.status !== 'none') return;
      this.#user = user;
      this.person = user;
      this.#reading = null;
      this.trips = [];
      this.googleState = null;
      if (user === null) this.status = 'signedOut';
      else if (this.#wanted) void this.#read();
      else this.status = 'loading';
    });
  }

  /**
   * Reads the trips (and whether Google is set up), once a panel needs them. An effect may call
   * it: nothing it looks at is followed, so a read that fails never starts the next one. A read
   * already out answers every panel that asks, and one that failed, or never answers, is asked
   * again by a panel that opens only once RETRY_PAUSE_MS has passed (`retry` is the reader's own).
   */
  load(): void {
    this.#wanted = true;
    untrack(() => {
      if (this.status !== 'loading' && this.status !== 'failed') return;
      const first = this.status === 'loading' && this.#reading === null;
      if (first || performance.now() - this.#askedAt >= RETRY_PAUSE_MS) void this.#read();
    });
  }

  /** Try again, pressed after a read that failed: asks at once. */
  retry(): void {
    if (this.status === 'failed') void this.#read();
  }

  async #read(): Promise<void> {
    const client = this.#client;
    const user = this.#user;
    if (client === null || user === null) return;
    const read = {};
    this.#reading = read;
    this.#askedAt = performance.now();
    this.status = 'loading';
    try {
      const [trips, google] = await Promise.all([client.list(), client.googleConfig()]);
      if (read !== this.#reading) return;
      this.trips = trips;
      this.google = google;
      this.status = 'ready';
      // A return is finished only once the trips are read, and only the newest read's answer is
      // taken: this read of the Google state is never sent after a finish whose answer is the
      // state (SAFE-R4-B1).
      if (google.configured && !this.#googleHeld) await this.#readGoogle(client, user);
    } catch {
      if (read === this.#reading) this.status = 'failed';
    } finally {
      if (read === this.#reading) this.#reading = null;
    }
  }

  async #readGoogle(client: TripsClient, user: string): Promise<void> {
    const turn = this.#googleTurn;
    const state = await client.google().catch(() => null);
    if (turn === this.#googleTurn && user === this.#user) this.googleState = state;
  }

  /** A return from Google waits: the Google state is not read until it is finished. */
  holdGoogle(): void {
    this.#googleHeld = true;
    this.#googleTurn += 1;
  }

  /**
   * The panel that held it closed with the return not yet sent: nothing waits any more, so the
   * state is read as on any other visit, by the trips' own read if that is still out.
   */
  releaseGoogle(): void {
    this.#googleHeld = false;
    const client = this.#client;
    const user = this.#user;
    if (this.#signal.aborted || client === null || user === null) return;
    if (this.status === 'ready' && this.google.configured) void this.#readGoogle(client, user);
  }

  /**
   * Finishes a return from Google (its code and state; null: the person said no). The finish's
   * answer is the state; a refused or failed one reads it again after (the refusal can end the
   * link there was). Whether Google is now connected by this finish.
   */
  async finishGoogle(code: string | null, state: string | null): Promise<boolean> {
    const client = this.#client;
    const user = this.#user;
    this.#googleTurn += 1;
    const turn = this.#googleTurn;
    try {
      if (client === null || user === null) return false;
      if (code !== null && state !== null) {
        try {
          const answer = await client.finishGoogle(code, state);
          if (turn === this.#googleTurn && user === this.#user) this.googleState = answer;
          return true;
        } catch {
          // Read again below.
        }
      }
      if (turn === this.#googleTurn) await this.#readGoogle(client, user);
      return false;
    } finally {
      if (turn === this.#googleTurn) this.#googleHeld = false;
    }
  }

  /** The Google state a change here made (a disconnect): any read before it is not shown. */
  setGoogle(state: GoogleState | null): void {
    this.#googleTurn += 1;
    this.googleState = state;
  }

  get client(): TripsClient | null {
    return this.#client;
  }

  /** Opens the account sheet's sign-in. */
  signIn(): void {
    this.#account?.open('login');
  }

  /** The saved trip for a flight on a day, if there is one. */
  find(carrier: string, number: number, from: string, day: string): Trip | null {
    return (
      this.trips.find(
        (trip) =>
          trip.carrier === carrier &&
          trip.number === number &&
          trip.from === from &&
          trip.day === day,
      ) ?? null
    );
  }

  // An answer that comes once the account has left the page changes nothing the page shows. A
  // refusal can be what signed it out: that is still said, but never to another account.
  #another(user: string | null): boolean {
    return this.#user !== null && this.#user !== user;
  }

  async save(trip: NewTrip): Promise<Trip | null> {
    const client = this.#client;
    const user = this.#user;
    if (client === null) return null;
    try {
      const saved = await client.add(trip);
      if (user !== this.#user) return null;
      this.trips = withTrip(this.trips, saved);
      this.note = tripsCopy.added;
      return saved;
    } catch (error) {
      if (this.#another(user)) return null;
      this.note =
        error instanceof ApiError && error.code === 'too_many_trips'
          ? tripsCopy.full
          : tripsCopy.saveFailed;
      return null;
    }
  }

  async change(id: string, change: TripChange): Promise<void> {
    const client = this.#client;
    const user = this.#user;
    if (client === null) return;
    try {
      const saved = await client.change(id, change);
      if (user !== this.#user) return;
      this.trips = replaceTrip(this.trips, saved);
    } catch {
      if (this.#another(user)) return;
      this.note = tripsCopy.saveFailed;
    }
  }

  async remove(id: string): Promise<void> {
    const client = this.#client;
    const user = this.#user;
    if (client === null) return;
    try {
      await client.remove(id);
      if (user !== this.#user) return;
      this.trips = withoutTrip(this.trips, id);
      this.note = tripsCopy.removed;
    } catch {
      if (this.#another(user)) return;
      this.note = tripsCopy.saveFailed;
    }
  }
}

function byWhen(a: Trip, b: Trip): number {
  return a.day.localeCompare(b.day) || a.leaves - b.leaves;
}

// The list changes go through these plain functions rather than reading `this.trips` inside its
// own write: the copy lint (scripts/check-copy.mjs) follows a field written from itself round
// after round, and on the class it ran out of memory.

/** The trips with this one added or put in place of its old copy, in trip order. */
function withTrip(trips: readonly Trip[], saved: Trip): readonly Trip[] {
  return [...trips.filter((t) => t.id !== saved.id), saved].sort(byWhen);
}

/** The trips without this one. */
function withoutTrip(trips: readonly Trip[], id: string): readonly Trip[] {
  return trips.filter((t) => t.id !== id);
}

/** The trips with this one's new copy in its place. */
function replaceTrip(trips: readonly Trip[], saved: Trip): readonly Trip[] {
  return trips.map((t) => (t.id === saved.id ? saved : t));
}

/** Removes a saved trip from its panel, and keeps the keyboard's place there as its button goes. */
export async function removeTrip(host: TripsHost, id: string): Promise<void> {
  await host.remove(id);
  await tick();
  if (document.activeElement === document.body)
    document.querySelector<HTMLElement>('.mode-ui .detail')?.focus({ preventScroll: true });
}

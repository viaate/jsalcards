import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SKIP_WAITING_MESSAGE } from '../config';
import { SWITCH_WAIT_MS, switchToWaitingVersion } from '../fresh';
import { FakeWindow, FakeWorker } from './fakes';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** A page an installed worker controls, as on any visit after the first. */
function controlled(): { win: FakeWindow; active: FakeWorker } {
  const win = new FakeWindow();
  const active = new FakeWorker();
  active.state = 'activated';
  win.container.controller = active;
  win.container.registration.active = active;
  return { win, active };
}

/** A newer version downloaded on an earlier visit, installed and waiting. */
function waitingOn(win: FakeWindow): FakeWorker {
  const waiting = new FakeWorker();
  waiting.state = 'installed';
  win.container.registration.waiting = waiting;
  return waiting;
}

/** Settles the switch, running timers until it has. */
async function settle(pending: Promise<boolean>, ms = 10): Promise<boolean> {
  await vi.advanceTimersByTimeAsync(ms);
  return pending;
}

describe('with nothing to switch to, the page starts at once', () => {
  it('on a first visit, with no worker in control', async () => {
    const win = new FakeWindow();
    expect(await switchToWaitingVersion(win)).toBe(false);
    expect(win.location.reload).not.toHaveBeenCalled();
  });

  it('without service worker support', async () => {
    const win = new FakeWindow({ serviceWorker: false });
    expect(await switchToWaitingVersion(win)).toBe(false);
  });

  it('when no newer version is waiting', async () => {
    const { win } = controlled();
    expect(await settle(switchToWaitingVersion(win))).toBe(false);
    expect(win.location.reload).not.toHaveBeenCalled();
  });

  it('when the registration cannot be read', async () => {
    const { win } = controlled();
    win.container.failGetRegistration = true;
    expect(await settle(switchToWaitingVersion(win))).toBe(false);
  });

  it('when the page has no registration to read', async () => {
    const { win } = controlled();
    win.container.registered = false;
    expect(await settle(switchToWaitingVersion(win))).toBe(false);
  });
});

describe('with a newer version waiting', () => {
  it('asks it to take over and reloads into it once it has', async () => {
    const { win } = controlled();
    const waiting = waitingOn(win);
    const pending = switchToWaitingVersion(win);
    await vi.advanceTimersByTimeAsync(0);
    expect(waiting.messages).toEqual([SKIP_WAITING_MESSAGE]);
    expect(win.location.reload).not.toHaveBeenCalled();
    win.container.control(waiting);
    expect(await settle(pending)).toBe(true);
    expect(win.location.reload).toHaveBeenCalledTimes(1);
  });

  it('starts the page as it is when the switch does not come in time, and never reloads later', async () => {
    const { win } = controlled();
    const waiting = waitingOn(win);
    const pending = switchToWaitingVersion(win);
    expect(await settle(pending, SWITCH_WAIT_MS)).toBe(false);
    // A late switch is the update flow's to handle (register.ts), not a reload in the user's face.
    win.container.control(waiting);
    expect(win.location.reload).not.toHaveBeenCalled();
  });

  it('reloads into a version taking over right now, as when another tab switched it', async () => {
    const { win } = controlled();
    // Another tab asked it to take over a moment ago; this page still came from the old one.
    const newer = new FakeWorker();
    newer.state = 'activating';
    win.container.registration.active = newer;
    const pending = switchToWaitingVersion(win);
    await vi.advanceTimersByTimeAsync(0);
    expect(win.location.reload).not.toHaveBeenCalled();
    win.container.control(newer);
    expect(await settle(pending)).toBe(true);
    expect(newer.messages).toEqual([]);
    expect(win.location.reload).toHaveBeenCalledTimes(1);
  });

  it('never waits on a newer worker that has finished taking over', async () => {
    const { win } = controlled();
    const other = new FakeWorker();
    other.state = 'activated';
    win.container.registration.active = other;
    expect(await settle(switchToWaitingVersion(win))).toBe(false);
  });

  it('starts the page as it is when the browser never answers', async () => {
    const { win } = controlled();
    win.container.getRegistration = () => new Promise(() => undefined);
    expect(await settle(switchToWaitingVersion(win), SWITCH_WAIT_MS)).toBe(false);
    expect(win.location.reload).not.toHaveBeenCalled();
  });
});

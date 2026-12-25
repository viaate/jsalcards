import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SchoolView } from '../../app/school';
import { copy } from '../../copy';
import { renderCard } from '../share-card';
import { createCardSharer } from '../share-cards';

vi.mock('../share-card', () => ({ renderCard: vi.fn() }));

/** A school closed today, made up for these tests. */
const VIEW: SchoolView = {
  id: 'ZZ000001',
  name: 'The Test Hill School',
  campus: null,
  kind: null,
  place: 'Kansas City, MO · Jackson County',
  status: [
    {
      tone: 'closed',
      headline: copy.statusLine.closed.today,
      detail: null,
      note: null,
      said: null,
      day: '2026-01-12',
      reason: null,
    },
  ],
  chance: null,
  facts: [],
  nearby: [],
  loading: false,
  share: {
    zone: 'America/Chicago',
    statusAt: new Date('2026-01-12T12:55:00Z'),
    chanceAt: null,
  },
};

describe('the share cards', () => {
  const share = vi.fn<(data: ShareData) => Promise<void>>(() => Promise.resolve());

  beforeEach(() => {
    Object.assign(navigator, { canShare: () => true, share });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    Reflect.deleteProperty(navigator, 'canShare');
    Reflect.deleteProperty(navigator, 'share');
  });

  it('shares a Story tapped while it is still being made as soon as it is, and makes it once', async () => {
    let made: (png: Blob) => void = () => undefined;
    vi.mocked(renderCard).mockImplementation(
      () =>
        new Promise((resolve) => {
          made = resolve;
        }),
    );
    const sharer = createCardSharer({
      view: () => VIEW,
      url: () => 'https://example.test/?school=ZZ000001',
      now: () => new Date('2026-01-12T13:00:00Z'),
      timeZone: () => 'America/Chicago',
    });
    sharer.prepare();
    const outcome = sharer.share('story');
    await vi.waitFor(() => {
      expect(renderCard).toHaveBeenCalledTimes(1);
    });
    expect(share).not.toHaveBeenCalled();
    made(new Blob(['png'], { type: 'image/png' }));
    await expect(outcome).resolves.toBe('shared');
    expect(share).toHaveBeenCalledTimes(1);
    const [file] = share.mock.calls[0]?.[0].files ?? [];
    expect(file?.name).toBe('snowlight-ZZ000001-story.png');
    expect(vi.mocked(renderCard).mock.calls.map(([, kind]) => kind)).toEqual(['story', 'post']);
  });
});

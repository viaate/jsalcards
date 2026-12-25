import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPlan, morningAfter } from '../plan.mjs';
import { bodyOf } from '../post.mjs';
import { inspect, NOW, plan, seen } from './plans.mjs';

const check = (spoil = () => {}, look = inspect, now = NOW) => {
  const made = plan();
  spoil(made, made.reels[0]);
  return checkPlan(made, { folder: '/plans', inspect: look, now });
};

/** Exactly one thing is wrong, and it says so. */
const wrong = async (about, ...args) => {
  const { problems } = await check(...args);
  assert.equal(problems.length, 1, problems.join('\n') || 'nothing was found wrong');
  assert.match(problems[0], about);
};

test('a good plan gives one post for each platform', async () => {
  const { posts, problems, notes } = await check();
  assert.deepEqual([problems, notes], [[], []]);
  assert.deepEqual(
    posts.map((p) => p.slot),
    ['reel-2026-12-15-michigan-instagram', 'reel-2026-12-15-michigan-tiktok'],
  );
  assert.equal(posts[0].file, '/plans/voice.mp4');
});

test('an area has one name however it is written', async () => {
  const { posts } = await check((_, reel) => (reel.area = 'MI'));
  assert.equal(posts[0].area, 'michigan');
});

test('the same area twice in a plan is refused, by any of its names', async () => {
  const { problems } = await check((p, reel) => p.reels.push({ ...reel, area: 'mi' }));
  assert.equal(problems.filter((x) => /Michigan twice/.test(x)).length, 2);
});

test('two reels of a day with one song are refused, and the way out is said', async () => {
  const second = (p, reel, more = {}) => {
    const tiktok = { ...reel.tiktok, song: { ...reel.tiktok.song, ...more } };
    p.reels.push({ ...reel, area: 'indiana', instagram: undefined, tiktok });
  };
  await wrong(/Michigan and Indiana play the same song: .*--new-song indiana/, second);
  const { problems } = await check((p, reel) => second(p, reel, { clip: '7483181394770675714' }));
  assert.deepEqual(problems, []);
});

test('the post a person calls gone is named by its id', async () => {
  const { posts } = await check((_, reel) => (reel.tiktok.gone = '6b2d58'));
  assert.deepEqual(
    posts.map(({ gone }) => gone),
    [undefined, '6b2d58'],
  );
  await wrong(/"gone" must be the id/, (_, reel) => (reel.tiktok.gone = true));
});

test('what the planner writes for a person passes, a slip is pointed out', async () => {
  const { problems, notes } = await check((p, reel) => {
    Object.assign(p, { refused: [], states: [] });
    Object.assign(reel, {
      tags: [],
      name: 'Michigan',
      zone: 'America/Detroit',
      closed: 673,
      late: 55,
      lead: 'closed',
      end: '9:40 AM',
    });
    reel.instgram = reel.instagram;
    delete reel.instagram;
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(notes, ['reel 1 (michigan): not read: instgram. Is a name misspelled?']);
});

test("the time must be the next morning, with the area's offset", async () => {
  const at = (value) => (_, reel) => (reel.at = value);
  await wrong(/must be the area's own time/, at('2026-12-16T07:15:00'));
  await wrong(/must be the area's own time/, at('2026-12-16T12:15:00Z'));
  await wrong(/must be the area's own time/, at('2026-12-16T07:75:00-05:00'));
  await wrong(/goes out the morning after, 2026-12-16/, at('2026-12-17T07:15:00-05:00'));
  await wrong(/not in the morning/, at('2026-12-16T17:15:00-05:00'));
});

test('a passed time goes until noon there, like the plan of the evening', async () => {
  const at = (time) => [() => {}, inspect, Date.parse(`2026-12-16T${time}-05:00`)];
  assert.deepEqual((await check(...at('11:59:00'))).problems, []);
  await wrong(/from noon on nothing of it is sent/, ...at('12:00:00'));
  // Noon is that of the area: 1 PM in the East is noon in the middle of the country.
  const central = (_, reel) => (reel.at = '2026-12-16T11:55:00-06:00');
  const [, , late] = at('12:20:00');
  assert.deepEqual((await check(central, inspect, late)).problems, []);
});

test('a day has two areas at most', async () => {
  await wrong(/3 areas, and a day has 2 reels at most: michigan, ohio, maine/, (made, reel) => {
    for (const area of ['ohio', 'maine']) made.reels.push({ ...reel, area, tiktok: undefined });
  });
});

test('the morning after crosses months and years', () => {
  assert.equal(morningAfter('2026-12-31'), '2027-01-01');
  assert.equal(morningAfter('2027-02-29'), null);
  assert.equal(morningAfter('tomorrow'), null);
});

test('a file that a platform would refuse is refused here', async () => {
  const spoiled = (more) => [(_, reel) => delete reel.instagram, async () => seen(more)];
  await wrong(/not upright/, ...spoiled({ width: 1920, height: 1080 }));
  await wrong(/9 by 16/, ...spoiled({ width: 1080, height: 1350 }));
  await wrong(/index at the end/, ...spoiled({ moovFirst: false }));
  await wrong(/cut off/, ...spoiled({ whole: false }));
  await wrong(/h264/, ...spoiled({ video: 'hevc' }));
  await wrong(/3\.0 seconds long/, ...spoiled({ seconds: 3 }));
  await wrong(/150 MB/, ...spoiled({ size: 150_000_000 }));
  await wrong(/has a sound track/, ...spoiled({ audio: 'aac' }));
  await wrong(
    /no such file/,
    (_, reel) => delete reel.instagram,
    async () => {
      throw Object.assign(new Error(), { code: 'ENOENT' });
    },
  );
  await wrong(/named for 2026-12-14/, (_, reel) => {
    delete reel.instagram;
    reel.tiktok.file = '2026-12-14-michigan.mp4';
  });
});

test('captions: there, short enough, one to five hashtags', async () => {
  const caption = (text) => (_, reel) => {
    delete reel.instagram;
    reel.caption = text;
  };
  await wrong(/caption is missing/, caption(undefined));
  await wrong(/2211 characters/, caption(`${'a'.repeat(2201)} #michigan`));
  await wrong(/no hashtag/, caption('Schools closed.'));
  await wrong(/6 hashtags/, caption('#michigan #a #b #c #d #e'));
  await wrong(/same hashtag twice/, caption('#michigan #Michigan'));
  const { problems, notes } = await check(caption('#snowday #detroit'));
  assert.deepEqual(problems, []);
  assert.match(notes[0], /no hashtag names Michigan/);
});

test('a TikTok needs a song that lasts as long as the video', async () => {
  const song = (change) => (_, reel) => change(reel.tiktok.song, reel.tiktok);
  await wrong(
    /"song" is missing/,
    song((_, t) => delete t.song),
  );
  await wrong(
    /clip's id in quotes/,
    song((s) => (s.clip = 7483181394770675713)),
  );
  await wrong(
    /4\.0 s shorter/,
    song((s) => (s.endMs = 6000)),
  );
  await wrong(
    /the end after the start/,
    song((s) => (s.startMs = 10000)),
  );
});

test('Instagram never carries a TikTok song, and says whose voice it is', async () => {
  await wrong(/TikTok only/, (_, reel) => (reel.instagram.song = reel.tiktok.song));
  await wrong(/say "syntheticVoice"/, (_, reel) => delete reel.instagram.syntheticVoice);
  await wrong(/file has no sound/, (_, reel) => (reel.instagram.file = 'silent.mp4'));
  await wrong(
    /"syntheticvoice" is not a field/,
    (_, reel) => (reel.instagram.syntheticvoice = true),
  );
});

test('what goes to Instagram', async () => {
  const [post] = (await check()).posts;
  assert.deepEqual(bodyOf(post, { url: 'https://media.test/1.mp4', accountId: 'acc' }), {
    content: 'Schools closed all over Michigan.\n\n#snowday #michigan',
    mediaItems: [{ type: 'video', url: 'https://media.test/1.mp4' }],
    platforms: [
      {
        platform: 'instagram',
        accountId: 'acc',
        platformOptions: { shareToFeed: true, isAiGenerated: true },
      },
    ],
    scheduledFor: '2026-12-16T07:15:00-05:00',
    externalId: 'reel-2026-12-15-michigan-instagram',
  });
  const [human] = (await check((_, reel) => (reel.instagram.syntheticVoice = false))).posts;
  assert.deepEqual(bodyOf(human, { url: '', accountId: '' }).platforms[0].platformOptions, {
    shareToFeed: true,
  });
});

test('what goes to TikTok', async () => {
  const post = (await check()).posts[1];
  assert.deepEqual(bodyOf(post, { url: '', accountId: 'acc' }).platforms[0].platformOptions, {
    privacyLevel: 'PUBLIC_TO_EVERYONE',
    allowComment: true,
    allowDuet: true,
    allowStitch: true,
    commercialContentType: 'none',
    contentPreviewConfirmed: true,
    expressConsentGiven: true,
    videoCoverTimestampMs: 200,
    musicSoundInfo: {
      musicSoundId: '7483181394770675713',
      musicSoundVolume: 100,
      musicSoundStart: 0,
      musicSoundEnd: 10000,
    },
    videoOriginalSoundVolume: 0,
  });
});

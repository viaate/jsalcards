// What is sent to Zernio for one post, and the names that keep it from going out twice. The field
// names are those of API v2 (PostsCreate, InstagramPlatformOptions and TikTokPlatformOptions in
// node_modules/@zernio/node/dist/index.d.ts).

/** One closing day, one area, one platform: the post's externalId at Zernio. */
export const slotOf = (day, area, platform) => `reel-${day}-${area}-${platform}`;

/** The area of a post of `day` by its externalId, or null when it is another one's. */
export function areaIn(slot, day) {
  const start = `reel-${day}-`;
  if (!slot?.startsWith(start)) return null;
  return /^([a-z-]+)-(?:instagram|tiktok)$/.exec(slot.slice(start.length))?.[1] ?? null;
}

/**
 * The idempotency key: the same for every run that would fill the slot, whatever is in the post.
 * So of two runs at once Zernio takes the first and refuses the other. `again` counts the tries
 * after one that failed or was cancelled.
 */
export const keyOf = (post) => `snowlight-${post.slot}-${post.again}`;

/** TikTok's own choice is 1 second in, when the storm video is rewinding; its start says it all. */
const TIKTOK_COVER_MS = 200;

function instagram(post) {
  return {
    shareToFeed: true,
    // Said only when true: the label cannot be taken off again.
    ...(post.syntheticVoice ? { isAiGenerated: true } : {}),
    ...(post.coverMs === undefined ? {} : { thumbOffset: post.coverMs }),
  };
}

function tiktok(post) {
  return {
    privacyLevel: 'PUBLIC_TO_EVERYONE',
    allowComment: true,
    allowDuet: true,
    allowStitch: true,
    // The owner's choice: no "Promotional content" label. docs/reels.md says what TikTok's rule is.
    commercialContentType: 'none',
    contentPreviewConfirmed: true,
    expressConsentGiven: true,
    videoCoverTimestampMs: post.coverMs ?? TIKTOK_COVER_MS,
    musicSoundInfo: {
      musicSoundId: post.song.clip,
      musicSoundVolume: post.song.volume ?? 100,
      musicSoundStart: post.song.startMs,
      musicSoundEnd: post.song.endMs,
    },
    videoOriginalSoundVolume: 0,
  };
}

/** The body of createPost: `url` is where the video was uploaded, `accountId` whose post it is. */
export function bodyOf(post, { url, accountId }) {
  return {
    content: post.caption,
    mediaItems: [{ type: 'video', url }],
    platforms: [
      {
        platform: post.platform,
        accountId,
        platformOptions: post.platform === 'tiktok' ? tiktok(post) : instagram(post),
      },
    ],
    scheduledFor: post.at,
    externalId: post.slot,
  };
}

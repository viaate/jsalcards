// A good plan and a good file, for the tests to spoil one thing at a time.
export const NOW = Date.parse('2026-12-16T02:00:00-05:00');

export const seen = (more = {}) => ({
  size: 9_000_000, whole: true, moovFirst: true, video: 'h264', pixels: 'yuv420p',
  width: 1080, height: 1920, fps: 30, seconds: 10, audio: null, ...more,
}); // prettier-ignore

export const plan = () => ({
  day: '2026-12-15',
  reels: [
    {
      area: 'michigan',
      at: '2026-12-16T07:15:00-05:00',
      caption: 'Schools closed all over Michigan.\n\n#snowday #michigan',
      instagram: { file: 'voice.mp4', syntheticVoice: true },
      tiktok: {
        file: 'silent.mp4',
        song: {
          clip: '7483181394770675713',
          name: "S'enfuir par les toits",
          artist: 'Skabe',
          startMs: 0,
          endMs: 10000,
        },
      },
    },
  ],
});

/** Looks at no disk: a file named voice has sound, any other is silent. */
export const inspect = async (file) => seen({ audio: file.includes('voice') ? 'aac' : null });

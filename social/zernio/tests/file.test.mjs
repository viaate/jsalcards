// Real files, made with the ffmpeg the storm video needs anyway.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { facts, inspect } from '../file.mjs';

let folder;
const make = (name, ...more) =>
  execFileSync('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'color=c=navy:s=108x192:r=30:d=1', ...more,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(folder, name),
  ]); // prettier-ignore

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'reels-file-'));
});
after(() => rm(folder, { recursive: true }));

test('a silent file with its index first', async () => {
  make('good.mp4', '-movflags', '+faststart');
  const { size, ...rest } = await inspect(join(folder, 'good.mp4'));
  assert.ok(size > 500);
  assert.deepEqual(rest, {
    whole: true,
    moovFirst: true,
    video: 'h264',
    pixels: 'yuv420p',
    width: 108,
    height: 192,
    fps: 30,
    seconds: 1,
    audio: null,
  });
});

test('a file with sound and its index last', async () => {
  make('late.mp4', '-f', 'lavfi', '-i', 'sine=d=1', '-c:a', 'aac');
  const seen = await inspect(join(folder, 'late.mp4'));
  assert.deepEqual([seen.moovFirst, seen.audio], [false, 'aac']);
});

test('a file cut off in the middle', async () => {
  make('whole.mp4', '-movflags', '+faststart');
  const bytes = await readFile(join(folder, 'whole.mp4'));
  await writeFile(join(folder, 'cut.mp4'), bytes.subarray(0, bytes.length - 100));
  assert.equal((await inspect(join(folder, 'cut.mp4'))).whole, false);
});

test('a picture stored lying down and turned by the player counts as upright', () => {
  const video = {
    codec_type: 'video',
    width: 1920,
    height: 1080,
    side_data_list: [{ rotation: -90 }],
  };
  const { width, height } = facts({ streams: [video] });
  assert.deepEqual([width, height], [1080, 1920]);
});

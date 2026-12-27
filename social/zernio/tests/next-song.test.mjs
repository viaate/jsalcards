import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nextSong } from '../next-song.mjs';

const songs = ['1', '2', '3'].map((clip) => ({ clip }));

/** The clips of the next `times` reels, each written to the log as it goes out. */
function play(list, log, times) {
  const out = [];
  for (let i = 0; i < times; i++) {
    const { clip } = nextSong(list, log);
    out.push(clip);
    log.push(clip);
  }
  return out.join('');
}

test('no song comes twice before all came once, round after round', () => {
  assert.equal(play(songs, [], 7), '1231231');
});

test('the log may start anywhere and name songs that are gone', () => {
  assert.equal(play(songs, ['3', '9', '1'], 4), '2312');
});

test('a refused song is skipped, and its place in the log does no harm', () => {
  const some = songs.map((song) => ({ ...song, refused: song.clip === '2' }));
  assert.equal(play(some, ['1', '2'], 4), '3131');
});

test('a song added later goes first, once', () => {
  assert.equal(play([...songs, { clip: '4' }], ['1', '2', '3', '1', '2', '3'], 5), '41234');
});

test('nothing is left to pick when all are refused', () => {
  assert.equal(nextSong([], []), null);
  assert.equal(nextSong([{ clip: '1', refused: true }], []), null);
});

test('it changes neither the songs nor the log', () => {
  const log = Object.freeze(['1']);
  assert.equal(nextSong(Object.freeze([...songs]), log).clip, '2');
});

const real = JSON.parse(readFileSync(new URL('../songs.json', import.meta.url), 'utf8'));

test('every song in the list can go into a plan', () => {
  assert.equal(new Set(real.map((song) => song.clip)).size, real.length);
  for (const song of real) {
    assert.match(song.clip, /^\d{15,21}$/, song.name);
    assert.ok(song.name && song.artist);
    assert.ok(song.lists.every((list) => /^[A-Z]{2} \d{1,3}$/.test(list)) && song.lists.length > 0);
    assert.match(song.picked, /^20\d\d-(0[1-9]|1[0-2])$/);
    assert.equal(typeof song.sure, 'boolean');
  }
});

test('every song suits the video tool, and its part is as long as the video', () => {
  for (const { name, bpm, seconds, startMs, endMs } of real) {
    assert.ok(bpm >= 60 && bpm <= 200, name);
    assert.ok(seconds >= 8 && seconds <= 15, name);
    assert.ok(Number.isInteger(startMs) && startMs >= 0, name);
    assert.equal(endMs - startMs, Math.round(seconds * 1000), name);
    // A whole number of video frames, as near to whole bars of four as a frame allows.
    assert.ok(Math.abs(seconds * 30 - Math.round(seconds * 30)) < 0.02, name);
    const bar = 240 / bpm;
    assert.ok(Math.abs(seconds - Math.round(seconds / bar) * bar) <= 1 / 60 + 0.001, name);
  }
});

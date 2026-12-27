// Reads what a video file is, on this machine: its size, picture, length, sound, and whether its
// index (the moov atom) stands before the picture, which the platforms need to start reading it.
import { execFile } from 'node:child_process';
import { open } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** The names of an MP4's top boxes, in the order they stand in the file. */
export async function boxes(file) {
  const handle = await open(file);
  try {
    const { size } = await handle.stat();
    const names = [];
    const head = Buffer.alloc(16);
    let at = 0;
    while (at + 8 <= size) {
      await handle.read(head, 0, 16, at);
      let length = head.readUInt32BE(0);
      if (length === 1) length = Number(head.readBigUInt64BE(8));
      if (length === 0) length = size - at;
      if (length < 8) break;
      names.push(head.toString('latin1', 4, 8));
      at += length;
    }
    return { names, whole: at === size, size };
  } finally {
    await handle.close();
  }
}

/** What ffprobe said (its JSON), as the few facts the checks need. */
export function facts(probe) {
  const video = probe.streams?.find((s) => s.codec_type === 'video');
  const audio = probe.streams?.find((s) => s.codec_type === 'audio');
  const turned = (video?.side_data_list ?? []).some((d) => Math.abs(d.rotation ?? 0) % 180 === 90);
  const [over, under] = (video?.avg_frame_rate ?? '0/1').split('/').map(Number);
  return {
    video: video?.codec_name ?? null,
    pixels: video?.pix_fmt ?? null,
    width: (turned ? video?.height : video?.width) ?? 0,
    height: (turned ? video?.width : video?.height) ?? 0,
    fps: under ? over / under : 0,
    seconds: Number(probe.format?.duration ?? 0),
    audio: audio?.codec_name ?? null,
  };
}

/** Everything about one file. Throws when it is missing or no video. */
export async function inspect(file) {
  const { names, whole, size } = await boxes(file);
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', file,
  ]); // prettier-ignore
  const moov = names.indexOf('moov');
  const mdat = names.indexOf('mdat');
  return {
    size,
    whole,
    moovFirst: moov !== -1 && mdat !== -1 && moov < mdat,
    ...facts(JSON.parse(stdout)),
  };
}

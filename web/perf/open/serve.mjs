// @ts-check
/**
 * The site and the live host as a phone on a slow line reaches them, for perf/open/measure.mjs.
 *
 * One HTTP/2 server on this machine stands for every host: the built site (gzip, ranges, ETags
 * and max-age=600, as GitHub Pages sends them), the live host with a scene's files (scenes.mjs),
 * and any other host (the street tiles) from answers kept in a folder, each asked for once. Every
 * connection runs through one line of a set speed and round trip, shared by all of them: the
 * browser's own throttling leaves out the workers' requests and a new connection's round trips.
 * A connection costs one round trip before its TLS. What goes down the line next is chosen as the
 * hosts' own edge chooses it: by the urgency the browser asks each file with (RFC 9218), those of
 * one urgency by turns where it says they may come so, and else one after another.
 */
import { execFile, execFileSync } from 'node:child_process';
import { X509Certificate, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createSecureServer } from 'node:http2';
import { createServer } from 'node:net';
import { extname, join } from 'node:path';
import { Duplex } from 'node:stream';
import { gzipSync } from 'node:zlib';

/** @typedef {{ rttMs: number, down: number, up: number }} Line A line: ms, bits a second. */

export const SITE = 'https://snowlightmap.com';
export const LIVE_HOST = 'viaate.github.io';
const LIVE_PATH = '/snowlight-live/v1/';
const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
});
/** Kept as they are: already packed, or read a range at a time. */
const PLAIN = new Set(['.woff2', '.png', '.pmtiles']);
/** What the hosts may have waiting on the line together, in bytes: near what it holds in flight. */
const AHEAD = 32_000;
/** How much of a file goes at a turn. */
const TURN = 4096;

/** Runs what it is given in the order given, each at its own time: a timer alone may not keep it. */
class Queue {
  constructor() {
    /** @type {{ at: number, run: () => void }[]} */
    this.items = [];
    this.timed = false;
  }
  /** @param {number} at @param {() => void} run */
  add(at, run) {
    this.items.push({ at, run });
    this.next();
  }
  next() {
    const [first] = this.items;
    if (this.timed || first === undefined) return;
    this.timed = true;
    setTimeout(
      () => {
        this.timed = false;
        const now = performance.now();
        while (this.items[0] !== undefined && this.items[0].at <= now + 0.5)
          this.items.shift()?.run();
        this.next();
      },
      Math.max(0, first.at - performance.now()),
    );
  }
}

/** One way of the line: pieces go in turn at its speed, each connection's in its own order. */
class Way {
  /** @param {() => Line} line @param {'down' | 'up'} key */
  constructor(line, key) {
    this.line = line;
    this.key = key;
    this.freeAt = 0;
    this.bytes = 0;
    this.sending = new Queue();
    this.landing = new Queue();
  }
  /** @param {Buffer} piece @param {(piece: Buffer) => void} deliver @param {() => void} sent */
  send(piece, deliver, sent) {
    const { rttMs } = this.line();
    this.bytes += piece.length;
    this.freeAt =
      Math.max(performance.now(), this.freeAt) + (piece.length * 8000) / this.line()[this.key];
    this.sending.add(this.freeAt, sent);
    this.landing.add(this.freeAt + rttMs / 2, () => deliver(piece));
  }
}

/**
 * @param {{ dist: string, live: string, kept: string, line: Line }} options
 */
export async function serve(options) {
  const state = { ...options };
  mkdirSync(state.kept, { recursive: true });
  const key = join(state.kept, 'key.pem');
  const cert = join(state.kept, 'cert.pem');
  if (!existsSync(cert)) {
    execFileSync(
      'openssl',
      [
        ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
        ...['-days', '3650', '-subj', '/CN=snowlight-perf', '-keyout', key, '-out', cert],
      ],
      { stdio: 'ignore' },
    );
  }
  /** @type {Map<string, { body: Buffer, gzip: Buffer | null, etag: string, type: string }>} */
  const files = new Map();
  /** @type {{ at: number, url: string, bytes: number, status: number }[]} */
  const log = [];

  /** @param {string} path */
  const fileAt = (path) => {
    const mtime = statSync(path).mtimeMs;
    const id = `${path}@${String(mtime)}`;
    let file = files.get(id);
    if (file === undefined) {
      const body = readFileSync(path);
      const ext = extname(path);
      file = {
        body,
        gzip: PLAIN.has(ext) ? null : gzipSync(body),
        etag: `"${createHash('sha1').update(body).digest('hex').slice(0, 16)}"`,
        type: TYPES[ext] ?? 'application/octet-stream',
      };
      files.set(id, file);
    }
    return file;
  };
  /** Another host's answer, asked for once and kept. @param {string} url */
  const keptAnswer = (url) =>
    new Promise(
      (/** @type {(found: { body: Buffer, type: string, status: number }) => void} */ done) => {
        const base = join(state.kept, createHash('sha1').update(url).digest('hex'));
        const give = () => {
          const { type, status } = JSON.parse(readFileSync(`${base}.json`, 'utf8'));
          done({ body: readFileSync(`${base}.bin`), type, status });
        };
        if (existsSync(`${base}.json`)) return give();
        const args = ['-s', '--compressed', '-m', '30', '-o', `${base}.bin`];
        execFile('curl', [...args, '-w', '%{http_code} %{content_type}', url], (error, out) => {
          const [status = '502', ...type] = out.split(' ');
          if (error !== null) writeFileSync(`${base}.bin`, '');
          writeFileSync(
            `${base}.json`,
            JSON.stringify({ url, status: Number(status) || 502, type: type.join(' ') }),
          );
          give();
        });
      },
    );

  /**
   * Bodies being sent: each its session, its stream, what is left of it, and how it was asked for.
   * @type {{ session: unknown, stream: import('node:http2').ServerHttp2Stream, body: Buffer, urgency: number, turns: boolean }[]}
   */
  let sending = [];
  let ahead = 0;
  /** The session last sent from: hosts take turns. @type {unknown} */
  let last = null;
  const pump = () => {
    while (ahead < AHEAD) {
      sending = sending.filter(({ stream }) => !stream.destroyed);
      const sessions = [...new Set(sending.map(({ session }) => session))];
      if (sessions.length === 0) return;
      last = sessions[(sessions.indexOf(last) + 1) % sessions.length];
      const own = sending.filter(({ session }) => session === last);
      const first = Math.min(...own.map(({ urgency }) => urgency));
      const next = own.find(({ urgency }) => urgency === first);
      if (next === undefined) return;
      const piece = next.body.subarray(0, TURN);
      next.body = next.body.subarray(TURN);
      // Counted as it leaves for the line; the line takes it off once it is sent.
      ahead += piece.length;
      sending = sending.filter((each) => each !== next);
      if (next.body.length === 0) next.stream.end(piece);
      else {
        next.stream.write(piece);
        if (next.turns) sending.push(next);
        else sending.unshift(next);
      }
    }
  };

  const server = createSecureServer({ key: readFileSync(key), cert: readFileSync(cert) });
  server.on('stream', (stream, headers) => {
    void (async () => {
      stream.on('error', () => undefined);
      const host = String(headers[':authority']).split(':')[0] ?? '';
      const [path = '/'] = String(headers[':path']).split('?');
      const url = `https://${host}${String(headers[':path'])}`;
      const common = { 'access-control-allow-origin': '*', 'cache-control': 'max-age=600' };
      /** @param {number} status @param {Record<string, string>} head @param {Buffer} body */
      const answer = (status, head, body) => {
        // The browser's own asks (its updates, its accounts) are none of the page's.
        if (!/(google|gvt1|googleapis)\.com$/.test(host)) {
          log.push({ at: performance.now(), url, bytes: body.length, status });
        }
        if (stream.destroyed) return;
        stream.respond({ ':status': status, ...common, ...head });
        if (headers[':method'] === 'HEAD' || body.length === 0) return void stream.end();
        const asked = String(headers.priority ?? '');
        sending.push({
          session: stream.session,
          stream,
          body,
          urgency: Number(/u=(\d)/.exec(asked)?.[1] ?? 3),
          turns: /(^|[ ,])i($|[ ,;])/.test(asked),
        });
        pump();
      };
      if (headers[':method'] === 'OPTIONS') {
        const allow = { 'access-control-allow-headers': '*', 'access-control-max-age': '600' };
        return answer(204, allow, Buffer.alloc(0));
      }
      /** @type {string | null} */
      let file = null;
      if (host === new URL(SITE).host) {
        file = join(state.dist, decodeURIComponent(path));
        if (path.endsWith('/')) file = join(file, 'index.html');
      } else if (host === LIVE_HOST && path.startsWith(LIVE_PATH)) {
        file = join(state.live, path.slice(LIVE_PATH.length));
      } else if (/openfreemap|elevation-tiles|amazonaws/.test(host)) {
        const { body, type, status } = await keptAnswer(url);
        // Tiles go as the host sends them: gzipped.
        return answer(status, { 'content-type': type, 'content-encoding': 'gzip' }, gzipSync(body));
      }
      if (file === null || !existsSync(file) || !statSync(file).isFile()) {
        return answer(404, { 'content-type': 'text/html' }, Buffer.from('not found'));
      }
      const found = fileAt(file);
      const head = { 'content-type': found.type, etag: found.etag };
      if (headers['if-none-match'] === found.etag) return answer(304, head, Buffer.alloc(0));
      const range = /^bytes=(\d+)-(\d+)$/.exec(String(headers.range ?? ''));
      if (range !== null) {
        const from = Number(range[1]);
        const part = found.body.subarray(from, Number(range[2]) + 1);
        const to = from + part.length - 1;
        const total = String(found.body.length);
        return answer(
          206,
          { ...head, 'content-range': `bytes ${String(from)}-${String(to)}/${total}` },
          part,
        );
      }
      if (found.gzip === null) return answer(200, head, found.body);
      return answer(
        200,
        { ...head, 'content-encoding': 'gzip', vary: 'Accept-Encoding' },
        found.gzip,
      );
    })().catch(() => stream.destroy());
  });

  const down = new Way(() => state.line, 'down');
  const up = new Way(() => state.line, 'up');
  // What the browser connects to: each connection handed to the server through the line.
  const front = createServer({ noDelay: true }, (socket) => {
    const opening = new Queue();
    const opened = performance.now() + state.line.rttMs;
    const far = new Duplex({
      read: () => undefined,
      write(chunk, _encoding, done) {
        const piece = Buffer.from(/** @type {Buffer} */ (chunk));
        // In packets, so connections share the line.
        for (let i = 0; i < piece.length; i += 1400) {
          const part = piece.subarray(i, i + 1400);
          down.send(
            part,
            (each) => socket.writable && socket.write(each),
            () => {
              ahead = Math.max(0, ahead - part.length);
              pump();
            },
          );
        }
        done();
      },
      final(done) {
        setTimeout(() => socket.end(), state.line.rttMs);
        done();
      },
    });
    far.on('error', () => undefined);
    socket.on('error', () => far.destroy());
    socket.on('close', () => far.destroy());
    socket.on('data', (chunk) => {
      // One round trip to open the connection, before anything goes up it.
      const piece = Buffer.from(/** @type {Buffer} */ (chunk));
      const push = (/** @type {Buffer} */ each) => void (far.destroyed || far.push(each));
      opening.add(opened, () => up.send(piece, push, () => undefined));
    });
    server.emit('connection', far);
  });
  await new Promise((resolve) => front.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = /** @type {import('node:net').AddressInfo} */ (front.address());
  const spki = new X509Certificate(readFileSync(cert)).publicKey.export({
    type: 'spki',
    format: 'der',
  });
  return {
    /** The certificate's key, as Chrome's --ignore-certificate-errors-spki-list names it. */
    trust: createHash('sha256').update(spki).digest('base64'),
    port: address.port,
    log,
    /** Serves another build, scene or line from now on. @param {Partial<typeof options>} next */
    set: (next) => void Object.assign(state, next),
    /** The bytes sent down the line so far. */
    sent: () => down.bytes,
    close: () => {
      front.close();
      server.close();
    },
  };
}

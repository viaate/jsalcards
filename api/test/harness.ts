/** Runs the Worker in Miniflare (workerd) with a fresh local D1 database per test file. */

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const ORIGIN = 'https://snowlightmap.com';
export const API = 'https://api.test';

/** A key the browser would send: base64url of 32 bytes. Tests do not need real PBKDF2 output. */
export function fakeKey(seed: string): string {
  const bytes = Buffer.alloc(32);
  Buffer.from(seed).copy(bytes);
  return bytes.toString('base64url');
}

export const ADMIN_KEY = fakeKey('admin-secret');

export interface Api {
  mf: Miniflare;
  /** The bundled Worker, for a test that restarts it with other bindings. */
  script: string;
  call(
    method: string,
    path: string,
    options?: {
      body?: unknown;
      token?: string;
      ip?: string;
      origin?: string | null;
      headers?: Record<string, string>;
    },
  ): Promise<{ status: number; body: any; headers: Headers }>;
  sql(query: string, ...params: unknown[]): Promise<any[]>;
  /** Applies one migration file (for a test that started without it). */
  migrate(file: string): Promise<void>;
  close(): Promise<void>;
}

async function applyMigration(db: D1Database, file: string): Promise<void> {
  const text = readFileSync(join(root, 'migrations', file), 'utf8').replace(/--[^\n]*/g, '');
  const statements = text
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  await db.batch(statements.map((s) => db.prepare(s)));
}

/** The real routes with a test's own time, and D1's own count of the rows of each request. */
const CLOCKED = `
import worker, { daily, handle } from './src/index';
import { pause } from './src/open/slow';
let waited = 0;
pause.wait = (ms) => ((waited += ms), Promise.resolve());
function counted(db, tally, slow) {
  const add = (r) => {
    tally.read += r.meta.rows_read;
    tally.written += r.meta.rows_written;
    return r;
  };
  const wrap = (s) => ({
    real: s,
    bind: (...values) => wrap(s.bind(...values)),
    run: async () => {
      if (slow > 0) await new Promise((done) => setTimeout(done, slow));
      tally.calls++;
      return add(await s.run());
    },
    all: async () => (tally.calls++, add(await s.all())),
    first: async () => (tally.calls++, add(await s.all()).results[0] ?? null),
  });
  return {
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: async (list) => {
      tally.calls += list.length;
      return (await db.batch(list.map((s) => s.real))).map(add);
    },
  };
}
export default {
  async fetch(request, env) {
    const now = Number(request.headers.get('X-Test-Now') ?? Date.now());
    const tally = { read: 0, written: 0, calls: 0 };
    const seen = { ...env, DB: counted(env.DB, tally, Number(request.headers.get('X-Test-Slow') ?? 0)) };
    let answer;
    waited = 0;
    if (new URL(request.url).pathname === '/test/daily') {
      await daily(seen, now);
      answer = new Response(null, { status: 200 });
    } else answer = await handle(request, seen, now);
    answer.headers.set('X-Test-Rows', tally.read + ',' + tally.written);
    answer.headers.set('X-Test-Calls', String(tally.calls));
    answer.headers.set('X-Test-Waited', String(waited));
    return answer;
  },
  scheduled: worker.scheduled,
};`;

export async function startApi(
  bindings: Record<string, string> = {},
  options: {
    skipMigrations?: (file: string) => boolean;
    /** Answers the Worker's own fetches (a local mock of an outside service such as Google). */
    outbound?: (request: Request) => Response | Promise<Response>;
    /**
     * The Worker takes its time from each request's X-Test-Now (Unix ms) instead of its clock, and
     * answers with the rows D1 says it read and wrote (X-Test-Rows) and its statements (X-Test-Calls). X-Test-Slow
     * holds a request's single writes back that many ms, so that another one gets in between. A
     * refusal of the API's that would wait (src/open/slow.ts) answers at once, and says how long
     * in X-Test-Waited: right for one request at a time.
     */
    clock?: boolean;
  } = {},
): Promise<Api> {
  const bundle = await build({
    ...(options.clock === true
      ? { stdin: { contents: CLOCKED, resolveDir: root, loader: 'ts' as const } }
      : { entryPoints: [join(root, 'src/index.ts')] }),
    bundle: true,
    format: 'esm',
    target: 'es2022',
    write: false,
    platform: 'neutral',
  });
  // Miniflare 5 takes a new options shape; the v4 one converts directly.
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: bundle.outputFiles[0]!.text,
      compatibilityDate: '2026-08-01',
      d1Databases: ['DB'],
      ...(options.outbound === undefined ? {} : { outboundService: options.outbound }),
      bindings: {
        ADMIN_USERNAME: 'Olivia',
        ADMIN_KEY,
        ALLOWED_ORIGINS: `${ORIGIN},https://www.snowlightmap.com`,
        ...bindings,
      },
    }),
  );
  const db = await mf.getD1Database('DB');
  for (const file of readdirSync(join(root, 'migrations')).sort())
    if (!(options.skipMigrations?.(file) ?? false)) await applyMigration(db, file);
  return {
    mf,
    script: bundle.outputFiles[0]!.text,
    async call(method, path, options = {}) {
      const headers: Record<string, string> = {
        'CF-Connecting-IP': options.ip ?? '203.0.113.1',
        ...options.headers,
      };
      if (options.origin !== null) headers.Origin = options.origin ?? ORIGIN;
      if (options.token !== undefined) headers.Authorization = `Bearer ${options.token}`;
      let body: string | undefined;
      if (options.body !== undefined) {
        body = JSON.stringify(options.body);
        headers['Content-Type'] ??= 'application/json';
      }
      const response = await mf.dispatchFetch(`${API}${path}`, { method, headers, body });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = text.length > 0 ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      return {
        status: response.status,
        body: parsed,
        headers: response.headers as unknown as Headers,
      };
    },
    async sql(query, ...params) {
      const { results } = await db
        .prepare(query)
        .bind(...params)
        .all();
      return results;
    },
    migrate: (file) => applyMigration(db, file),
    close: () => mf.dispose(),
  };
}

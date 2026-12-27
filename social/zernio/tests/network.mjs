// A network of this machine alone, for the whole command as it is typed: a proxy on 127.0.0.1 that
// answers for every host itself, Zernio's two with the fake of fake.mjs and any other as a store that
// takes files. Nothing gets past it. With `adds` it puts that key on each request to Zernio, in
// place of what was sent, as the evening's machine in the cloud does.
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecure } from 'node:https';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { KEY } from './fake.mjs';

const COMMAND = new URL('../zernio.mjs', import.meta.url).pathname;
/** The API's two versions have a host each. */
export const ZERNIO = ['api.zernio.com', 'zernio.com'];
const HOSTS = [...ZERNIO, 'store.test'];

const read = async (stream) => {
  const parts = [];
  for await (const part of stream) parts.push(part);
  return Buffer.concat(parts);
};
const listen = (server) =>
  new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));

/** `api` is a fakeZernio; it takes only KEY. */
export async function network(api, { adds } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'network-'));
  const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
  execFileSync('openssl', [
    ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=zernio.com'],
    ...['-addext', `subjectAltName=${HOSTS.map((host) => `DNS:${host}`).join(',')}`],
    ...['-keyout', key, '-out', cert],
  ], { stdio: 'ignore' }); // prettier-ignore

  /** Every request as the command sent it, before the network added anything. */
  const sent = [];
  const store = createSecure({ key: readFileSync(key), cert: readFileSync(cert) });
  store.on('request', async (request, response) => {
    const { method, url, headers } = request;
    const body = await read(request);
    sent.push({ host: headers.host, method, url, headers: { ...headers }, body });
    if (!ZERNIO.includes(headers.host)) return response.writeHead(200).end();
    if (adds !== undefined) headers.authorization = `Bearer ${adds}`;
    const answer =
      headers.authorization === `Bearer ${KEY}`
        ? await api.answer(url.replace(/^\/api/, ''), { method, headers, body: String(body) })
        : api.refuse(401, 'invalid_credentials', 'Invalid API key.');
    response.writeHead(answer.status, Object.fromEntries(answer.headers));
    response.end(Buffer.from(await answer.arrayBuffer()));
  });
  const inner = await listen(store);

  const proxy = createServer((_, response) => response.writeHead(405).end());
  proxy.on('connect', (_, socket) => {
    const on = connect(inner, '127.0.0.1', () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      on.pipe(socket).pipe(on);
    });
    for (const end of [on, socket]) end.on('error', () => {});
  });
  const port = await listen(proxy);

  /** The command's own environment: this machine's proxy, keys and switches stay out of it. */
  const env = {
    PATH: process.env.PATH,
    HTTPS_PROXY: `http://127.0.0.1:${port}`,
    NODE_EXTRA_CA_CERTS: cert,
  };
  return {
    sent,
    env,
    /** Runs `zernio.mjs ...words`, and gives how it ended and all it said. */
    run: (words, more = {}) =>
      new Promise((done) => {
        execFile(process.execPath, [COMMAND, ...words], { env: { ...env, ...more } }, (error, out, err) =>
          done({ code: error?.code ?? 0, out, err }),
        ); // prettier-ignore
      }),
    close() {
      for (const server of [store, proxy]) {
        server.closeAllConnections();
        server.close();
      }
      rmSync(folder, { recursive: true });
    },
  };
}

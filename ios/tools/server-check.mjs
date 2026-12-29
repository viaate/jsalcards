// The other end of tools/server-check.sh: a server on this machine that writes down what the app's ServerFetcher sends and
// answers in turn, then holds both to what they must be. Its keys, body and codes are made up.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';

const PHONE = `Bearer ${'p'.repeat(22)}.${'s'.repeat(43)}`;
const FRIEND = `Bearer ${'f'.repeat(43)}`;
const BODY = '{"made":"up"}';
const JSON_TYPE = { 'content-type': 'application/json', 'set-cookie': 'seen=1; Path=/' };

/** Each call in turn: what must come, what is answered, and how the app must say it ended. */
const TURNS = [
  ['POST', '/v1/phones', null, BODY, 201, '{"id":"made"}', 'ok {"id":"made"}'],
  ['PUT', '/v1/phones/me', PHONE, BODY, 200, '{}', 'ok {}'],
  ['DELETE', '/v1/phones/me', PHONE, null, 204, '', 'ok '],
  ['POST', '/v1/friends', FRIEND, BODY, 201, '{}', 'ok {}'],
  ['POST', '/v1/friends/join', FRIEND, BODY, 409, '{"error":"name_taken","free":["Wintry Eagle"]}', 'refused 409 name_taken -1'],
  ['GET', '/v1/friends?day=2026-01-26', FRIEND, null, 200, '{}', 'ok {}'],
  ['PUT', '/v1/friends/me', FRIEND, BODY, 200, '{}', 'ok {}'],
  ['PUT', '/v1/friends/name', FRIEND, BODY, 400, '{"error":"name_blocked"}', 'refused 400 name_blocked -1'],
  ['POST', '/v1/friends/look', FRIEND, BODY, 200, '{}', 'ok {}'],
  ['POST', '/v1/friends/code', FRIEND, null, 200, '{}', 'ok {}'],
  ['DELETE', '/v1/friends/members/k7qm2x', FRIEND, null, 204, '', 'ok '],
  ['DELETE', '/v1/friends/me', FRIEND, null, 204, '', 'ok '],
  // The first call again: told to wait, told no, sent elsewhere, answered by a page, by far too much, and by nobody.
  ['POST', '/v1/phones', null, BODY, 429, '{"error":"slow_down","retry_after":7140}', 'refused 429 slow_down 7140'],
  ['POST', '/v1/phones', null, BODY, 503, 'no server today', 'refused 503 ? -1'],
  ['POST', '/v1/phones', null, BODY, 307, '', 'unreachable'],
  ['POST', '/v1/phones', null, BODY, 302, '', 'unreachable'],
  ['POST', '/v1/phones', null, BODY, 200, 'x'.repeat(70_000), 'unreachable'],
  ['POST', '/v1/phones', null, BODY, 0, '', 'unreachable'],
];

const wrong = [];
const must = (what, is, wanted) => {
  if (is !== wanted) wrong.push(`${what}: ${JSON.stringify(is)}, not ${JSON.stringify(wanted)}`);
};
let turn = 0;
const server = createServer((request, response) => {
  const parts = [];
  request.on('data', (part) => parts.push(part));
  request.on('end', () => {
    const at = turn;
    turn += 1;
    const body = Buffer.concat(parts).toString('utf8');
    if (at >= TURNS.length) {
      wrong.push(`one request too many: ${request.method} ${request.url}`);
      response.writeHead(500).end();
      return;
    }
    const [method, path, key, sent, status, answer] = TURNS[at];
    const name = `call ${at + 1}, ${method} ${path}`;
    must(`${name}, its method`, request.method, method);
    must(`${name}, its path`, request.url, path);
    must(`${name}, its key`, request.headers.authorization ?? null, key);
    must(`${name}, its body`, body, sent ?? '');
    must(`${name}, its kind of body`, request.headers['content-type'] ?? null, sent === null ? null : 'application/json');
    must(`${name}, its User-Agent`, request.headers['user-agent'], 'Snowlight');
    must(`${name}, its language`, request.headers['accept-language'], 'en');
    must(`${name}, a cookie`, request.headers.cookie ?? null, null);
    // What the system adds of itself says nothing of the phone; any other header would.
    const known = new Set(['host', 'user-agent', 'accept', 'accept-encoding', 'accept-language', 'connection', 'content-type', 'content-length', 'authorization', 'cache-control', 'pragma']);
    for (const header of Object.keys(request.headers)) if (!known.has(header)) wrong.push(`${name}: a header nobody asked for, ${header}`);
    if (status === 0) {
      request.socket.destroy();
      return;
    }
    response.writeHead(status, status === 302 || status === 307 ? { location: `http://127.0.0.1:${server.address().port}/elsewhere` } : JSON_TYPE).end(answer);
  });
});

server.listen(0, '127.0.0.1', () => {
  const app = spawn(process.argv[2], [String(server.address().port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1', http_proxy: '', HTTP_PROXY: '' },
  });
  let out = '';
  app.stdout.on('data', (part) => { out += part; });
  const late = setTimeout(() => app.kill('SIGKILL'), 60_000);
  app.on('close', (code) => {
    clearTimeout(late);
    must("the driver's end", code, 0);
    const lines = out.split('\n').slice(0, -1);
    must('the calls that ended', lines.length, TURNS.length);
    TURNS.forEach(([method, path, , , status, , said], at) => must(`how call ${at + 1} ended (${method} ${path}, answered ${status})`, lines[at], said));
    must('the requests that came', turn, TURNS.length);
    for (const line of wrong) console.log(`::error::${line}`);
    console.log(wrong.length === 0 ? `server-check: ${TURNS.length} calls, each sent and answered as it should be` : `server-check: ${wrong.length} wrong`);
    server.closeAllConnections();
    server.close();
    process.exitCode = wrong.length === 0 ? 0 : 1;
  });
});

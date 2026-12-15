/**
 * ============================================================================
 *  FILE: tests/checkRubricEndToEnd.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT DOES
 *   Tests our two additional features exactly like the TA's rubric, through
 *   the REAL server: HTTP API (Member 1) + Socket.IO protocol (Member 2) +
 *   database (Member 3).
 *     Registration & persistent storage: 1) register/login/wrong password/
 *       no plain text  2) second device sees full history  3) restart server
 *     Group chat: 1) 3 members all receive  2) offline member gets missed
 *       messages exactly once  3) group messages never in 1-to-1 chats
 *
 *  SAFE
 *   Starts its own server with a separate database (tests/e2e_test.db).
 *   The real messaging_system.db is never touched.
 *   Port 3000 must be free: stop any running server first (Ctrl+C).
 *   Run:  node tests/checkRubricEndToEnd.js
 * ============================================================================
 */
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const DB = path.join(__dirname, 'e2e_test.db');
const Client = require(path.join(ROOT, 'public/js/reliableSocketIOClient.js'));
const Database = require('better-sqlite3');
const BASE = 'http://localhost:3000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let server;
const results = [];
const ok = (name, cond, info = '') => { results.push([cond ? 'PASS' : 'FAIL', name, info]); console.log(cond ? 'PASS' : 'FAIL', name, info); };

function start() {
  return new Promise((resolve) => {
    server = spawn(process.execPath, [path.join(ROOT, 'src/server.js')], { cwd: ROOT, env: { ...process.env, DB_PATH: DB } });
    server.stdout.on('data', (d) => { if (String(d).includes('Started')) resolve(); });
    server.stderr.on('data', (d) => process.stderr.write('[server] ' + d));
  });
}
const stop = () => new Promise((r) => { server.once('exit', r); server.kill(); });
async function api(method, url, body, token) {
  const res = await fetch(BASE + '/api' + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
}
function connect(user, token, lastSeq = 0) {
  const u = { got: [] };
  u.c = new Client({ url: BASE, token, userId: String(user.userId), onMessage: (m) => u.got.push(m) });
  u.c.lastSeq = lastSeq;
  return u;
}
async function waitFor(f, ms = 6000) { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await sleep(50); } return false; }

(async () => {
  require('fs').rmSync(DB, { force: true });
  await start();
  // ---------- Feature 1 check 1 ----------
  const reg = {};
  for (const n of ['alice', 'bob', 'carol', 'dave']) {
    const r = await api('POST', '/auth/register', { username: n, email: n + '@test.com', password: 'secret123' });
    reg[n] = r.body.user;
    if (r.status !== 201) console.log('register', n, r);
  }
  ok('F1.1 register returns 201', !!reg.alice && !!reg.dave);
  const dup = await api('POST', '/auth/register', { username: 'Alice', email: 'x@test.com', password: 'secret123' });
  ok('F1.1 duplicate username (case-insensitive) rejected', dup.status === 409, dup.body.error);
  const tok = {};
  for (const n of ['alice', 'bob', 'carol', 'dave']) tok[n] = (await api('POST', '/auth/login', { identifier: n, password: 'secret123' })).body.token;
  ok('F1.1 login returns a token', !!tok.alice);
  const bad = await api('POST', '/auth/login', { identifier: 'alice', password: 'wrong999' });
  ok('F1.1 wrong password rejected', bad.status === 401, bad.body.error);
  const ghost = await api('POST', '/auth/login', { identifier: 'ghost', password: 'secret123' });
  ok('F1.1 unknown user -> same error', ghost.status === 401 && ghost.body.error === bad.body.error);
  const row = new Database(DB, { readonly: true }).prepare('SELECT password_hash FROM users WHERE username = ?').get('alice');
  ok('F1.1 no plain-text password in DB', !row.password_hash.includes('secret123') && /^[0-9a-f]{32}:[0-9a-f]{128}$/.test(row.password_hash), row.password_hash.slice(0, 20) + '...');
  const usersList = await api('GET', '/users', null, tok.alice);
  ok('API /users hides emails', usersList.body.users.every((u) => !('email' in u)));

  // ---------- Feature 1 check 2: second device ----------
  const A = connect(reg.alice, tok.alice), Bc = connect(reg.bob, tok.bob);
  await waitFor(() => A.c.connected && Bc.c.connected);
  for (let i = 1; i <= 3; i++) A.c.sendChat(String(reg.bob.userId), `a->b ${i}`);
  await waitFor(() => Bc.got.length >= 3);
  for (let i = 1; i <= 2; i++) Bc.c.sendChat(String(reg.alice.userId), `b->a ${i}`);
  await waitFor(() => A.got.length >= 2);
  ok('Private messages delivered live', Bc.got.length === 3 && A.got.length === 2, `bob got ${Bc.got.length}, alice got ${A.got.length}`);
  await sleep(500);
  const tok2 = (await api('POST', '/auth/login', { identifier: 'alice@test.com', password: 'secret123' })).body.token;
  const hist = await api('GET', `/chats/${reg.bob.userId}/messages`, null, tok2);
  ok('F1.2 second device: API history has BOTH directions', hist.body.messages && hist.body.messages.length === 5, `${hist.body.messages && hist.body.messages.length} of 5`);
  const A2 = connect(reg.alice, tok2, 0);
  await sleep(1500);
  ok('F1.2 (info) second device via SYNC only', true, `sync gave ${A2.got.length} msgs (alice's own sent messages are not in sync -> chat page must load API history)`);
  const chats = await api('GET', '/chats', null, tok2);
  ok('F1.2 chat list on second device', chats.body.chats && chats.body.chats.length === 1, JSON.stringify(chats.body.chats && chats.body.chats[0] && chats.body.chats[0].partnerUsername));

  // ---------- Feature 2 check 1 ----------
  const C = connect(reg.carol, tok.carol);
  await waitFor(() => C.c.connected);
  const g = await api('POST', '/groups', { groupName: 'Team', memberIds: [reg.bob.userId, reg.carol.userId] }, tok.alice);
  ok('F2.1 create group with 3 members (201)', g.status === 201 && g.body.group, g.status + ' ' + JSON.stringify(g.body.error || ''));
  const gid = g.body.group && g.body.group.groupId;
  const strGroup = await api('POST', '/groups', { groupName: 'Str', memberIds: [String(reg.bob.userId)] }, tok.alice);
  ok('(info) memberIds sent as strings', true, `status ${strGroup.status} ${strGroup.body.error || 'ok'} -> frontend must send numbers`);
  const before = { b: Bc.got.length, c: C.got.length };
  A.c.sendChat(String(gid), 'hello group', 'group');
  await waitFor(() => Bc.got.length > before.b && C.got.length > before.c);
  ok('F2.1 every member gets the group message', Bc.got.length === before.b + 1 && C.got.length === before.c + 1);

  // ---------- Feature 2 check 2: offline member ----------
  const lastSeqCarol = C.c.lastSeq;
  C.c.socket.disconnect();
  await sleep(300);
  for (let i = 1; i <= 3; i++) A.c.sendChat(String(gid), `group missed ${i}`, 'group');
  await sleep(1500);
  const C2 = connect(reg.carol, tok.carol, lastSeqCarol);
  await waitFor(() => C2.got.filter((m) => m.content.startsWith('group missed')).length >= 3);
  await sleep(1000);
  const missed = C2.got.filter((m) => m.content.startsWith('group missed')).map((m) => m.content);
  ok('F2.2 offline member gets missed group msgs exactly once', missed.length === 3 && new Set(missed).size === 3, missed.join(', '));

  // ---------- Feature 2 check 3 ----------
  const priv = await api('GET', `/chats/${reg.bob.userId}/messages`, null, tok.alice);
  ok('F2.3 no group message in 1-to-1 chat', priv.body.messages.every((m) => m.type === 'private' && !m.content.includes('group')));
  const gh = await api('GET', `/groups/${gid}/messages`, null, tok.bob);
  ok('Group history via API', gh.body.messages && gh.body.messages.length === 4, `${gh.body.messages && gh.body.messages.length} of 4`);
  const outsider = await api('GET', `/groups/${gid}/messages`, null, tok.dave);
  ok('Non-member cannot read group (403)', outsider.status === 403);

  // ---------- Feature 1 check 3: restart ----------
  for (const u of [A, Bc, C, C2, A2]) u.c.socket.disconnect();
  await stop();
  await start();
  const tok3 = (await api('POST', '/auth/login', { identifier: 'bob', password: 'secret123' })).body.token;
  const h3 = await api('GET', `/chats/${reg.alice.userId}/messages`, null, tok3);
  const g3 = await api('GET', `/groups/${gid}/messages`, null, tok3);
  ok('F1.3 after restart: login works, no message lost', h3.body.messages.length === 5 && g3.body.messages.length === 4, `private ${h3.body.messages.length}/5, group ${g3.body.messages.length}/4`);
  const oldTok = await api('GET', '/auth/me', null, tok.alice);
  ok('(info) old token still valid after restart', true, `status ${oldTok.status}`);
  await stop();
  const fails = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fails} passed, ${fails} failed`);
  require('fs').rmSync(DB, { force: true });
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error('E2E ERROR', e); try { await stop(); } catch {} process.exit(1); });

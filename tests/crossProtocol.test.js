// tests/crossProtocol.test.js
// A user on the custom WebSocket protocol and a user on Socket.IO, going through the
// shared connection manager and message router.
const assert = require('node:assert');
const http = require('http');
const express = require('express');
const MemoryStore = require('../src/reliability/memoryStore');
const attachProtocols = require('../src/protocols');
const { getConnectionCount } = require('../src/connections');
const ReliableWsClient = require('../public/js/reliableWsClient');
const ReliableSocketIOClient = require('../public/js/reliableSocketIOClient');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (cond()) return; await sleep(50); }
  throw new Error('timeout waiting for: ' + what);
}

(async () => {
  const store = new MemoryStore();
  const metrics = { increment() {} };
  const server = http.createServer(express());
  attachProtocols(server, { store, metrics });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;

  const track = (u) => ({
    onMessage: (m) => u.got.push(m),
    onStatus: (id, s) => { (u.status[id] = u.status[id] || []).push(s); },
    onPresence: (id, st) => { u.presence[id] = st; },
  });
  const w = { got: [], status: {}, presence: {} };
  const s = { got: [], status: {}, presence: {} };
  w.c = new ReliableWsClient({ url: `ws://localhost:${port}/ws`, token: 'wsUser', userId: 'wsUser', ...track(w) });
  s.c = new ReliableSocketIOClient({ url: `http://localhost:${port}`, token: 'ioUser', userId: 'ioUser', ...track(s) });
  await waitFor(() => w.c.connected && s.c.connected, 5000, 'both clients connect');

  // Each connection is registered exactly once in the shared manager.
  assert.strictEqual(getConnectionCount(), 2);
  console.log('PASS 1 shared manager: each connection registered exactly once');

  // Presence crosses protocols.
  await waitFor(() => w.presence.ioUser === 'online' && s.presence.wsUser === 'online', 5000, 'presence on both sides');
  console.log('PASS 2 presence: each user sees the other online, across protocols');

  // WebSocket user -> Socket.IO user
  const id1 = w.c.sendChat('ioUser', 'hello from ws');
  await waitFor(() => s.got.some((m) => m.content === 'hello from ws'), 5000, 'Socket.IO user receives it');
  await waitFor(() => (w.status[id1] || []).includes('delivered'), 5000, 'WS sender sees delivered');
  console.log('PASS 3 WebSocket -> Socket.IO: received and delivered status shown');

  // Socket.IO user -> WebSocket user
  const id2 = s.c.sendChat('wsUser', 'hello from socket.io');
  await waitFor(() => w.got.some((m) => m.content === 'hello from socket.io'), 5000, 'WS user receives it');
  await waitFor(() => (s.status[id2] || []).includes('delivered'), 5000, 'Socket.IO sender sees delivered');
  console.log('PASS 4 Socket.IO -> WebSocket: received and delivered status shown');

  // Exactly one copy each, even if the sender retries.
  s.c.transmit(id2);
  w.c.transmit(id1);
  await sleep(700);
  assert.strictEqual(s.got.filter((m) => m.content === 'hello from ws').length, 1);
  assert.strictEqual(w.got.filter((m) => m.content === 'hello from socket.io').length, 1);
  console.log('PASS 5 no duplicates across protocols');

  // Going offline is announced across protocols.
  s.c.close();
  await waitFor(() => w.presence.ioUser === 'offline', 5000, 'WS user sees Socket.IO user offline');
  console.log('PASS 6 presence: offline status crosses protocols');

  // Every connection is removed from the shared manager on close (no leaks, no double counting).
  w.c.close();
  await waitFor(() => getConnectionCount() === 0, 5000, 'all connections removed');
  console.log('PASS 7 shared manager: all connections removed after close');

  console.log('\nCROSS-PROTOCOL TESTS PASSED');
  process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e); process.exit(1); });
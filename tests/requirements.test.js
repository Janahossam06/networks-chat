const assert = require('node:assert');
const http = require('http');
const express = require('express');
const MemoryStore = require('../src/reliability/memoryStore');
const attachProtocols = require('../src/protocols');
const ReliableWsClient = require('../public/js/reliableWsClient');
const ReliableSocketIOClient = require('../public/js/reliableSocketIOClient');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (cond()) return; await sleep(50); }
  throw new Error('timeout waiting for: ' + what);
}

// Starts the server on `port` (0 = any free port). stop() kills every connection.
function startServer(port, store, metrics) {
  const server = http.createServer(express());
  const { io, wss } = attachProtocols(server, { store, metrics });
  return new Promise((resolve) => {
    server.listen(port, () => resolve({
      port: server.address().port,
      stop: () => new Promise((done) => {
        wss.clients.forEach((c) => c.terminate());
        wss.close();
        io.close(() => done());
        if (server.closeAllConnections) server.closeAllConnections();
      }),
    }));
  });
}

const makers = {
  'Custom WebSocket': (port, name, cb) =>
    new ReliableWsClient({ url: `ws://localhost:${port}/ws`, token: name, userId: name, ...cb }),
  'Socket.IO': (port, name, cb) =>
    new ReliableSocketIOClient({ url: `http://localhost:${port}`, token: name, userId: name, ...cb }),
};

function user(make, port, name) {
  const u = { name, got: [], status: {} };
  u.c = make(port, name, {
    onMessage: (m) => u.got.push(m),
    onStatus: (id, s) => { (u.status[id] = u.status[id] || []).push(s); },
  });
  return u;
}

async function runSuite(label, make) {
  console.log(`\n=== ${label} ===`);
  const store = new MemoryStore();
  const counts = {};
  const metrics = { increment: (n) => { counts[n] = (counts[n] || 0) + 1; } };
  let srv = await startServer(0, store, metrics);
  const port = srv.port;
  const alice = user(make, port, 'alice');
  const bob = user(make, port, 'bob');
  await waitFor(() => alice.c.connected && bob.c.connected, 5000, 'clients connect');

  // 1. Acknowledgments: sending -> sent -> delivered
  const id1 = alice.c.sendChat('bob', 'hello');
  await waitFor(() => (alice.status[id1] || []).includes('delivered'), 5000, 'delivered status');
  console.log('PASS 1 acks:', alice.status[id1].join(' -> '));

  // 2. No duplication: the same id is sent twice (a simulated retry)
  const id2 = alice.c.sendChat('bob', 'dup-test');
  alice.c.transmit(id2);
  await sleep(700);
  assert.strictEqual(store.messages.filter((m) => m.content === 'dup-test').length, 1);
  assert.strictEqual(bob.got.filter((m) => m.content === 'dup-test').length, 1);
  assert.ok((counts.duplicatesDetected || 0) >= 1);
  console.log('PASS 2 no duplication: stored once, bob got one copy');

  // 3. Offline sync: carol connects AFTER 3 messages were sent to her
  for (let i = 1; i <= 3; i++) alice.c.sendChat('carol', `offline-${i}`);
  await sleep(500);
  const carol = user(make, port, 'carol');
  await waitFor(() => carol.got.length >= 3, 5000, 'carol sync');
  await sleep(300);
  assert.strictEqual(carol.got.length, 3);
  console.log('PASS 3 offline sync: carol received 3 missed messages, no extras');

  // 4 + 5. Server dies, a message is sent while it is down, server comes back
  await srv.stop();
  await sleep(300);
  const lostId = alice.c.sendChat('bob', 'sent-while-server-down');
  await sleep(1500);
  assert.ok(!alice.status[lostId].includes('sent'), 'cannot be ACKed while server is down');
  const t0 = Date.now();
  srv = await startServer(port, store, metrics);   // same port, same store
  await waitFor(() => alice.c.connected, 20000, 'alice reconnects');
  const reconnectMs = Date.now() - t0;
  console.log(`PASS 4 auto reconnect: alice back after ${reconnectMs} ms`);
  await waitFor(() => bob.got.some((m) => m.content === 'sent-while-server-down'), 15000, 'bob gets the message');
  await sleep(500);
  assert.strictEqual(bob.got.filter((m) => m.content === 'sent-while-server-down').length, 1);
  console.log('PASS 5 no loss: message sent while down arrived once after restart');

  // 6. One client closing must not disturb the others
  const dave = user(make, port, 'dave');
  await waitFor(() => dave.c.connected && bob.c.connected, 10000, 'dave connects');
  bob.c.close();
  await sleep(300);
  alice.c.sendChat('dave', 'still-working');
  await waitFor(() => dave.got.some((m) => m.content === 'still-working'), 5000, 'dave still served');
  console.log('PASS 6 isolation: others keep chatting after bob disconnected');

  console.log('server counters:', counts);
  [alice, carol, dave].forEach((u) => u.c.close());
  await srv.stop();
}

(async () => {
  for (const [label, make] of Object.entries(makers)) await runSuite(label, make);
  console.log('\nALL REQUIREMENT TESTS PASSED');
  process.exit(0);
})().catch((e) => { console.error('\nFAILED:', e); process.exit(1); });
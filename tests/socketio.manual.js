const { io } = require('socket.io-client');
const { createMessage } = require('../src/protocols/message');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(name, lastSeq = 0) {
  return new Promise((resolve) => {
    const s = io('http://localhost:3000', { auth: { token: name, lastSeq } });
    const deliver = (m) => s.emit('delivered', { id: m.id });
    s.onAny((ev, data) => console.log(`[${name}]`, ev, JSON.stringify(data)));
    s.on('message', deliver);
    s.on('sync', ({ messages }) => messages.forEach(deliver));
    s.on('connect', () => resolve(s));
  });
}

(async () => {
  const alice = await client('alice');
  const msg = createMessage({ senderId: 'alice', recipientId: 'bob', content: 'sent while bob is offline' });
  alice.emit('message', msg, (r) => console.log('[alice] ack', JSON.stringify(r)));
  alice.emit('message', msg, (r) => console.log('[alice] ack (retry)', JSON.stringify(r)));
  await sleep(500);
  await client('bob'); // connects later, gets the message through sync
  await sleep(500);
  process.exit(0);
})();
const { createMessage } = require('../src/protocols/message');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(name, lastSeq = 0) {
  return new Promise((resolve) => {
    const ws = new WebSocket('ws://localhost:3000/ws');
    ws.onopen = () => {
      ws.send(JSON.stringify({ op: 'CONNECT', token: name, lastSeq }));
      resolve(ws);
    };
    ws.onmessage = (e) => {
      const f = JSON.parse(e.data);
      console.log(`[${name}]`, JSON.stringify(f));
      const incoming = f.op === 'MESSAGE' ? [f.message] : f.op === 'SYNC' ? f.messages : [];
      incoming.forEach((m) => ws.send(JSON.stringify({ op: 'ACK', stage: 'delivered', id: m.id })));
    };
  });
}

(async () => {
  const alice = await client('alice');
  const msg = createMessage({ senderId: 'alice', recipientId: 'bob', content: 'sent while bob is offline' });
  alice.send(JSON.stringify({ op: 'MESSAGE', message: msg }));
  alice.send(JSON.stringify({ op: 'MESSAGE', message: msg })); // same id again, like a retry
  await sleep(500);
  await client('bob'); // connects later and should receive the message through SYNC
  await sleep(500);
  process.exit(0);
})();
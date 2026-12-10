const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { io } = require('socket.io-client');
const MemoryStore = require('../src/reliability/memoryStore');
const attachProtocols = require('../src/protocols');
const { createMessage } = require('../src/protocols/message');

const N = Number(process.env.N) || 500;        // messages per measurement
const RUNS = Number(process.env.RUNS) || 3;    // repeats
const LABEL = process.env.LABEL || 'localhost'; // e.g. localhost, wifi-near, wifi-far
const CSV = path.join(__dirname, 'results.csv');

const stats = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return { avg: s.reduce((x, y) => x + y, 0) / s.length, p95: s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] };
};
const mk = (i) => createMessage({ senderId: 'benchA', recipientId: 'benchB', content: 'hello '.repeat(5) + i });

// A tiny "wait for message id X" helper.
function waiter() {
  const m = new Map();
  return {
    wait: (id) => new Promise((r) => m.set(id, r)),
    fire: (id) => { const r = m.get(id); if (r) { m.delete(id); r(performance.now()); } },
  };
}

async function measure(send, ackW, recvW) {
  const ack = [], e2e = [];
  for (let i = 0; i < N; i++) {                  // one at a time: latency
    const m = mk(i), t = performance.now();
    const a = ackW.wait(m.id), r = recvW.wait(m.id);
    send(m);
    const [ta, tr] = await Promise.all([a, r]);
    ack.push(ta - t); e2e.push(tr - t);
  }
  const t0 = performance.now(), acks = [];       // all at once: throughput
  for (let i = 0; i < N; i++) { const m = mk('b' + i); acks.push(ackW.wait(m.id)); send(m); }
  await Promise.all(acks);
  return { ack: stats(ack), e2e: stats(e2e), throughput: N / ((performance.now() - t0) / 1000) };
}

const connectWs = (host, name) => new Promise((resolve) => {
  const ws = new WebSocket(`ws://${host}/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ op: 'CONNECT', token: name }));
  ws.onmessage = (e) => { if (JSON.parse(e.data).stage === 'connected') { ws.onmessage = null; resolve(ws); } };
});

async function benchWs(host) {
  const a = await connectWs(host, 'benchA'), b = await connectWs(host, 'benchB');
  const ackW = waiter(), recvW = waiter();
  a.onmessage = (e) => { const f = JSON.parse(e.data); if (f.op === 'ACK' && f.stage === 'stored') ackW.fire(f.id); };
  b.onmessage = (e) => { const f = JSON.parse(e.data); if (f.op === 'MESSAGE') recvW.fire(f.message.id); };
  const r = await measure((m) => a.send(JSON.stringify({ op: 'MESSAGE', message: m })), ackW, recvW);
  a.close(); b.close();
  return { ...r, bytes: Buffer.byteLength(JSON.stringify({ op: 'MESSAGE', message: mk(0) })) };
}

const connectSio = (host, name) => new Promise((resolve) => {
  const s = io(`http://${host}`, { auth: { token: name }, transports: ['websocket'] }); // websocket only = fair
  s.on('connect', () => resolve(s));
});

async function benchSio(host) {
  const a = await connectSio(host, 'benchA'), b = await connectSio(host, 'benchB');
  const ackW = waiter(), recvW = waiter();
  b.on('message', (m) => recvW.fire(m.id));
  const r = await measure((m) => a.emit('message', m, () => ackW.fire(m.id)), ackW, recvW);
  a.close(); b.close();
  return { ...r, bytes: Buffer.byteLength('42' + JSON.stringify(['message', mk(0)])) }; // approx. Engine.IO+Socket.IO prefix
}

async function getHost() {
  if (process.env.HOST) return process.env.HOST;   // e.g. HOST=192.168.1.20:3000
  const server = http.createServer(express());
  attachProtocols(server, { store: new MemoryStore(), metrics: { increment() {} } });
  await new Promise((r) => server.listen(0, r));
  return `localhost:${server.address().port}`;
}

(async () => {
  const host = await getHost();
  console.log(`host=${host} label=${LABEL} N=${N} runs=${RUNS}`);
  if (!fs.existsSync(CSV)) fs.writeFileSync(CSV, 'label,protocol,run,ack_avg_ms,ack_p95_ms,e2e_avg_ms,e2e_p95_ms,throughput_msg_s,bytes_per_msg\n');
  for (let run = 1; run <= RUNS; run++) {
    for (const [name, fn] of [['Custom WebSocket', benchWs], ['Socket.IO', benchSio]]) {
      const r = await fn(host);
      const row = [LABEL, name, run, r.ack.avg.toFixed(2), r.ack.p95.toFixed(2), r.e2e.avg.toFixed(2),
                   r.e2e.p95.toFixed(2), r.throughput.toFixed(0), r.bytes].join(',');
      fs.appendFileSync(CSV, row + '\n');
      console.log(row);
    }
  }
  process.exit(0);
})();
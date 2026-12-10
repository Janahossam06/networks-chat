// Browser client for the custom WebSocket protocol.
// Guarantees: retry until the "stored" ACK, resend after reconnect,
// dedup on receive, automatic reconnect with backoff, sync on every connect.
class ReliableWsClient {
  constructor({ url, token, userId, onMessage = () => {}, onStatus = () => {}, onPresence = () => {} }) {
    Object.assign(this, { url, token, userId, onMessage, onStatus, onPresence });
    this.pending = new Map(); // id -> { msg, tries, timer }  (sent, not yet ACKed)
    this.seen = new Set();    // ids already shown to the user
    this.lastSeq = 0;         // highest server sequence number received
    this.retry = 0;           // reconnect attempt counter
    this.ready = false;       // true once the server confirms CONNECT
    this.closed = false;
    this.connect();
  }

  get connected() { return this.ready; }

  connect() {
    this.ready = false;
    this.ws = new WebSocket(this.url);
    this.ws.onopen = () => {
      this.retry = 0;
      this.raw({ op: 'CONNECT', token: this.token, lastSeq: this.lastSeq });
    };
    this.ws.onmessage = (e) => this.handle(JSON.parse(e.data));
    this.ws.onclose = () => {
      this.ready = false;
      if (this.closed) return;
      // Exponential backoff + random jitter so many phones don't reconnect together.
      const delay = Math.min(1000 * 2 ** this.retry++, 15000) + Math.random() * 300;
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };
  }

  raw(frame) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(frame)); }

  // The message is created ONCE; every retry reuses the same id.
  sendChat(recipientId, content, recipientType = 'user') {
    const msg = {
      id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10),
      senderId: this.userId, recipientId, recipientType, content,
      timestamp: new Date().toISOString(),
    };
    this.pending.set(msg.id, { msg, tries: 0, timer: null });
    this.onStatus(msg.id, 'sending');
    this.transmit(msg.id);
    return msg.id;
  }

  transmit(id) {
    if (this.closed) return;
    const p = this.pending.get(id);
    if (!p) return;
    clearTimeout(p.timer);
    if (!this.ready) {                         // offline: wait, don't use up a try
      p.timer = setTimeout(() => this.transmit(id), 1000);
      return;
    }
    if (p.tries >= 5) { this.pending.delete(id); return this.onStatus(id, 'failed'); }
    p.tries++;
    this.raw({ op: 'MESSAGE', message: p.msg });
    p.timer = setTimeout(() => this.transmit(id), 3000); // no ACK in 3 s -> resend
  }

  receive(m) {
    if (m.seq > this.lastSeq) this.lastSeq = m.seq;
    this.raw({ op: 'ACK', stage: 'delivered', id: m.id }); // always confirm
    if (this.seen.has(m.id)) return;                       // duplicate: show once
    this.seen.add(m.id);
    this.onMessage(m);
  }

  handle(f) {
    if (f.op === 'ACK' && f.stage === 'connected') {
      this.ready = true;
      this.userId = f.userId;
      for (const id of this.pending.keys()) this.transmit(id); // resend unACKed
    } else if (f.op === 'ACK' && f.stage === 'stored') {
      const p = this.pending.get(f.id);
      if (p) { clearTimeout(p.timer); this.pending.delete(f.id); this.onStatus(f.id, 'sent'); }
    } else if (f.op === 'ACK' && f.stage === 'delivered') {
      this.onStatus(f.id, 'delivered');
    } else if (f.op === 'MESSAGE') {
      this.receive(f.message);
    } else if (f.op === 'SYNC') {
      f.messages.forEach((m) => this.receive(m));
    } else if (f.op === 'PRESENCE') {
      this.onPresence(f.userId, f.status);
    } else if (f.op === 'ERROR' && f.id && this.pending.has(f.id)) {
      clearTimeout(this.pending.get(f.id).timer);
      this.pending.delete(f.id);
      this.onStatus(f.id, 'failed');
    }
  }

  close() {
  this.closed = true;
  clearTimeout(this.reconnectTimer);
  for (const p of this.pending.values()) clearTimeout(p.timer);
  this.pending.clear();
  this.ws.close();
}
}

if (typeof module !== 'undefined') module.exports = ReliableWsClient;
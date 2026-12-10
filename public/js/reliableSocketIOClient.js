// Same interface as ReliableWsClient, but on Socket.IO.
// Socket.IO gives reconnection for free; we add retry-until-ACK, dedup and sync.
class ReliableSocketIOClient {
  constructor({ url, token, userId, onMessage = () => {}, onStatus = () => {}, onPresence = () => {} }) {
    Object.assign(this, { url, token, userId, onMessage, onStatus, onPresence });
    this.pending = new Map();
    this.seen = new Set();
    this.lastSeq = 0;
    // In a browser, "io" comes from /socket.io/socket.io.js; in Node we require it.
    const ioFn = typeof io !== 'undefined' ? io : require('socket.io-client').io;
    // auth as a FUNCTION: re-run on every (re)connect, so lastSeq is always current.
    this.socket = ioFn(url, { auth: (cb) => cb({ token: this.token, lastSeq: this.lastSeq }) });
    this.socket.on('connect', () => { for (const id of this.pending.keys()) this.transmit(id); });
    this.socket.on('message', (m) => this.receive(m));
    this.socket.on('sync', ({ messages }) => messages.forEach((m) => this.receive(m)));
    this.socket.on('delivered', ({ id }) => this.onStatus(id, 'delivered'));
    this.socket.on('presence', ({ userId, status }) => this.onPresence(userId, status));
  }

  get connected() { return this.socket.connected; }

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
    if (!this.socket.connected) {              // offline: wait, don't use up a try
      p.timer = setTimeout(() => this.transmit(id), 1000);
      return;
    }
    if (p.tries >= 5) { this.pending.delete(id); return this.onStatus(id, 'failed'); }
    p.tries++;
    this.socket.emit('message', p.msg, (r) => {         // server ACK callback
      const q = this.pending.get(id);
      if (!q) return;                                   // already handled (retry's ACK)
      clearTimeout(q.timer);
      this.pending.delete(id);
      this.onStatus(id, r && r.ok ? 'sent' : 'failed');
    });
    p.timer = setTimeout(() => this.transmit(id), 3000); // no ACK in 3 s -> resend
  }

  receive(m) {
    if (m.seq > this.lastSeq) this.lastSeq = m.seq;
    this.socket.emit('delivered', { id: m.id });
    if (this.seen.has(m.id)) return;
    this.seen.add(m.id);
    this.onMessage(m);
  }

  close() {
  this.closed = true;
  for (const p of this.pending.values()) clearTimeout(p.timer);
  this.pending.clear();
  this.socket.close();
}
}

if (typeof module !== 'undefined') module.exports = ReliableSocketIOClient;
const { WebSocketServer } = require('ws');
const { validateMessage } = require('./message');

// Custom protocol over raw WebSocket at /ws. Every frame is JSON:
//   { op: 'CONNECT' | 'MESSAGE' | 'ACK' | 'SYNC' | 'ERROR' | 'PRESENCE', ... }
function attachCustomWs(httpServer, { store, metrics }) {
  const inc = (name) => metrics && metrics.increment && metrics.increment(name);
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map(); // userId -> Set of sockets (one user may have several devices)

  // Only take upgrade requests for /ws; Socket.IO handles /socket.io itself.
  httpServer.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== '/ws') return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
  });

  const send = (ws, frame) => { if (ws.readyState === 1) ws.send(JSON.stringify(frame)); };

  // Returns how many of the user's sockets received the frame (0 = offline).
  const sendToUser = (userId, frame) => {
    let n = 0;
    for (const ws of clients.get(userId) || []) { send(ws, frame); n++; }
    return n;
  };

  const broadcastPresence = (userId, status) => {
    for (const [other, set] of clients) {
      if (other === userId) continue;
      for (const ws of set) send(ws, { op: 'PRESENCE', userId, status });
    }
  };

  const recipientsOf = (msg) =>
    msg.recipientType === 'group'
      ? store.getGroupMembers(msg.recipientId).filter((u) => u !== msg.senderId)
      : [msg.recipientId];

  wss.on('connection', (ws) => {
    ws.userId = null;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    ws.on('message', (raw) => {
      let f;
      try { f = JSON.parse(raw); }
      catch { inc('errors'); return send(ws, { op: 'ERROR', reason: 'invalid JSON' }); }

      // CONNECT: authenticate, register the socket, then sync what was missed.
      if (f.op === 'CONNECT') {
        const userId = store.verifyToken(f.token);
        if (!userId) {
          inc('errors');
          send(ws, { op: 'ERROR', reason: 'authentication failed' });
          return ws.close(4001, 'auth failed');
        }
        ws.userId = userId;
        if (!clients.has(userId)) clients.set(userId, new Set());
        const wasOffline = clients.get(userId).size === 0;
        clients.get(userId).add(ws);
        inc('connections');
        send(ws, { op: 'ACK', stage: 'connected', userId });
        send(ws, { op: 'SYNC', messages: store.getMessagesSince(userId, f.lastSeq || 0) });
        for (const u of clients.keys()) if (u !== userId) send(ws, { op: 'PRESENCE', userId: u, status: 'online' });
        if (wasOffline) broadcastPresence(userId, 'online');
        return;
      }

      if (!ws.userId) { inc('errors'); return send(ws, { op: 'ERROR', reason: 'send CONNECT first' }); }

      if (f.op === 'MESSAGE') {
        const msg = f.message;
        const problem = validateMessage(msg);
        if (problem) { inc('errors'); return send(ws, { op: 'ERROR', reason: problem, id: msg && msg.id }); }
        // The server decides who the sender is, never the client.
        if (msg.senderId !== ws.userId) {
          inc('errors');
          return send(ws, { op: 'ERROR', reason: 'senderId does not match authenticated user', id: msg.id });
        }
        inc('messagesReceived');
        const { stored, duplicate } = store.saveMessage(msg);          // store BEFORE acknowledging
        send(ws, { op: 'ACK', stage: 'stored', id: stored.id, seq: stored.seq, duplicate });
        if (duplicate) return inc('duplicatesDetected');               // a retry: do not forward again
        for (const u of recipientsOf(stored)) {
          if (sendToUser(u, { op: 'MESSAGE', message: stored })) inc('messagesForwarded');
        }
      }
      else if (f.op === 'ACK' && f.stage === 'delivered') {
        const m = store.markDelivered(f.id);
        if (m) sendToUser(m.senderId, { op: 'ACK', stage: 'delivered', id: m.id });
      }
      else if (f.op === 'SYNC') {
        send(ws, { op: 'SYNC', messages: store.getMessagesSince(ws.userId, f.lastSeq || 0) });
      }
      else { inc('errors'); send(ws, { op: 'ERROR', reason: `unknown op ${f.op}` }); }
    });

    // A closed or crashed socket removes only itself; other users are untouched.
    ws.on('close', () => {
      if (!ws.userId) return;
      inc('disconnections');
      const set = clients.get(ws.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) { clients.delete(ws.userId); broadcastPresence(ws.userId, 'offline'); }
      }
    });
    ws.on('error', () => inc('errors'));
  });

  // Heartbeat: phones that vanish without closing are detected and dropped.
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 10000);
  wss.on('close', () => clearInterval(timer));

  return wss;
}

module.exports = attachCustomWs;
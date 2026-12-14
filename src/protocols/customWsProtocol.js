const { randomUUID } = require('node:crypto');
const { WebSocketServer } = require('ws');
const { validateMessage } = require('./message');

// Custom protocol over raw WebSocket at /ws. Every frame is JSON:
//   { op: 'CONNECT' | 'MESSAGE' | 'ACK' | 'SYNC' | 'ERROR' | 'PRESENCE', ... }
function attachCustomWs(httpServer, { store, metrics, bus, bridge = true }) {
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

  // Cross-protocol bridge: messages and delivery confirmations that come from the
  // Socket.IO side are forwarded here, so a WebSocket user can chat with a Socket.IO user.
  // Pass bridge: false in the deps if the server does the cross-protocol routing itself.
  if (bus && bridge) {
    bus.on('stored', ({ origin, message }) => {
      if (origin === 'ws') return;                 // already delivered by this protocol
      for (const u of recipientsOf(message)) {
        if (sendToUser(u, { op: 'MESSAGE', message })) inc('messagesForwarded');
      }
    });
    bus.on('delivered', ({ origin, message }) => {
      if (origin === 'ws') return;
      sendToUser(message.senderId, { op: 'ACK', stage: 'delivered', id: message.id });
    });
  }

  wss.on('connection', (ws) => {
    ws.userId = null;
    ws.connectionId = `ws:${randomUUID()}`;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    const handle = (raw) => {
      let f;
      try { f = JSON.parse(raw); }
      catch { inc('errors'); return send(ws, { op: 'ERROR', reason: 'invalid JSON' }); }
      if (!f || typeof f !== 'object') { inc('errors'); return send(ws, { op: 'ERROR', reason: 'invalid frame' }); }

      // CONNECT: authenticate, register the socket, then sync what was missed.
      if (f.op === 'CONNECT') {
        // One socket = one identity: a repeated CONNECT is refused, never registered twice.
        if (ws.userId) { inc('errors'); return send(ws, { op: 'ERROR', reason: 'already connected' }); }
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
        // Connections are counted by the server's connection manager, from this event.
if (bus) bus.emit('connected', {
    connectionId: ws.connectionId,
    userId,
    protocol: 'ws',
    send: (payload, event = 'message') => {
        if (ws.readyState !== 1) return false;

        if (event === 'message') {
            send(ws, { op: 'MESSAGE', message: payload });
        } else if (event === 'presence') {
            send(ws, { op: 'PRESENCE', ...payload });
        } else if (event === 'delivered') {
            send(ws, { op: 'ACK', stage: 'delivered', ...payload });
        } else {
            return false;
        }

        return true;
    }
});        send(ws, { op: 'ACK', stage: 'connected', userId });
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

        // The database can reject a message (unknown user, not a group member...).
        // That must produce an error reply, never a crash.
        let result;
        try { result = store.saveMessage(msg); }       // store BEFORE acknowledging
        catch (e) {
          inc('errors');
          return send(ws, { op: 'ERROR', reason: e.message, id: msg.id });
        }
        const { stored, duplicate } = result;
        send(ws, { op: 'ACK', stage: 'stored', id: stored.id, seq: stored.seq, duplicate });
        if (duplicate) return inc('duplicatesDetected');               // a retry: do not forward again
        for (const u of recipientsOf(stored)) {
          if (sendToUser(u, { op: 'MESSAGE', message: stored })) inc('messagesForwarded');
        }
        if (bus) bus.emit('stored', { origin: 'ws', message: stored });   // let Socket.IO users get it too
      }
      else if (f.op === 'ACK' && f.stage === 'delivered') {
        // Only the real recipient may confirm delivery (the store checks ws.userId).
        const m = store.markDelivered(f.id, ws.userId);
        if (m) {
          sendToUser(m.senderId, { op: 'ACK', stage: 'delivered', id: m.id });
          if (bus) bus.emit('delivered', { origin: 'ws', message: m });
        }
        else inc('errors');
      }
      else if (f.op === 'SYNC') {
        send(ws, { op: 'SYNC', messages: store.getMessagesSince(ws.userId, f.lastSeq || 0) });
      }
      else { inc('errors'); send(ws, { op: 'ERROR', reason: `unknown op ${f.op}` }); }
    };

    // Safety net: any unexpected error answers this one client and never reaches the process.
    ws.on('message', (raw) => {
      try { handle(raw); }
      catch (e) {
        inc('errors');
        send(ws, { op: 'ERROR', reason: 'internal error: ' + e.message });
      }
    });

    // A closed or crashed socket removes only itself; other users are untouched.
    ws.on('close', () => {
      if (!ws.userId) return;
if (bus) bus.emit('disconnected', {
    connectionId: ws.connectionId,
    userId: ws.userId,
    protocol: 'ws'
});      const set = clients.get(ws.userId);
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
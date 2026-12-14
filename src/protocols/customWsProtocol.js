const { WebSocketServer } = require('ws');
const { randomUUID } = require('crypto');
const { validateMessage } = require('./message');
const {
  addConnection, removeConnection, isUserOnline,
  getOnlineUserIds, sendEventToUser, broadcastPresence,
} = require('../connections');
const { routeStoredMessage } = require('../messageRouter');

// Custom protocol over raw WebSocket at /ws. Every frame is JSON:
//   { op: 'CONNECT' | 'MESSAGE' | 'ACK' | 'SYNC' | 'ERROR' | 'PRESENCE', ... }
//
// Connections, presence and forwarding go through the SHARED modules
// (connections.js and messageRouter.js), so users on this protocol and users on
// Socket.IO see each other. This file only translates between events and its own frames.
function attachCustomWs(httpServer, { store, metrics }) {
  const inc = (name) => metrics && metrics.increment && metrics.increment(name);
  const wss = new WebSocketServer({ noServer: true });

  // Only take upgrade requests for /ws; Socket.IO handles /socket.io itself.
  httpServer.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== '/ws') return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
  });

  const send = (ws, frame) => { if (ws.readyState === 1) ws.send(JSON.stringify(frame)); };

  // Shared event -> custom frame. Returns null for events this protocol does not know.
  function toFrame(event, payload) {
    if (event === 'message')   return { op: 'MESSAGE', message: payload };
    if (event === 'delivered') return { op: 'ACK', stage: 'delivered', id: payload.id };
    if (event === 'presence')  return { op: 'PRESENCE', userId: payload.userId, status: payload.status };
    return null;
  }

  wss.on('connection', (ws) => {
    ws.userId = null;
    ws.connectionId = null;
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
        const wasOffline = !isUserOnline(userId);
        ws.userId = userId;
        ws.connectionId = `ws-${randomUUID()}`;
        // The shared manager calls this to reach this socket (it also counts the connection).
        const deliver = (payload, event) => {
          const frame = toFrame(event, payload);
          if (!frame || ws.readyState !== 1) return false;
          ws.send(JSON.stringify(frame));
          return true;
        };
        addConnection(ws.connectionId, userId, deliver, 'ws');

        send(ws, { op: 'ACK', stage: 'connected', userId });
        send(ws, { op: 'SYNC', messages: store.getMessagesSince(userId, f.lastSeq || 0) });
        for (const u of getOnlineUserIds()) {
          if (u !== userId) send(ws, { op: 'PRESENCE', userId: u, status: 'online' });
        }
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

        // The shared router is the single forwarding path (and counts messagesForwarded).
        // If forwarding fails the message is still stored: recipients get it on their next sync.
        try { routeStoredMessage(stored, store); }
        catch (e) { inc('errors'); }
      }
      else if (f.op === 'ACK' && f.stage === 'delivered') {
        // Only the real recipient may confirm delivery (the store checks ws.userId).
        const m = store.markDelivered(f.id, ws.userId);
        // The sender is told on ALL its devices, whichever protocol they use.
        if (m) sendEventToUser(m.senderId, 'delivered', { id: m.id });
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
    // The shared manager counts the disconnection.
    ws.on('close', () => {
      if (!ws.userId) return;
      removeConnection(ws.connectionId);
      if (!isUserOnline(ws.userId)) broadcastPresence(ws.userId, 'offline');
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
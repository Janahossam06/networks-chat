const { Server } = require('socket.io');
const { validateMessage } = require('./message');
const {
  addConnection, removeConnection, isUserOnline,
  getOnlineUserIds, sendEventToUser, broadcastPresence,
} = require('../connections');
const { routeStoredMessage } = require('../messageRouter');

// Protocol 1: Socket.IO. Same behaviour as the custom protocol, but the library
// provides event names, ack callbacks and automatic reconnection.
//
// Connections, presence and forwarding go through the SHARED modules
// (connections.js and messageRouter.js), so users on this protocol and users on
// the custom WebSocket see each other.
function attachSocketIO(httpServer, { store, metrics }) {
  const inc = (name) => metrics && metrics.increment && metrics.increment(name);
  const io = new Server(httpServer, {
    cors: { origin: '*' },
    destroyUpgrade: false,   // lets the custom /ws endpoint share the same server
    pingInterval: 10000,     // heartbeat, like the ping/pong in the custom protocol
    pingTimeout: 5000,
  });

  // Authentication happens during the handshake. The server decides who the user is.
  io.use((socket, next) => {
    let userId = null;
    try { userId = store.verifyToken(socket.handshake.auth && socket.handshake.auth.token); }
    catch (e) { /* treated as a failed login below */ }
    if (!userId) { inc('errors'); return next(new Error('authentication failed')); }
    socket.userId = userId;
    next();
  });

  io.on('connection', (socket) => {
    const userId = socket.userId;
    const connectionId = `io-${socket.id}`;
    const wasOffline = !isUserOnline(userId);

    // The shared manager calls this to reach this socket (it also counts the connection).
    // Event names and payloads are exactly what the Socket.IO client already listens for:
    // 'message', 'delivered' ({ id }) and 'presence' ({ userId, status }).
    const deliver = (payload, event) => { socket.emit(event, payload); return true; };
    addConnection(connectionId, userId, deliver, 'io');

    // CONNECT equivalent: tell this client who is online, then send missed messages.
    for (const u of getOnlineUserIds()) {
      if (u !== userId) deliver({ userId: u, status: 'online' }, 'presence');
    }
    try {
      socket.emit('sync', { messages: store.getMessagesSince(userId, Number(socket.handshake.auth.lastSeq) || 0) });
    } catch (e) { inc('errors'); }
    if (wasOffline) broadcastPresence(userId, 'online');

    // MESSAGE: validate, check sender, store, ack, then forward.
    socket.on('message', (msg, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const problem = validateMessage(msg);
        if (problem) { inc('errors'); return reply({ ok: false, reason: problem }); }
        if (msg.senderId !== userId) {
          inc('errors');
          return reply({ ok: false, reason: 'senderId does not match authenticated user', id: msg.id });
        }
        inc('messagesReceived');

        // The database can reject a message (unknown user, not a group member...).
        // That must produce an error reply, never a crash.
        let result;
        try { result = store.saveMessage(msg); }        // store BEFORE acknowledging
        catch (e) {
          inc('errors');
          return reply({ ok: false, reason: e.message, id: msg.id });
        }
        const { stored, duplicate } = result;
        reply({ ok: true, stage: 'stored', id: stored.id, seq: stored.seq, duplicate });
        if (duplicate) return inc('duplicatesDetected');               // a retry: do not forward again

        // The shared router is the single forwarding path (and counts messagesForwarded).
        // If forwarding fails the message is still stored: recipients get it on their next sync.
        try { routeStoredMessage(stored, store); }
        catch (e) { inc('errors'); }
      } catch (e) {
        inc('errors');
        reply({ ok: false, reason: 'internal error: ' + e.message });
      }
    });

    // Recipient confirms receipt -> tell the original sender on ALL its devices,
    // whichever protocol they use. Only the real recipient may confirm (the store checks userId).
    socket.on('delivered', ({ id } = {}) => {
      try {
        const m = store.markDelivered(id, userId);
        if (m) sendEventToUser(m.senderId, 'delivered', { id: m.id });
        else inc('errors');
      } catch (e) { inc('errors'); }
    });

    // SYNC on demand: "send me everything after lastSeq".
    socket.on('sync', ({ lastSeq = 0 } = {}, ack) => {
      try {
        const messages = store.getMessagesSince(userId, Number(lastSeq) || 0);
        if (typeof ack === 'function') ack({ messages }); else socket.emit('sync', { messages });
      } catch (e) {
        inc('errors');
        if (typeof ack === 'function') ack({ messages: [], error: e.message });
      }
    });

    // The shared manager counts the disconnection.
    socket.on('disconnect', () => {
      removeConnection(connectionId);
      if (!isUserOnline(userId)) broadcastPresence(userId, 'offline');
    });
  });

  return io;
}

module.exports = attachSocketIO;
const { Server } = require('socket.io');
const { validateMessage } = require('./message');
const { randomUUID } = require('node:crypto');

// Protocol 1: Socket.IO. Same behaviour as the custom protocol, but the library
// provides event names, ack callbacks, rooms and automatic reconnection.
function attachSocketIO(httpServer, { store, metrics, bus, bridge = true }) {
  const inc = (name) => metrics && metrics.increment && metrics.increment(name);
  const io = new Server(httpServer, {
    cors: { origin: '*' },
    destroyUpgrade: false,   // lets the custom /ws endpoint share the same server
    pingInterval: 10000,     // heartbeat, like the ping/pong in the custom protocol
    pingTimeout: 5000,
  });

  const room = (userId) => `user:${userId}`;           // one room per user = private routing target
  const isOnline = (userId) => io.sockets.adapter.rooms.has(room(userId));

  // Cross-protocol bridge: messages and delivery confirmations that come from the
  // custom WebSocket side are forwarded here, so a Socket.IO user can chat with a WebSocket user.
  // Pass bridge: false in the deps if the server does the cross-protocol routing itself.
  if (bus && bridge) {
    bus.on('stored', ({ origin, message }) => {
      if (origin === 'io') return;                 // already delivered by this protocol
      const targets = message.recipientType === 'group'
        ? store.getGroupMembers(message.recipientId).filter((u) => u !== message.senderId)
        : [message.recipientId];
      for (const u of targets) {
        if (isOnline(u)) { io.to(room(u)).emit('message', message); inc('messagesForwarded'); }
      }
    });
    bus.on('delivered', ({ origin, message }) => {
      if (origin === 'io') return;
      io.to(room(message.senderId)).emit('delivered', { id: message.id });
    });
  }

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
    const wasOffline = !isOnline(userId);
    socket.join(room(userId));
    // Connections are counted by the server's connection manager, from this event.
if (bus) bus.emit('connected', {
    connectionId: `io:${socket.id}`,
    userId,
    protocol: 'io',
    send: (payload, event = 'message') => {
        if (!socket.connected) return false;
        socket.emit(event, payload);
        return true;
    }
});
    // CONNECT equivalent: tell this client who is online, then send missed messages.
    for (const r of io.sockets.adapter.rooms.keys()) {
      if (r.startsWith('user:') && r !== room(userId)) {
        socket.emit('presence', { userId: r.slice(5), status: 'online' });
      }
    }
    try {
      socket.emit('sync', { messages: store.getMessagesSince(userId, Number(socket.handshake.auth.lastSeq) || 0) });
    } catch (e) { inc('errors'); }
    if (wasOffline) socket.broadcast.emit('presence', { userId, status: 'online' });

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

        const targets = stored.recipientType === 'group'
          ? store.getGroupMembers(stored.recipientId).filter((u) => u !== userId)
          : [stored.recipientId];
        for (const u of targets) {
          if (isOnline(u)) { io.to(room(u)).emit('message', stored); inc('messagesForwarded'); }
        }
        if (bus) bus.emit('stored', { origin: 'io', message: stored });   // let WebSocket users get it too
      } catch (e) {
        inc('errors');
        reply({ ok: false, reason: 'internal error: ' + e.message });
      }
    });

    // Recipient confirms receipt -> tell the original sender (stage "delivered").
    // Only the real recipient may confirm (the store checks userId).
    socket.on('delivered', ({ id } = {}) => {
      try {
        const m = store.markDelivered(id, userId);
        if (m) {
          io.to(room(m.senderId)).emit('delivered', { id: m.id });
          if (bus) bus.emit('delivered', { origin: 'io', message: m });
        }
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

    socket.on('disconnect', () => {
if (bus) bus.emit('disconnected', {
    connectionId: `io:${socket.id}`,
    userId,
    protocol: 'io'
});      if (!isOnline(userId)) io.emit('presence', { userId, status: 'offline' });
    });
  });

  return io;
}

module.exports = attachSocketIO;
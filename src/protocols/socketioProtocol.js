const { Server } = require('socket.io');
const { validateMessage } = require('./message');

// Protocol 1: Socket.IO. Same behaviour as the custom protocol, but the library
// provides event names, ack callbacks, rooms and automatic reconnection.
function attachSocketIO(httpServer, { store, metrics }) {
  const inc = (name) => metrics && metrics.increment && metrics.increment(name);
  const io = new Server(httpServer, {
    cors: { origin: '*' },
    destroyUpgrade: false,   // lets the custom /ws endpoint share the same server
    pingInterval: 10000,     // heartbeat, like the ping/pong in the custom protocol
    pingTimeout: 5000,
  });

  const room = (userId) => `user:${userId}`;           // one room per user = private routing target
  const isOnline = (userId) => io.sockets.adapter.rooms.has(room(userId));

  // Authentication happens during the handshake. The server decides who the user is.
  io.use((socket, next) => {
    const userId = store.verifyToken(socket.handshake.auth && socket.handshake.auth.token);
    if (!userId) { inc('errors'); return next(new Error('authentication failed')); }
    socket.userId = userId;
    next();
  });

  io.on('connection', (socket) => {
    const userId = socket.userId;
    const wasOffline = !isOnline(userId);
    socket.join(room(userId));
    inc('connections');

    // CONNECT equivalent: tell this client who is online, then send missed messages.
    for (const r of io.sockets.adapter.rooms.keys()) {
      if (r.startsWith('user:') && r !== room(userId)) {
        socket.emit('presence', { userId: r.slice(5), status: 'online' });
      }
    }
    socket.emit('sync', { messages: store.getMessagesSince(userId, Number(socket.handshake.auth.lastSeq) || 0) });
    if (wasOffline) socket.broadcast.emit('presence', { userId, status: 'online' });

    // MESSAGE: validate, check sender, store, ack, then forward.
    socket.on('message', (msg, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const problem = validateMessage(msg);
      if (problem) { inc('errors'); return reply({ ok: false, reason: problem }); }
      if (msg.senderId !== userId) {
        inc('errors');
        return reply({ ok: false, reason: 'senderId does not match authenticated user', id: msg.id });
      }
      inc('messagesReceived');
      const { stored, duplicate } = store.saveMessage(msg);            // store BEFORE acknowledging
      reply({ ok: true, stage: 'stored', id: stored.id, seq: stored.seq, duplicate });
      if (duplicate) return inc('duplicatesDetected');                 // a retry: do not forward again

      const targets = stored.recipientType === 'group'
        ? store.getGroupMembers(stored.recipientId).filter((u) => u !== userId)
        : [stored.recipientId];
      for (const u of targets) {
        if (isOnline(u)) { io.to(room(u)).emit('message', stored); inc('messagesForwarded'); }
      }
    });

    // Recipient confirms receipt -> tell the original sender (stage "delivered").
    socket.on('delivered', ({ id } = {}) => {
      const m = store.markDelivered(id);
      if (m) io.to(room(m.senderId)).emit('delivered', { id: m.id });
    });

    // SYNC on demand: "send me everything after lastSeq".
    socket.on('sync', ({ lastSeq = 0 } = {}, ack) => {
      const messages = store.getMessagesSince(userId, Number(lastSeq) || 0);
      if (typeof ack === 'function') ack({ messages }); else socket.emit('sync', { messages });
    });

    socket.on('disconnect', () => {
      inc('disconnections');
      if (!isOnline(userId)) io.emit('presence', { userId, status: 'offline' });
    });
  });

  return io;
}

module.exports = attachSocketIO;
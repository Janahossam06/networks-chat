const attachSocketIO = require('./socketioProtocol');
const attachCustomWs = require('./customWsProtocol');

// deps = { store, metrics }. Both protocols share the same store and metrics.
// Connections, presence and message forwarding are handled by the shared modules
// src/connections.js and src/messageRouter.js, so the two protocols work together.
module.exports = function attachProtocols(httpServer, deps) {
  return {
    io: attachSocketIO(httpServer, deps),
    wss: attachCustomWs(httpServer, deps),
  };
};
const { EventEmitter } = require('events');
const attachSocketIO = require('./socketioProtocol');
const attachCustomWs = require('./customWsProtocol');

// Both protocols share the store and metrics. Connections, presence and forwarding
// go through src/connections.js and src/messageRouter.js, so they work together.
module.exports = function attachProtocols(httpServer, deps) {
  return {
    io: attachSocketIO(httpServer, deps),
    wss: attachCustomWs(httpServer, deps),
    // Kept only so server.js doing bus.on(...) doesn't crash.
    // The protocols no longer emit on it.
    bus: new EventEmitter(),
  };
};
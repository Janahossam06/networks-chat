const attachSocketIO = require('./socketioProtocol');
const attachCustomWs = require('./customWsProtocol');

// deps = { store, metrics }. Both protocols share the same store and metrics.
module.exports = function attachProtocols(httpServer, deps) {
  return {
    io: attachSocketIO(httpServer, deps),
    wss: attachCustomWs(httpServer, deps),
  };
};
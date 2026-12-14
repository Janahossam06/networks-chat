const { EventEmitter } = require('events');
const attachSocketIO = require('./socketioProtocol');
const attachCustomWs = require('./customWsProtocol');

// deps = { store, metrics }. Both protocols share the same store and metrics, and
// the same "bus": a small event channel that lets them pass messages to each other
// (cross-protocol chat) and lets the server's connection manager see who connects.
//
//   const { io, wss, bus } = attachProtocols(httpServer, { store, metrics });
//   bus.on('connected',    ({ userId, protocol }) => ...);   // protocol: 'io' | 'ws'
//   bus.on('disconnected', ({ userId, protocol }) => ...);
module.exports = function attachProtocols(httpServer, deps) {
  const bus = new EventEmitter();
  const shared = { ...deps, bus };
  return {
    io: attachSocketIO(httpServer, shared),
    wss: attachCustomWs(httpServer, shared),
    bus,
  };
};
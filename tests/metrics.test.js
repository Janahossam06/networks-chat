
const assert = require("node:assert/strict");

const {
    addConnection,
    removeConnection
} = require("../src/connections");

const {
    routePrivateMessage
} = require("../src/messageRouter");

const {
    getMetrics,
    recordError,
    recordDuplicate
} = require("../src/metrics");

// Register four simulated clients.
const fakeSend = () => {};

addConnection("c1", "Alice", fakeSend, "socketio");
addConnection("c2", "Bob", fakeSend, "websocket");
addConnection("c3", "Charlie", fakeSend, "socketio");
addConnection("c4", "David", fakeSend, "websocket");

// Test connection statistics.
assert.equal(getMetrics().activeConnections, 4);
assert.equal(getMetrics().totalConnections, 4);

console.log("PASS: Connection statistics");

// Create a test message.
const message = {
    id: "msg-001",
    senderId: "Alice",
    recipientId: "Bob",
    recipientType: "user",
    content: "Hello Bob!",
    timestamp: new Date().toISOString()
};

// Test message statistics.
routePrivateMessage(message);

assert.equal(getMetrics().messagesReceived, 1);
assert.equal(getMetrics().messagesForwarded, 1);

console.log("PASS: Message statistics");

// Test disconnection statistics.
removeConnection("c2");

assert.equal(getMetrics().activeConnections, 3);
assert.equal(getMetrics().disconnections, 1);
assert.equal(getMetrics().totalConnections, 4);

console.log("PASS: Disconnection statistics");

// Send a message to an offline user.
routePrivateMessage({
    ...message,
    id: "msg-002"
});

assert.equal(getMetrics().messagesReceived, 2);
assert.equal(getMetrics().messagesForwarded, 1);

console.log("PASS: Offline recipient statistics");

// Test transmission-rate calculation.
assert.equal(getMetrics().messagesPerSecond, 0.2);

console.log("PASS: Transmission rate");

// Test error counter.
recordError();

assert.equal(getMetrics().errors, 1);

console.log("PASS: Error counter");

// Test duplicate counter infrastructure.
recordDuplicate();

assert.equal(getMetrics().duplicateMessages, 1);

console.log("PASS: Duplicate counter");

// Test the server uptime.
assert.ok(getMetrics().uptimeSeconds >= 0);

console.log("PASS: Server uptime");

console.log("ALL METRICS TESTS PASSED");


const assert = require("node:assert/strict");

const {
    addConnection,
    removeConnection,
    getUserConnections,
    getAllConnections,
    getConnectionCount,
    isUserOnline
} = require("../src/connections");

// Temporary function representing message delivery.
const fakeSend = message => console.log(message);

// Register four simulated clients.
addConnection("c1", "Alice", fakeSend, "socketio");
addConnection("c2", "Bob", fakeSend, "websocket");
addConnection("c3", "Charlie", fakeSend, "socketio");
addConnection("c4", "David", fakeSend, "websocket");

// Test simultaneous connections.
assert.equal(getConnectionCount(), 4);
console.log("PASS: Four simultaneous connections");

// Test finding a specific user.
assert.equal(getUserConnections("Bob").length, 1);
console.log("PASS: Find specific user");

// Test online status.
assert.equal(isUserOnline("Alice"), true);
console.log("PASS: Online status");

// Test disconnecting one client.
removeConnection("c2");

assert.equal(getConnectionCount(), 3);
assert.equal(isUserOnline("Bob"), false);
console.log("PASS: Client disconnection");

// Verify other clients remain connected.
assert.equal(isUserOnline("Alice"), true);
assert.equal(isUserOnline("Charlie"), true);
assert.equal(isUserOnline("David"), true);
console.log("PASS: Other clients unaffected");

// Display remaining connections.
console.table(getAllConnections());

console.log("ALL CONNECTION TESTS PASSED");

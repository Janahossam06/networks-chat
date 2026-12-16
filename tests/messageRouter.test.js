
const assert = require("node:assert/strict");

const {
    addConnection,
    removeConnection
} = require("../src/connections");

const {
    routePrivateMessage
} = require("../src/messageRouter");

// Store messages received by each simulated client.
const received = {
    Alice: [],
    Bob: [],
    Charlie: [],
    David: []
};

// Register four simulated clients.
addConnection("c1", "Alice",
    msg => received.Alice.push(msg), "socketio");

addConnection("c2", "Bob",
    msg => received.Bob.push(msg), "websocket");

addConnection("c3", "Charlie",
    msg => received.Charlie.push(msg), "socketio");

addConnection("c4", "David",
    msg => received.David.push(msg), "websocket");

// Create a private message from Alice to Bob.
const message = {
    id: "msg-001",
    senderId: "Alice",
    recipientId: "Bob",
    recipientType: "user",
    content: "Hello Bob!",
    timestamp: new Date().toISOString()
};

// Test private message routing.
const result = routePrivateMessage(message);

assert.equal(result.forwardedCount, 1);
assert.equal(received.Bob.length, 1);
assert.equal(received.Bob[0].content, "Hello Bob!");

console.log("PASS: Message forwarded to Bob");

// Verify other users did not receive the message.
assert.equal(received.Alice.length, 0);
assert.equal(received.Charlie.length, 0);
assert.equal(received.David.length, 0);

console.log("PASS: Private message isolation");

// Test communication in the opposite direction.
routePrivateMessage({
    ...message,
    id: "msg-002",
    senderId: "Bob",
    recipientId: "Alice",
    content: "Hello Alice!"
});

assert.equal(received.Alice.length, 1);

console.log("PASS: Bidirectional messaging");

// Test an offline recipient.
removeConnection("c2");

const offlineResult = routePrivateMessage({
    ...message,
    id: "msg-003",
    content: "Are you there?"
});

assert.equal(offlineResult.recipientOnline, false);
assert.equal(offlineResult.forwardedCount, 0);

console.log("PASS: Offline recipient detected");

// Verify other clients can still communicate.
routePrivateMessage({
    ...message,
    id: "msg-004",
    recipientId: "Charlie"
});

assert.equal(received.Charlie.length, 1);

console.log("PASS: Other clients remain functional");

// Test invalid message handling.
assert.throws(() => routePrivateMessage({}));

console.log("PASS: Invalid message rejected");

console.log("ALL MESSAGE ROUTING TESTS PASSED");

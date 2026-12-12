
const assert = require("node:assert/strict");

const {
    addConnection,
    removeConnection,
    getConnectionCount,
    getUserConnections,
    isUserOnline,
    sendEventToUser,
    broadcastPresence,
    getOnlineUserIds
} = require("../src/connections");

const {
    routeStoredMessage
} = require("../src/messageRouter");

const {
    getMetrics
} = require("../src/metrics");

let passed = 0;

// Simulated devices.
const inbox = {
    phone1: [],
    phone2: [],
    phone3: [],
    phone4: [],
    tablet: []
};

function connect(device, userId, protocol) {

    addConnection(
        device,
        userId,
        (payload, event = "message") => {
            inbox[device].push({ event, payload });
        },
        protocol
    );
}

function clearInboxes() {

    for (const messages of Object.values(inbox)) {
        messages.length = 0;
    }
}

function test(name, fn) {

    fn();

    passed++;

    console.log(`PASS: ${name}`);
}

// Simulated database group membership.
const store = {
    getGroupMembers(groupId) {

        assert.equal(groupId, "100");

        return ["1", "2", "3", "4", "2"];
    }
};

const privateMessage = {
    id: "message-1",
    senderId: "1",
    recipientId: "2",
    recipientType: "user",
    content: "Hello!",
    seq: 1,
    timestamp: new Date().toISOString()
};

const groupMessage = {
    ...privateMessage,
    id: "message-2",
    recipientId: "100",
    recipientType: "group",
    content: "Hello everyone!",
    seq: 2
};

try {

    // TEST 1: Four simultaneous connections.
    test("Four devices connected", () => {

        connect("phone1", "1", "socketio");
        connect("phone2", "2", "websocket");
        connect("phone3", "3", "socketio");
        connect("phone4", "4", "websocket");

        assert.equal(getConnectionCount(), 4);
    });

    // TEST 2: IDs are normalized.
    test("Numeric and string IDs are compatible", () => {

        assert.equal(getUserConnections(2).length, 1);
        assert.equal(getUserConnections("2").length, 1);
    });

    // TEST 3: Private routing.
    test("Private routing between protocol adapters", () => {

        clearInboxes();

        const result = routeStoredMessage(
            privateMessage,
            store
        );

        assert.equal(result.forwardedCount, 1);
        assert.equal(inbox.phone2.length, 1);

        assert.equal(
            inbox.phone2[0].payload.content,
            "Hello!"
        );

        assert.equal(inbox.phone1.length, 0);
        assert.equal(inbox.phone3.length, 0);
        assert.equal(inbox.phone4.length, 0);
    });

    // TEST 4: Group routing.
    test("Group message reaches all intended recipients", () => {

        clearInboxes();

        const result = routeStoredMessage(
            groupMessage,
            store
        );

        assert.equal(result.forwardedCount, 3);
        assert.equal(result.recipientCount, 3);

        assert.equal(inbox.phone1.length, 0);
        assert.equal(inbox.phone2.length, 1);
        assert.equal(inbox.phone3.length, 1);
        assert.equal(inbox.phone4.length, 1);
    });

    // TEST 5: Offline recipient.
    test("Offline recipient does not interrupt group routing", () => {

        removeConnection("phone4");

        clearInboxes();

        const result = routeStoredMessage(
            groupMessage,
            store
        );

        assert.equal(result.forwardedCount, 2);

        assert.deepEqual(
            result.offlineRecipients,
            ["4"]
        );

        assert.equal(inbox.phone2.length, 1);
        assert.equal(inbox.phone3.length, 1);
        assert.equal(inbox.phone4.length, 0);
    });

    // TEST 6: Multiple devices for the same user.
    test("Multiple devices receive the same private message", () => {

        connect("tablet", "2", "socketio");

        clearInboxes();

        const result = routeStoredMessage(
            privateMessage,
            store
        );

        assert.equal(result.forwardedCount, 2);
        assert.equal(inbox.phone2.length, 1);
        assert.equal(inbox.tablet.length, 1);
    });

    // TEST 7: Unique online users.
    test("Multiple devices do not duplicate online users", () => {

        const online = getOnlineUserIds();

        assert.equal(online.length, 3);
        assert.equal(new Set(online).size, 3);
    });

    // TEST 8: Shared delivery acknowledgment.
    test("Delivery event reaches the sender", () => {

        clearInboxes();

        const sent = sendEventToUser(
            "1",
            "delivered",
            { id: privateMessage.id }
        );

        assert.equal(sent, 1);

        assert.equal(
            inbox.phone1[0].event,
            "delivered"
        );
    });

    // TEST 9: Shared presence.
    test("Presence notification reaches other users", () => {

        clearInboxes();

        broadcastPresence("1", "online");

        assert.equal(inbox.phone1.length, 0);

        assert.equal(
            inbox.phone2[0].event,
            "presence"
        );

        assert.equal(
            inbox.phone3[0].payload.status,
            "online"
        );

        assert.equal(inbox.tablet.length, 1);
    });

    // TEST 10: Graceful disconnection.
    test("User remains online when one device disconnects", () => {

        removeConnection("phone2");

        assert.equal(isUserOnline("2"), true);

        removeConnection("tablet");

        assert.equal(isUserOnline("2"), false);
    });

    // TEST 11: Monitoring accuracy.
    test("Monitoring reflects active connections and forwards", () => {

        const metrics = getMetrics();

        assert.equal(metrics.activeConnections, 2);
        assert.equal(metrics.totalConnections, 5);
        assert.equal(metrics.disconnections, 3);

        assert.equal(metrics.messagesForwarded, 8);

        // Protocol handlers count incoming messages,
        // not routeStoredMessage().
        assert.equal(metrics.messagesReceived, 0);
    });

    // TEST 12: Invalid messages.
    test("Router rejects invalid messages", () => {

        assert.throws(() => {
            routeStoredMessage(null, store);
        });
    });

    console.log("--------------------------------");
    console.log(`${passed}/12 TESTS PASSED`);
    console.log("ALL SHARED ROUTING TESTS PASSED");
    console.log("--------------------------------");

} catch (error) {

    console.error("TEST FAILED:", error.message);

    process.exitCode = 1;

} finally {

    for (const device of Object.keys(inbox)) {
        removeConnection(device);
    }
}

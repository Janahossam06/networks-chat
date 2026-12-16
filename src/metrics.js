
const {
    getConnectionCount,
    getAllConnections
} = require("./connections");

// Record when the server started.
const startedAt = Date.now();

// Server statistics.
const counters = {
    totalConnections: 0,
    messagesReceived: 0,
    messagesForwarded: 0,
    disconnections: 0,
    errors: 0,
    duplicateMessages: 0
};

// Store timestamps of recently received messages.
let recentMessages = [];

// Recent client-reported delivery acknowledgment round-trip times (ms).
const MAX_DELIVERY_ACK_SAMPLES = 100;
const deliveryAckTimes = [];

function recordDeliveryAckTime(time) {
    if (
        typeof time !== "number" ||
        !Number.isFinite(time) ||
        time < 0 ||
        time > Number.MAX_SAFE_INTEGER
    ) {
        return false;
    }

    deliveryAckTimes.push(time);

    if (deliveryAckTimes.length > MAX_DELIVERY_ACK_SAMPLES) {
        deliveryAckTimes.shift();
    }

    return true;
}

function recordConnection() {
    counters.totalConnections++;
}

function recordDisconnection() {
    counters.disconnections++;
}

function recordMessageReceived() {
    counters.messagesReceived++;
    recentMessages.push(Date.now());
    removeOldTimestamps();
}

function recordMessageForwarded(count = 1) {
    counters.messagesForwarded += count;
}

function recordError() {
    counters.errors++;
}

function recordDuplicate() {
    counters.duplicateMessages++;
}

// Keep only messages from the last 10 seconds.
function removeOldTimestamps() {
    const cutoff = Date.now() - 10000;

    recentMessages = recentMessages.filter(
        timestamp => timestamp > cutoff
    );
}

// Calculate the recent transmission rate.
function getMessagesPerSecond() {
    removeOldTimestamps();

    return Number(
        (recentMessages.length / 10).toFixed(2)
    );
}

// Calculate the average delivery acknowledgement time.
function getAverageDeliveryAckTime() {
    if (deliveryAckTimes.length === 0) {
        return 0;
    }

    const total = deliveryAckTimes.reduce(
        (sum, time) => sum + time,
        0
    );

    return Number(
        (total / deliveryAckTimes.length).toFixed(2)
    );
}

// Return all monitoring information.
function getMetrics() {
    return {
        status: "online",

        uptimeSeconds: Math.floor(
            (Date.now() - startedAt) / 1000
        ),

        activeConnections: getConnectionCount(),

        totalConnections: counters.totalConnections,

        messagesReceived: counters.messagesReceived,

        messagesForwarded: counters.messagesForwarded,

        messagesPerSecond: getMessagesPerSecond(),

        averageDeliveryAckTime: getAverageDeliveryAckTime(),

        deliveryAckTimes: [...deliveryAckTimes],

        disconnections: counters.disconnections,

        errors: counters.errors,

        duplicateMessages: counters.duplicateMessages,

        connectedClients: getAllConnections(),

        timestamp: new Date().toISOString()
    };
}

// Compatibility adapter for Member 2's protocols.
function increment(name) {
    switch (name) {
        case "connections":
            recordConnection();
            break;

        case "disconnections":
            recordDisconnection();
            break;

        case "messagesReceived":
            recordMessageReceived();
            break;

        case "messagesForwarded":
            recordMessageForwarded();
            break;

        case "duplicatesDetected":
            recordDuplicate();
            break;

        case "errors":
            recordError();
            break;
    }
}

module.exports = {
    recordConnection,
    recordDeliveryAckTime,
    recordDisconnection,
    recordMessageReceived,
    recordMessageForwarded,
    recordError,
    recordDuplicate,
    getMetrics,
    increment
};

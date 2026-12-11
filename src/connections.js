
// Stores all currently active client connections.
const connections = new Map();

// Register a new client connection.
function addConnection(connectionId, userId, send, protocol) {

    const alreadyExists = connections.has(connectionId);

connections.set(connectionId, {
    connectionId,
    userId: String(userId),
    send,
    protocol,
    connectedAt: new Date().toISOString()
});

    if (!alreadyExists) {
        require("./metrics").recordConnection();
    }

    console.log(`Client connected: ${userId}`);
}

// Remove a disconnected client.
function removeConnection(connectionId) {

    const connection = connections.get(connectionId);

    if (!connection) {
        return false;
    }

    connections.delete(connectionId);

    require("./metrics").recordDisconnection();

    console.log(
        `Client disconnected: ${connection.userId}`
    );

    return true;
}

function getUserConnections(userId) {

    return Array.from(connections.values()).filter(
        connection => connection.userId === String(userId)
    );
}

// Return information about active connections.
function getAllConnections() {

    return Array.from(connections.values()).map(
        connection => ({
            connectionId: connection.connectionId,
            userId: connection.userId,
            protocol: connection.protocol,
            connectedAt: connection.connectedAt
        })
    );
}

// Return number of active connections.
function getConnectionCount() {
    return connections.size;
}

// Check whether a particular user is online.
function isUserOnline(userId) {
    return getUserConnections(userId).length > 0;
}

// Send an event to all connected devices belonging to a user.
function sendEventToUser(userId, event, payload) {

    const userConnections = getUserConnections(userId);

    let sentCount = 0;

    for (const connection of userConnections) {

        try {

            const sent = connection.send(payload, event);

            if (sent !== false) {
                sentCount++;
            }

        } catch (error) {

            require("./metrics").recordError();

            console.error(
                "Event delivery failed:",
                error.message
            );
        }
    }

    return sentCount;
}

// Notify connected users about online/offline status.
function broadcastPresence(userId, status) {

    const normalizedUserId = String(userId);

    for (const connection of connections.values()) {

        if (connection.userId === normalizedUserId) {
            continue;
        }

        try {

            connection.send({
                userId: normalizedUserId,
                status: status
            }, "presence");

        } catch (error) {

            require("./metrics").recordError();

            console.error(
                "Presence broadcast failed:",
                error.message
            );
        }
    }
}

// Retrieve unique online user IDs.
function getOnlineUserIds() {

    return [...new Set(
        Array.from(connections.values()).map(
            connection => connection.userId
        )
    )];
}

module.exports = {
    addConnection,
    removeConnection,
    getUserConnections,
    getAllConnections,
    getConnectionCount,
    isUserOnline,
    sendEventToUser,
    broadcastPresence,
    getOnlineUserIds
};
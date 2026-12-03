
// Stores all currently active client connections.
const connections = new Map();

// Register a new client connection.
function addConnection(connectionId, userId, send, protocol) {
    connections.set(connectionId, {
        connectionId,
        userId,
        send,
        protocol,
        connectedAt: new Date().toISOString()
    });

    console.log(`Client connected: ${userId}`);
}

// Remove a disconnected client.
function removeConnection(connectionId) {
    const connection = connections.get(connectionId);

    if (!connection) {
        return false;
    }

    connections.delete(connectionId);

    console.log(`Client disconnected: ${connection.userId}`);

    return true;
}

// Find all connections belonging to a particular user.
function getUserConnections(userId) {
    return Array.from(connections.values()).filter(
        connection => connection.userId === userId
    );
}

// Return information about all active connections.
function getAllConnections() {
    return Array.from(connections.values()).map(connection => ({
        connectionId: connection.connectionId,
        userId: connection.userId,
        protocol: connection.protocol,
        connectedAt: connection.connectedAt
    }));
}

// Return the number of active connections.
function getConnectionCount() {
    return connections.size;
}

// Check whether a particular user is online.
function isUserOnline(userId) {
    return getUserConnections(userId).length > 0;
}

// Export functions for use by other project files.
module.exports = {
    addConnection,
    removeConnection,
    getUserConnections,
    getAllConnections,
    getConnectionCount,
    isUserOnline
};

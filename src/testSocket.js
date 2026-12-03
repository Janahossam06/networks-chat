const { recordError } = require("./metrics");

const { WebSocketServer, WebSocket } = require("ws");
const { randomUUID } = require("node:crypto");

const {
    addConnection,
    removeConnection,
    getConnectionCount
} = require("./connections");

const {
    routePrivateMessage
} = require("./messageRouter");

function attachTestSocket(server) {

    const wss = new WebSocketServer({
        server,
        path: "/test-ws",
        maxPayload: 16384
    });

    wss.on("connection", (ws) => {

        const connectionId = randomUUID();
        let userId = null;

        function send(data) {
            if (ws.readyState !== WebSocket.OPEN) {
                throw new Error("Socket is not open");
            }

            ws.send(JSON.stringify(data));
        }

        ws.on("message", (rawData) => {

            try {

                const data = JSON.parse(rawData.toString());

                // Register a temporary test identity.
                if (data.type === "CONNECT") {

                    if (userId !== null) {
                        throw new Error("Already connected");
                    }

                    if (
                        typeof data.userId !== "string" ||
                        !data.userId.trim() ||
                        data.userId.length > 40
                    ) {
                        throw new Error("Invalid user ID");
                    }

                    userId = data.userId.trim();

                    addConnection(
                        connectionId,
                        userId,
                        message => send({
                            type: "MESSAGE",
                            message
                        }),
                        "test-websocket"
                    );

                    send({
                        type: "CONNECTED",
                        userId,
                        activeConnections: getConnectionCount()
                    });

                    return;
                }

                // Prevent messages before registration.
                if (userId === null) {
                    throw new Error("Connect first");
                }

                // Process private messages.
                if (data.type === "MESSAGE") {

                    if (
                        typeof data.recipientId !== "string" ||
                        !data.recipientId.trim() ||
                        typeof data.content !== "string" ||
                        !data.content.trim() ||
                        data.content.length > 2000
                    ) {
                        throw new Error("Invalid message");
                    }

                    const message = {
                        id: randomUUID(),
                        senderId: userId,
                        recipientId: data.recipientId.trim(),
                        recipientType: "user",
                        content: data.content,
                        timestamp: new Date().toISOString()
                    };

                    const result = routePrivateMessage(message);

                    send({
                        type: "ROUTE_RESULT",
                        result
                    });

                    return;
                }

                throw new Error("Unknown message type");

            } catch (error) {
                recordError();
                if (ws.readyState === WebSocket.OPEN) {
                    send({
                        type: "ERROR",
                        message: error.message
                    });
                }
            }
        });

        // Remove clients when their socket closes.
        ws.on("close", () => {
            removeConnection(connectionId);
        });

        ws.on("error", (error) => {
            recordError();
            console.error("Socket error:", error.message);
            removeConnection(connectionId);
            ws.terminate();
        });
    });

    return wss;
}

module.exports = {
    attachTestSocket
};

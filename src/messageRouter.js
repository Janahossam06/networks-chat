
const { getUserConnections } = require("./connections");

// Route a private message to its intended recipient.
function routePrivateMessage(message) {

    if (
        !message ||
        typeof message.recipientId !== "string" ||
        typeof message.senderId !== "string" ||
        typeof message.id !== "string" ||
        typeof message.content !== "string" ||
        message.recipientType !== "user"
    ) {
        throw new Error("Invalid private message");
    }

    // Find all active connections of the recipient.
    const recipientConnections =
        getUserConnections(message.recipientId);

    let forwardedCount = 0;
    let failedCount = 0;

    // Forward the message only to the recipient.
    for (const connection of recipientConnections) {
        try {
            connection.send(message);
            forwardedCount++;
        } catch (error) {
            failedCount++;
            console.error(
                "Message forwarding failed:",
                error.message
            );
        }
    }

    return {
        messageId: message.id,
        recipientOnline: recipientConnections.length > 0,
        forwardedCount,
        failedCount
    };
}

module.exports = {
    routePrivateMessage
};

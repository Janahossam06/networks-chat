
const {
    getUserConnections
} = require("./connections");

const {
    recordMessageReceived,
    recordMessageForwarded,
    recordError
} = require("./metrics");

// Route a private message to its recipient.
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

    recordMessageReceived();

    const recipientConnections =
        getUserConnections(message.recipientId);

    let forwardedCount = 0;
    let failedCount = 0;

    // Forward only to the intended recipient.
    for (const connection of recipientConnections) {

        try {

            connection.send(message);

            forwardedCount++;

            recordMessageForwarded();

        } catch (error) {

            failedCount++;

            recordError();

            console.error(
                "Message forwarding failed:",
                error.message
            );
        }
    }

    return {
        messageId: message.id,

        recipientOnline:
            recipientConnections.length > 0,

        forwardedCount,

        failedCount
    };
}

module.exports = {
    routePrivateMessage
};

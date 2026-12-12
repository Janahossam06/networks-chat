
const {
    getUserConnections,
    sendEventToUser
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

// Route an already validated and stored message.
function routeStoredMessage(message, store) {

    if (
        !message ||
        typeof message.senderId !== "string" ||
        typeof message.recipientId !== "string" ||
        typeof message.id !== "string" ||
        !["user", "group"].includes(message.recipientType)
    ) {
        throw new Error("Invalid stored message");
    }

    let recipients;

    // Determine the intended recipients.
    if (message.recipientType === "user") {

        recipients = [message.recipientId];

    } else {

        recipients = store
            .getGroupMembers(message.recipientId)
            .map(String)
            .filter(userId => userId !== message.senderId);
    }

    // Avoid duplicate recipients.
    recipients = [...new Set(recipients)];

    let forwardedCount = 0;
    const onlineRecipients = [];
    const offlineRecipients = [];

    // Deliver using the shared connection manager.
    for (const userId of recipients) {

        const sentCount = sendEventToUser(
            userId,
            "message",
            message
        );

        if (sentCount > 0) {

            onlineRecipients.push(userId);
            forwardedCount += sentCount;
            recordMessageForwarded(sentCount);

        } else {

            offlineRecipients.push(userId);
        }
    }

    return {
        messageId: message.id,
        recipientCount: recipients.length,
        forwardedCount,
        onlineRecipients,
        offlineRecipients
    };
}


module.exports = {
    routePrivateMessage,
    routeStoredMessage
};

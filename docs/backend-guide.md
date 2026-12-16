
# Member 1 - Backend and Networking

## 1. Implemented Functionalities

- Node.js and Express HTTP server.
- Local Wi-Fi connectivity.
- Simultaneous client connections.
- Private message routing.
- Bidirectional communication.
- Graceful client disconnection.
- Online and offline user detection.
- Server monitoring statistics.
- Temporary WebSocket testing interface.
- Automated backend tests.

## 2. Backend File Structure

- src/server.js: HTTP server and API endpoints.
- src/connections.js: Active connection management.
- src/messageRouter.js: Private message routing.
- src/metrics.js: Server monitoring statistics.
- src/testSocket.js: Temporary WebSocket test adapter.
- public/index.html: Temporary connectivity test page.
- public/test-chat.html: Temporary messaging test page.
- tests/connections.test.js: Connection manager tests.
- tests/messageRouter.test.js: Message routing tests.
- tests/metrics.test.js: Server monitoring tests.

## 3. Running the Server

Install dependencies:

npm ci

For Windows Command Prompt, enable development mode:

set "ENABLE_TEST_SOCKET=1"

Start the server:

npm start

Server address:

http://localhost:3000

Temporary messaging test:

http://localhost:3000/test-chat.html

## 4. API Endpoints

GET /api/health

Returns server status and timestamp.

GET /api/metrics

Returns server monitoring statistics in development mode.

## 5. Connection Manager Interface

addConnection(connectionId, userId, send, protocol)

Registers an active connection.

removeConnection(connectionId)

Removes a disconnected client.

getUserConnections(userId)

Returns the active connections of a specific user.

getAllConnections()

Returns information about active connections.

getConnectionCount()

Returns the number of active connections.

isUserOnline(userId)

Checks whether a user is currently online.

## 6. Message Router Interface

routePrivateMessage(message)

Accepts the shared internal message structure:

{
  "id": "unique-message-id",
  "senderId": "Alice",
  "recipientId": "Bob",
  "recipientType": "user",
  "content": "Hello!",
  "timestamp": "2026-12-03T18:00:00Z"
}

Returns:

- messageId
- recipientOnline
- forwardedCount
- failedCount

Forwarding does not guarantee confirmed delivery.

## 7. Instructions for Member 2

- Implement the two final messaging protocols.
- Use the existing connection manager.
- Register authenticated connections using addConnection.
- Remove closed connections using removeConnection.
- Use routePrivateMessage for private message routing.
- Implement acknowledgments and retries.
- Implement duplicate detection and offline synchronization.
- Use recordDuplicate from metrics.js when duplicates
  are detected.
- Coordinate persistent storage with Member 3.
- Disable the temporary test adapter during final operation.
- Coordinate WebSocket upgrade handling with Socket.IO.

## 8. Instructions for Member 3

- Implement SQLite persistent storage.
- Implement registration and authentication.
- Implement private message history.
- Implement group creation and group messaging.
- Coordinate message persistence with Member 2.
- Store messages before acknowledging successful receipt.
- Provide missed-message retrieval for offline synchronization.
- Ensure authenticated identity and recipient authorization.

## 9. Instructions for Member 4

- Implement the final mobile-friendly frontend.
- Replace the temporary index.html with the final interface.
- Connect the frontend to the final messaging protocols.
- Implement private and group chat interfaces.
- Retrieve server statistics from /api/metrics.
- Coordinate authentication with Member 3.
- Use relative URLs so the application works on mobile devices.

Monitoring fields:

- activeConnections
- totalConnections
- messagesReceived
- messagesForwarded
- messagesPerSecond
- disconnections
- errors
- duplicateMessages
- uptimeSeconds
- connectedClients

## 10. Automated Testing

Run the following commands separately:

node tests/connections.test.js

node tests/messageRouter.test.js

node tests/metrics.test.js

## 11. Current Limitations

- The test socket is for development only.
- Temporary usernames are not authenticated.
- Messages are not yet stored permanently.
- Offline synchronization is not yet implemented.
- Duplicate prevention is not yet implemented.
- The final two protocols require integration.
- The metrics endpoint requires final access protection.
- Group messaging must be integrated with the statistics.
- Final four-phone testing remains pending.

## 12. Remaining Team Activities

- Confirm protocol choices with the TA.
- Integrate all four members' components.
- Perform final four-phone testing.
- Conduct performance experiments.
- Prepare the three-page design report.
- Rehearse the live demonstration.
- Prepare for the individual oral defense.

Member 1's standalone backend implementation is ready
for integration, subject to successful testing.

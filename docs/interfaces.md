
# Networks Chat - Shared Project Interfaces

## 1. Technology Stack

- Backend: Node.js and Express
- Protocol 1: Socket.IO
- Protocol 2: Custom messaging protocol over WebSocket
- Database: SQLite
- Frontend: HTML, CSS and JavaScript
- Server port: 3000
- Server host: 0.0.0.0

Protocol choices are subject to TA confirmation.

## 2. Team Responsibilities

### Member 1 - Backend and Networking
- Server initialization
- Connection management
- Private message routing
- Graceful disconnection
- Server monitoring statistics

### Member 2 - Protocols and Reliability
- Socket.IO protocol
- Custom WebSocket protocol
- Message encoding and decoding
- Acknowledgments and retries
- Duplicate prevention
- Offline synchronization

### Member 3 - Database and Additional Features
- SQLite database
- User registration and authentication
- Persistent message history
- Group creation and group messaging

### Member 4 - Frontend and Dashboard
- Registration and login interface
- Private and group chat interface
- Protocol selection
- Mobile responsive design
- Server monitoring dashboard

## 3. Common Internal Message Format

All components must use the following message fields:

{
  "id": "unique-message-id",
  "senderId": "user-1",
  "recipientId": "user-2",
  "recipientType": "user",
  "content": "Hello!",
  "timestamp": "2026-12-03T18:00:00Z"
}

Rules:
- Every message must have a unique ID.
- All user IDs must be strings.
- recipientType must be either user or group.
- Timestamps must use UTC ISO 8601 format.
- The server must verify the sender's identity.
- Retries must reuse the original message ID.
- Messages must be stored before successful acknowledgment.

## 4. Shared Messaging Operations

- CONNECT: Establish an authenticated connection.
- MESSAGE: Send a message.
- ACK: Acknowledge successful message processing.
- SYNC: Retrieve missed messages.
- ERROR: Report invalid requests.
- PRESENCE: Communicate online or offline status.

Each protocol may encode these operations differently,
but both must support equivalent messaging behavior.

## 5. Proposed HTTP Endpoints

- GET /api/health
- GET /api/metrics
- POST /api/auth/register
- POST /api/auth/login
- GET /api/users
- GET /api/messages
- POST /api/groups
- GET /api/groups

Protected endpoints must require authentication.

## 6. Proposed Protocol Endpoints

- Socket.IO: /socket.io
- Custom WebSocket: /ws

Both protocols must share the same backend services
and database.

## 7. Proposed Monitoring Metrics

- Active connections
- Total connections established
- Total messages received
- Total messages forwarded
- Messages per second
- Disconnection count
- Error count
- Duplicate messages detected

## 8. GitHub Branches

- main: Shared stable application
- feature/backend: Member 1
- feature/protocols: Member 2
- feature/database: Member 3
- feature/frontend: Member 4

## 9. Collaboration Rules

- Each member works on their own feature branch.
- Each member commits using their own GitHub identity.
- Do not commit node_modules or credentials.
- Review changes before merging into main.
- Test components continuously during integration.
- Discuss changes to shared interfaces with the team.

# networks-chat
CSEN 503 - Real-Time Client-Server Messaging System


**Tested on:** Node.js v26.14.0, npm 11.21.3, Windows 11 (fresh `npm ci`, all tests passing).
Also checked on Node.js v22 with npm 10 (Linux).

## How to install and run

### Requirements
- **Node.js 22 or newer** (we tested with v26) — check with `node -v`
- **npm** (comes with Node.js)
- No Visual Studio / C++ build tools needed

### 1. Install
```bash
npm ci
```
The project's `.npmrc` file (`ignore-scripts=true`) makes npm skip package install scripts,
so `better-sqlite3` uses its ready-made binary instead of compiling.

> **Windows PowerShell:** if `npm` is blocked by the script policy, use `npm.cmd` instead
> (`npm.cmd ci`, `npm.cmd test`, `npm.cmd start`).

### 2. Run the tests
```bash
npm test
```
Expected last line: `ALL TESTS PASSED`. The tests use their own database file
(`tests/test_messaging_system.db`), so real users and messages are never touched.

### 3. Start the server
```bash
npm start
```
Then open http://localhost:3000. Stop the server with `Ctrl+C`.

### 4. Open it from a phone
1. Connect the phone and the laptop to the **same Wi-Fi**.
2. On the laptop, find its IP address: `ipconfig` (Windows) → **IPv4 Address**, e.g. `192.168.1.20`.
3. On the phone, open `http://<that-IP>:3000`, e.g. `http://192.168.1.20:3000`.
4. If Windows Firewall asks, **allow Node.js on private networks**.

### Database
- Data is stored in `src/database/messaging_system.db` (created automatically on first start, not on GitHub).
- `npm run db:reset` deletes **all** users and messages. Never run it after real accounts exist.


## Project Overview

A real-time client-server messaging system developed for CSEN 503.
The system supports communication between multiple devices over a local
network using a centralized Node.js and Express server.

## Main Features

- User registration and authentication with salted password hashing.
- Real-time private messaging.
- Group chat with persistent message history.
- Two selectable communication protocols.
- Cross-protocol communication.
- Automatic reconnection and offline message synchronization.
- Message acknowledgments and retransmission.
- Duplicate message prevention.
- Online and offline presence indicators.
- Multiple simultaneous client connections.
- Persistent SQLite database storage.
- Mobile-friendly chat interface.
- Live server monitoring dashboard.

## Network Architecture

The system follows a centralized client-server architecture.

- Application layer: HTTP, Socket.IO and Custom WebSocket.
- Transport layer: TCP.
- Network layer: IPv4.
- Link layer: Local Wi-Fi network.
- Server: Node.js and Express, listening on 0.0.0.0:3000.
- Database: SQLite using better-sqlite3.

Both communication protocols share the same connection manager,
message router and persistent database, allowing clients using
different protocols to communicate with each other.

## Communication Protocols

| Feature | Socket.IO | Custom WebSocket |
| --- | --- | --- |
| Message format | Named events | JSON frames |
| Serialization | Library-managed | JSON.stringify / JSON.parse |
| Reconnection | Built-in | Custom exponential backoff |
| Acknowledgments | Events and callbacks | Custom ACK frames |
| Offline synchronization | Supported | Supported |
| Retransmission | Application-managed | Application-managed |
| Duplicate prevention | Supported | Supported |

Messages are assigned unique client-generated IDs.
The server stores accepted messages before acknowledging them.
Retries reuse the same message ID to prevent duplicate storage.
Sequence numbers enable offline message synchronization.

## Monitoring Dashboard

After starting the server, open:

http://localhost:3000/monitoring.html

The dashboard automatically displays:

- Active and total connections.
- Connected client information.
- Messages received and forwarded.
- Messages per second.
- Total disconnections.
- Errors and duplicate messages.
- Average delivery acknowledgment time.

Raw monitoring statistics are available at:

http://localhost:3000/api/metrics

## Repository Structure

- `src/` - Backend server and application logic.
  - `server.js` - Server initialization and HTTP endpoints.
  - `connections.js` - Shared connection management.
  - `messageRouter.js` - Message routing across protocols.
  - `metrics.js` - Server monitoring statistics.
  - `protocols/` - Socket.IO and Custom WebSocket implementations.
  - `reliability/` - Reliable message storage and synchronization.
  - `database/` - SQLite initialization and schema.
  - `services/` - Authentication, messaging and group operations.
- `public/` - Frontend HTML, CSS and JavaScript.
  - `js/` - Authentication, chat, reliable clients and monitoring.
  - `css/` - Interface styling.
- `tests/` - Automated tests and performance benchmarks.
- `evaluation/` - Protocol benchmark scripts and results.
- `docs/` - Technical documentation and integration guides.
- `Report.pdf` - Final three-page design report.
- `package.json` - Dependencies and execution commands.

## Testing and Performance Evaluation

Backend tests:

```bash
npm run test:backend
```

End-to-end testing:

```bash
node tests/checkRubricEndToEnd.js
```

Scalability benchmark:

```bash
node tests/benchmarkScalability.js
```

Protocol benchmark:

```bash
node evaluation/protocolBench.js
```

Database benchmark:

```bash
node tests/benchmarkDatabase.js
```

Stop the running server before executing tests or benchmarks
that start their own server.

Performance evaluation covers connection scalability, response
latency, throughput, message overhead and indexed database queries.
Detailed results and methodology are provided in the final report.

## Known Limitations

- The application is designed for local-network demonstration.
- Production deployment would require HTTPS/WSS and stronger
  session security.
- Offline synchronization requires previously accepted messages
  to remain available in persistent storage.
- Performance measurements depend on hardware, network conditions
  and client workload.

## Final Design Report

[View the Final Design Report](Report.pdf)

## Course Information

- Course: CSEN 503 - Computer Networks
- Institution: German University in Cairo
- Semester: Winter 2026

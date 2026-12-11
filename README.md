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
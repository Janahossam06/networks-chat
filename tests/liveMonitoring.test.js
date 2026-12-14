
const assert = require("node:assert/strict");
const { io } = require("socket.io-client");
const WebSocket = require("ws");

const BASE = "http://localhost:3000";
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function post(path, body) {
    const response = await fetch(BASE + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(JSON.stringify(data));
    }

    return data;
}

async function metrics() {
    const response = await fetch(BASE + "/api/metrics");
    return response.json();
}

async function check(expected, label) {
    for (let i = 0; i < 30; i++) {
        const data = await metrics();

        if (data.activeConnections === expected &&
            data.connectedClients.length === expected) {
            console.log("PASS:", label);
            console.log(data.connectedClients);
            return data;
        }

        await sleep(100);
    }

    throw new Error("Incorrect active connections: " + label);
}

async function main() {
    let socket;
    let ws;
    let secondSocket;

    try {
        const baseline = await metrics();
        const initial = baseline.activeConnections;

        const username = "mon_" + Date.now();
        const password = "TestPassword123!";

        await post("/api/auth/register", {
            username,
            email: username + "@example.com",
            password
        });

        const login = await post("/api/auth/login", {
            identifier: username,
            password
        });

        const token = login.token;

        socket = io(BASE, {
            auth: { token, lastSeq: 0 },
            reconnection: false,
            autoConnect: false
        });

        await new Promise((resolve, reject) => {
            socket.once("connect", resolve);
            socket.once("connect_error", reject);
            socket.connect();
        });

        await check(initial + 1, "Socket.IO registered");

        ws = new WebSocket("ws://localhost:3000/ws");

        await new Promise((resolve, reject) => {
            ws.once("error", reject);

            ws.on("open", () => {
                ws.send(JSON.stringify({
                    op: "CONNECT",
                    token,
                    lastSeq: 0
                }));
            });

            ws.on("message", raw => {
                const frame = JSON.parse(raw);

                if (frame.op === "ACK" &&
                    frame.stage === "connected") {
                    resolve();
                }
            });
        });

        await check(initial + 2, "WebSocket registered");

        secondSocket = io(BASE, {
            auth: { token, lastSeq: 0 },
            reconnection: false,
            autoConnect: false
        });

        await new Promise((resolve, reject) => {
            secondSocket.once("connect", resolve);
            secondSocket.once("connect_error", reject);
            secondSocket.connect();
        });

        const connected = await check(
            initial + 3,
            "Multiple devices tracked separately"
        );

        assert.equal(
            connected.totalConnections,
            baseline.totalConnections + 3
        );

        console.log("PASS: No double counting");

        socket.disconnect();

        await check(
            initial + 2,
            "Other devices unaffected by disconnection"
        );

        secondSocket.disconnect();

        await check(initial + 1, "Second Socket.IO disconnected");

        ws.close();

        const final = await check(
            initial,
            "All test connections removed"
        );

        assert.equal(
            final.disconnections,
            baseline.disconnections + 3
        );

        console.log("PASS: Disconnection counter correct");
        console.log("\nALL LIVE MONITORING TESTS PASSED");

    } finally {
        if (socket) socket.disconnect();
        if (secondSocket) secondSocket.disconnect();
        if (ws) ws.terminate();
    }
}

const timeout = setTimeout(() => {
    console.error("TEST TIMED OUT");
    process.exit(1);
}, 20000);

main()
    .catch(error => {
        console.error("FAIL:", error.message);
        process.exitCode = 1;
    })
    .finally(() => clearTimeout(timeout));

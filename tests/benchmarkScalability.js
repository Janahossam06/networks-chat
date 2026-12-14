
const { io } = require("socket.io-client");
const WebSocket = require("ws");
const { performance } = require("node:perf_hooks");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const BASE = "http://localhost:3000";
const LEVELS = [1, 4, 10, 20, 50];
const REPETITIONS = 3;
const REQUESTS = 30;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const active = new Set();

async function post(endpoint, body) {
    const response = await fetch(BASE + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(JSON.stringify(data));
    }

    return data;
}

async function getMetrics() {
    const response = await fetch(BASE + "/api/metrics", {
        signal: AbortSignal.timeout(5000)
    });

    if (!response.ok) throw new Error("Metrics request failed");

    return response.json();
}

async function waitForCount(expected) {
    for (let i = 0; i < 50; i++) {
        const data = await getMetrics();

        if (
            data.activeConnections === expected &&
            data.connectedClients.length === expected
        ) {
            return data;
        }

        await sleep(100);
    }

    throw new Error(
        "Expected " + expected + " active connections"
    );
}

async function createAccount() {
    const username = "scale_" + Date.now();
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

    return login.token;
}

function connectSocketIO(token) {
    return new Promise((resolve, reject) => {
        const start = performance.now();

        const socket = io(BASE, {
            auth: { token, lastSeq: 0 },
            forceNew: true,
            reconnection: false,
            transports: ["websocket"],
            timeout: 10000,
            autoConnect: false
        });

        const close = () => socket.disconnect();
        active.add(close);

        socket.once("connect", () => {
            resolve({
                protocol: "Socket.IO",
                connectionMs: performance.now() - start,
                close
            });
        });

        socket.once("connect_error", reject);
        socket.connect();
    });
}

function connectWebSocket(token) {
    return new Promise((resolve, reject) => {
        const start = performance.now();
        const ws = new WebSocket("ws://localhost:3000/ws");

        const close = () => ws.terminate();
        active.add(close);

        const timer = setTimeout(() => {
            reject(new Error("WebSocket connection timeout"));
        }, 10000);

        ws.on("error", error => {
            clearTimeout(timer);
            reject(error);
        });

        ws.on("open", () => {
            ws.send(JSON.stringify({
                op: "CONNECT",
                token,
                lastSeq: 0
            }));
        });

        ws.on("message", raw => {
            const frame = JSON.parse(raw);

            if (
                frame.op === "ACK" &&
                frame.stage === "connected"
            ) {
                clearTimeout(timer);

                resolve({
                    protocol: "WebSocket",
                    connectionMs: performance.now() - start,
                    close
                });
            }
        });
    });
}

function average(values) {
    return values.reduce((sum, x) => sum + x, 0)
        / values.length;
}

function percentile(values, p) {
    const sorted = [...values].sort((a, b) => a - b);

    return sorted[
        Math.max(0, Math.ceil(sorted.length * p) - 1)
    ];
}

function round(number) {
    return Number(number.toFixed(2));
}

async function benchmark(count, token, baseline) {
    const start = performance.now();

    try {
        const clients = await Promise.all(
            Array.from({ length: count }, (_, i) =>
                i % 2 === 0
                    ? connectSocketIO(token)
                    : connectWebSocket(token)
            )
        );

        await waitForCount(baseline + count);

        const batchMs = performance.now() - start;

        // Allow the connected clients to stabilize.
        await sleep(300);

        // Warm-up requests are not included in results.
        for (let i = 0; i < 5; i++) {
            await getMetrics();
        }

        const responseTimes = [];

        for (let i = 0; i < REQUESTS; i++) {
            const requestStart = performance.now();
            const data = await getMetrics();

            responseTimes.push(
                performance.now() - requestStart
            );

            assert.equal(
                data.activeConnections,
                baseline + count
            );

            assert.equal(
                data.connectedClients.length,
                baseline + count
            );
        }

        return {
            clients: count,
            connectionTimes: clients.map(
                c => c.connectionMs
            ),
            responseTimes,
            batchMs
        };

    } finally {
        for (const close of active) close();
        active.clear();
        await waitForCount(baseline);
    }
}

async function main() {
    const initial = await getMetrics();

    if (initial.activeConnections !== 0) {
        throw new Error(
            "Disconnect other clients before benchmarking"
        );
    }

    const token = await createAccount();
    const results = [];

    console.log("\n=== SERVER SCALABILITY BENCHMARK ===");
    console.log("Node:", process.version);
    console.log("CPU:", os.cpus()[0].model);
    console.log("RAM:", round(os.totalmem() / 1024 ** 3), "GB");
    console.log("Network: localhost");
    console.log("Repetitions:", REPETITIONS);
    console.log("Requests per repetition:", REQUESTS);

    for (const count of LEVELS) {
        const trials = [];

        for (let r = 0; r < REPETITIONS; r++) {
            console.log(
                `Testing ${count} clients, trial ${r + 1}/${REPETITIONS}`
            );

            trials.push(await benchmark(count, token, 0));
        }

        const connections = trials.flatMap(
            t => t.connectionTimes
        );

        const responses = trials.flatMap(
            t => t.responseTimes
        );

        results.push({
            clients: count,
            avgConnectionMs: round(average(connections)),
            avgBatchMs: round(
                average(trials.map(t => t.batchMs))
            ),
            avgMetricsMs: round(average(responses)),
            p95MetricsMs: round(percentile(responses, 0.95)),
            successfulRequests: responses.length
        });
    }

    console.log("\n=== FINAL SCALABILITY RESULTS ===");
    console.table(results);

    const output = {
        date: new Date().toISOString(),
        environment: {
            node: process.version,
            cpu: os.cpus()[0].model,
            ramGB: round(os.totalmem() / 1024 ** 3),
            network: "localhost"
        },
        methodology: {
            protocols: "Mixed Socket.IO and Custom WebSocket",
            account: "One test account, multiple connections",
            repetitions: REPETITIONS,
            requestsPerTrial: REQUESTS
        },
        results
    };

    fs.writeFileSync(
        path.join(__dirname, "scalabilityResults.json"),
        JSON.stringify(output, null, 2)
    );

    console.log("\nResults saved to tests/scalabilityResults.json");
    console.log("ALL SCALABILITY BENCHMARKS COMPLETED");
}

main().catch(error => {
    for (const close of active) close();
    console.error("BENCHMARK FAILED:", error.message);
    process.exit(1);
});

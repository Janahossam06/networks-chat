
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

// Use an isolated database for testing.
const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "networks-api-")
);

process.env.DB_PATH = path.join(
    tempDirectory,
    "api-test.db"
);

process.env.TOKEN_SECRET =
    crypto.randomBytes(32).toString("hex");

const express = require("express");
const DbStore = require("../src/reliability/dbStore");
const createApi = require("../src/api");

const app = express();
const store = new DbStore();

app.use(express.json());
app.use("/api", createApi(store));

let base;
let server;
let passed = 0;

async function request(
    method,
    endpoint,
    body,
    token
) {

    const headers = {
        "Content-Type": "application/json"
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(
        `${base}${endpoint}`,
        {
            method,
            headers,
            body: body === undefined
                ? undefined
                : JSON.stringify(body)
        }
    );

    return {
        status: response.status,
        data: await response.json()
    };
}

async function test(name, fn) {

    await fn();

    passed++;

    console.log(`PASS: ${name}`);
}

async function run() {

    await new Promise(resolve => {

        server = app.listen(
            0,
            "127.0.0.1",
            resolve
        );
    });

    base = `http://127.0.0.1:${
        server.address().port
    }/api`;

    const password = "TestPass123";

    let aliceId;
    let bobId;
    let charlieId;

    let aliceToken;
    let charlieToken;

    let groupId;

    // TEST 1
    await test("Register three users", async () => {

        for (const name of ["alice", "bob", "charlie"]) {

            const result = await request(
                "POST",
                "/auth/register",
                {
                    username: name,
                    email: `${name}@example.com`,
                    password
                }
            );

            assert.equal(result.status, 201);
            assert.equal(result.data.success, true);

            const id = result.data.user.userId;

            if (name === "alice") aliceId = id;
            if (name === "bob") bobId = id;
            if (name === "charlie") charlieId = id;
        }
    });

    // TEST 2
    await test("Reject duplicate registration", async () => {

        const result = await request(
            "POST",
            "/auth/register",
            {
                username: "alice",
                email: "different@example.com",
                password
            }
        );

        assert.equal(result.status, 409);
        assert.equal(result.data.success, false);
    });

    // TEST 3
    await test("Login returns valid token", async () => {

        const result = await request(
            "POST",
            "/auth/login",
            {
                identifier: "alice",
                password
            }
        );

        assert.equal(result.status, 200);
        assert.ok(result.data.token);

        aliceToken = result.data.token;

        assert.equal(
            store.verifyToken(aliceToken),
            String(aliceId)
        );
    });

    // TEST 4
    await test("Reject incorrect password", async () => {

        const result = await request(
            "POST",
            "/auth/login",
            {
                identifier: "alice",
                password: "WrongPassword"
            }
        );

        assert.equal(result.status, 401);
    });

    // TEST 5
    await test("Reject missing authentication token", async () => {

        const result = await request(
            "GET",
            "/users"
        );

        assert.equal(result.status, 401);
    });

    // TEST 6
    await test("Reject invalid authentication token", async () => {

        const result = await request(
            "GET",
            "/users",
            undefined,
            "fake-token"
        );

        assert.equal(result.status, 401);
    });

    // TEST 7
    await test("Retrieve authenticated account", async () => {

        const result = await request(
            "GET",
            "/auth/me",
            undefined,
            aliceToken
        );

        assert.equal(result.status, 200);

        assert.equal(
            result.data.user.userId,
            aliceId
        );
    });

    // TEST 8
    await test("Users endpoint protects email addresses", async () => {

        const result = await request(
            "GET",
            "/users",
            undefined,
            aliceToken
        );

        assert.equal(result.status, 200);
        assert.equal(result.data.users.length, 2);

        for (const user of result.data.users) {

            assert.notEqual(user.userId, aliceId);

            assert.deepEqual(
                Object.keys(user).sort(),
                ["userId", "username"]
            );
        }
    });

    // TEST 9
    await test("Private history contains sent and received messages", async () => {

        store.saveMessage({
            id: "private-1",
            senderId: String(aliceId),
            recipientId: String(bobId),
            recipientType: "user",
            content: "Hello Bob"
        });

        store.saveMessage({
            id: "private-2",
            senderId: String(bobId),
            recipientId: String(aliceId),
            recipientType: "user",
            content: "Hello Alice"
        });

        const result = await request(
            "GET",
            `/chats/${bobId}/messages`,
            undefined,
            aliceToken
        );

        assert.equal(result.status, 200);
        assert.equal(result.data.messages.length, 2);

        assert.deepEqual(
            result.data.messages.map(m => m.content),
            ["Hello Bob", "Hello Alice"]
        );
    });

    // TEST 10
    await test("Retrieve private conversations", async () => {

        const result = await request(
            "GET",
            "/chats",
            undefined,
            aliceToken
        );

        assert.equal(result.status, 200);
        assert.equal(result.data.chats.length, 1);
    });

    // TEST 11
    await test("Reject invalid private recipient ID", async () => {

        const result = await request(
            "GET",
            "/chats/invalid/messages",
            undefined,
            aliceToken
        );

        assert.equal(result.status, 400);
    });

    // TEST 12
    await test("Create a group", async () => {

        const result = await request(
            "POST",
            "/groups",
            {
                groupName: "Test Group",
                memberIds: [bobId]
            },
            aliceToken
        );

        assert.equal(result.status, 201);

        groupId = result.data.group.groupId;

        assert.ok(groupId);
    });

    // TEST 13
    await test("Retrieve group list", async () => {

        const result = await request(
            "GET",
            "/groups",
            undefined,
            aliceToken
        );

        assert.equal(result.status, 200);
        assert.equal(result.data.groups.length, 1);
    });

    // TEST 14
    await test("Retrieve group members", async () => {

        const result = await request(
            "GET",
            `/groups/${groupId}/members`,
            undefined,
            aliceToken
        );

        assert.equal(result.status, 200);
        assert.equal(result.data.members.length, 2);
    });

    // TEST 15
    await test("Reject unauthorized group access", async () => {

        const login = await request(
            "POST",
            "/auth/login",
            {
                identifier: "charlie",
                password
            }
        );

        assert.equal(login.status, 200);

        charlieToken = login.data.token;

        const members = await request(
            "GET",
            `/groups/${groupId}/members`,
            undefined,
            charlieToken
        );

        const history = await request(
            "GET",
            `/groups/${groupId}/messages`,
            undefined,
            charlieToken
        );

        assert.equal(members.status, 403);
        assert.equal(history.status, 403);
    });

    // TEST 16
    await test("Retrieve stored group messages", async () => {

        store.saveMessage({
            id: "group-1",
            senderId: String(aliceId),
            recipientId: String(groupId),
            recipientType: "group",
            content: "Hello group"
        });

        const result = await request(
            "GET",
            `/groups/${groupId}/messages`,
            undefined,
            aliceToken
        );

        assert.equal(result.status, 200);
        assert.equal(result.data.messages.length, 1);

        assert.equal(
            result.data.messages[0].content,
            "Hello group"
        );
    });

    // TEST 17
    await test("Add a group member", async () => {

        const result = await request(
            "POST",
            `/groups/${groupId}/members`,
            {
                userId: charlieId
            },
            aliceToken
        );

        assert.equal(result.status, 201);

        const members = await request(
            "GET",
            `/groups/${groupId}/members`,
            undefined,
            aliceToken
        );

        assert.equal(members.data.members.length, 3);
    });

    // TEST 18
    await test("Remove a group member", async () => {

        const result = await request(
            "DELETE",
            `/groups/${groupId}/members/${charlieId}`,
            undefined,
            aliceToken
        );

        assert.equal(result.status, 200);

        const history = await request(
            "GET",
            `/groups/${groupId}/messages`,
            undefined,
            charlieToken
        );

        assert.equal(history.status, 403);
    });

    console.log("--------------------------------");
    console.log(`${passed}/18 API TESTS PASSED`);
    console.log("ALL API TESTS PASSED");
    console.log("--------------------------------");
}

run()
    .catch(error => {

        console.error("API TEST FAILED:", error);

        process.exitCode = 1;
    })
    .finally(async () => {

        if (server) {

            await new Promise(resolve => {
                server.close(resolve);
            });
        }

        store.db.close();

        fs.rmSync(tempDirectory, {
            recursive: true,
            force: true
        });
    });

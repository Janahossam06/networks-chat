/**
 * ============================================================================
 *  FILE: tests/benchmarkDatabase.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT DOES
 *   Measures the performance of the two additional features
 *   (registration & persistent storage, group chat) and prints tables
 *   for the "Performance evaluation" part of the report.
 *
 *   1. Password hashing: register / login / wrong password
 *   2. Group messages: our design (stored ONCE) vs one copy per member
 *   3. Chat history load: with indexes vs without indexes
 *   4. Offline sync: time to catch up vs number of missed messages
 *
 *  SAFE
 *   Uses the separate test database (tests/test_messaging_system.db).
 *   The real messaging_system.db is never touched.
 *   Not part of npm test. Run it yourself:  node tests/benchmarkDatabase.js
 *   Takes about 1 minute.
 * ============================================================================
 */

// Use a separate test database, so the real messaging_system.db is never touched
require('./useTestDatabase');

const os = require('os');
const db = require('../src/database/database');
const { registerUser, loginUser } = require('../src/auth/authService');
const {
    savePrivateMessage, getConversation, getMessagesSince,
} = require('../src/services/messageService');
const { createGroup, saveGroupMessage, getGroupMessages } = require('../src/services/groupService');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Run fn `runs` times and return the MEDIAN time in milliseconds.
// The median ignores one-off slow runs (e.g. the computer doing something else).
async function timeIt(fn, runs) {
    const times = [];
    for (let i = 0; i < runs; i++) {
        const start = process.hrtime.bigint();
        await fn(i);
        times.push(Number(process.hrtime.bigint() - start) / 1e6);
    }
    times.sort((a, b) => a - b);
    return times[Math.floor(times.length / 2)];
}

const ms = (value) => `${value.toFixed(3)} ms`;

function printTable(title, rows) {
    console.log(`\n${title}`);
    console.table(rows);
}

// Insert many private messages quickly (one transaction) to build test data
const bulkPrivate = db.transaction((senderA, senderB, count, offset) => {
    for (let i = 0; i < count; i++) {
        const from = i % 2 === 0 ? senderA : senderB;
        const to = from === senderA ? senderB : senderA;
        savePrivateMessage({ senderId: from, receiverId: to, content: `msg ${offset + i}` });
    }
});

// The same SQL as getConversation / getMessagesSince, but with "NOT INDEXED",
// which forbids SQLite from using any index -> shows what the indexes save us.
const conversationNoIndexStmt = db.prepare(`
    SELECT * FROM messages NOT INDEXED
    WHERE group_id IS NULL
      AND ((sender_id = @a AND receiver_id = @b) OR (sender_id = @b AND receiver_id = @a))
    ORDER BY message_id ASC
`);
const conversationIndexedStmt = db.prepare(`
    SELECT * FROM messages
    WHERE group_id IS NULL
      AND ((sender_id = @a AND receiver_id = @b) OR (sender_id = @b AND receiver_id = @a))
    ORDER BY message_id ASC
`);

// ---------------------------------------------------------------------------
// Benchmarks
// ---------------------------------------------------------------------------

async function run() {
    const started = Date.now();
    console.log('DATABASE BENCHMARK (Member 3 - additional features)');
    console.log(`Node ${process.version}, ${os.platform()} ${os.arch()}, CPU: ${os.cpus()[0].model}`);
    console.log('Every time below is the MEDIAN of several runs.');

    // ---------- Users ----------
    const users = [];
    for (let i = 0; i < 60; i++) {
        const r = await registerUser(`bench_user_${i}`, `bench${i}@test.com`, 'benchPass123');
        users.push(r.user.userId);
    }
    const [alice, bob] = users;

    // ===== 1. Password hashing =====
    let n = 0;
    const registerMs = await timeIt(() => registerUser(`bench_new_${n++}`, `new${n}@test.com`, 'benchPass123'), 15);
    const loginOkMs = await timeIt(() => loginUser('bench_user_0', 'benchPass123'), 15);
    const loginBadMs = await timeIt(() => loginUser('bench_user_0', 'wrongPassword'), 15);
    const loginUnknownMs = await timeIt(() => loginUser('no_such_user', 'benchPass123'), 15);
    printTable('1. PASSWORD HASHING (scrypt, random salt per user)', [
        { action: 'Register (hash new password)', time: ms(registerMs) },
        { action: 'Login, correct password', time: ms(loginOkMs) },
        { action: 'Login, wrong password', time: ms(loginBadMs) },
        { action: 'Login, unknown user', time: ms(loginUnknownMs) },
    ]);
    console.log('-> Hashing is deliberately slow: an attacker who steals the database can only test');
    console.log(`   about ${Math.round(1000 / loginOkMs)} passwords per second per CPU core instead of millions.`);

    // ===== 2. Group messages: stored once vs one copy per member =====
    // Both designs are measured the same way: one transaction (= one save to disk) per message.
    //   our design      -> 1 row in messages, whatever the group size
    //   copy per member -> 1 row per member (the alternative design we did NOT choose)
    db.exec(`CREATE TABLE IF NOT EXISTS bench_copy_per_member (
        member_id INTEGER, sender_id INTEGER, group_id INTEGER, content TEXT)`);
    const insertOnce = db.prepare('INSERT INTO messages (sender_id, group_id, content) VALUES (?, ?, ?)');
    const insertCopy = db.prepare('INSERT INTO bench_copy_per_member VALUES (?, ?, ?, ?)');

    const groupRows = [];
    for (const size of [3, 10, 50]) {
        const group = createGroup({ creatorId: alice, groupName: `Bench ${size}`, memberIds: users.slice(1, size) });
        const groupId = group.group.groupId;
        const members = users.slice(0, size);

        const saveOnce = db.transaction((i) => insertOnce.run(alice, groupId, `group ${i}`));
        const saveCopies = db.transaction((i) => {
            for (const m of members) insertCopy.run(m, alice, groupId, `group ${i}`);
        });
        const onceMs = await timeIt((i) => saveOnce(i), 300);
        const copiesMs = await timeIt((i) => saveCopies(i), 300);
        // The real function, including validation, membership check and reading the row back
        const serviceMs = await timeIt((i) => saveGroupMessage({ senderId: alice, groupId, content: `svc ${i}` }), 300);

        groupRows.push({
            'group size': size,
            'stored once: rows': 1,
            'stored once: time': ms(onceMs),
            'copy per member: rows': size,
            'copy per member: time': ms(copiesMs),
            'saveGroupMessage() total': ms(serviceMs),
        });
    }
    const privateMs = await timeIt((i) => savePrivateMessage({ senderId: alice, receiverId: bob, content: `private ${i}` }), 300);
    printTable('2. SAVING ONE GROUP MESSAGE: stored ONCE (our design) vs one copy per member', groupRows);
    console.log(`   For comparison, savePrivateMessage() total: ${ms(privateMs)}`);
    console.log('-> Most of the time is the save to disk itself, so both designs take a similar time here.');
    console.log('   The difference is storage: our design keeps 1 row per group message, copy-per-member');
    console.log('   keeps one row per member (50x more for a 50-member group), and editing/deleting a');
    console.log('   message would mean changing every copy. Members are found through group_members.');
    db.exec('DROP TABLE bench_copy_per_member');

    // ===== 3. Chat history: with vs without indexes =====
    // Background: 50,000 messages between OTHER users, so the table is realistically big.
    const bulkOthers = db.transaction(() => {
        for (let i = 0; i < 50000; i++) {
            const from = users[2 + (i % 58)];
            const to = users[2 + ((i + 7) % 58)];
            savePrivateMessage({ senderId: from, receiverId: to, content: `noise ${i}` });
        }
    });
    bulkOthers();

    // Conversation between two fresh users, grown to 100 -> 1,000 -> 10,000 messages
    const c1 = (await registerUser('bench_chat_a', 'chat_a@test.com', 'benchPass123')).user.userId;
    const c2 = (await registerUser('bench_chat_b', 'chat_b@test.com', 'benchPass123')).user.userId;
    const historyRows = [];
    let inChat = 0;
    for (const size of [100, 1000, 10000]) {
        bulkPrivate(c1, c2, size - inChat, inChat);
        inChat = size;
        const total = db.prepare('SELECT COUNT(*) AS n FROM messages').get().n;

        const withIdx = await timeIt(() => conversationIndexedStmt.all({ a: c1, b: c2 }), 15);
        const noIdx = await timeIt(() => conversationNoIndexStmt.all({ a: c1, b: c2 }), 15);
        const page = await timeIt(() => getConversation(c1, c2, { limit: 50 }), 15);
        const full = await timeIt(() => getConversation(c1, c2), 15);

        historyRows.push({
            'messages in chat': size,
            'messages in table': total,
            'with indexes': ms(withIdx),
            'without indexes': ms(noIdx),
            'speed-up': `${(noIdx / withIdx).toFixed(1)}x`,
            'getConversation (all)': ms(full),
            'getConversation (last 50)': ms(page),
        });
    }
    printTable('3. LOADING A CHAT HISTORY: with vs without indexes', historyRows);
    console.log('-> Without indexes SQLite reads the WHOLE table (all users\' messages) for every chat it opens.');
    console.log('   With indexes it reads only that chat. For a 10,000-message chat both are similar, because');
    console.log('   copying 10,000 rows to JavaScript is the slow part -> that is why history is loaded in pages.');

    // Group history for comparison
    const bigGroup = createGroup({ creatorId: c1, groupName: 'Bench history', memberIds: [c2] }).group.groupId;
    const bulkGroup = db.transaction((count) => {
        for (let i = 0; i < count; i++) saveGroupMessage({ senderId: i % 2 ? c1 : c2, groupId: bigGroup, content: `g ${i}` });
    });
    bulkGroup(10000);
    const groupFull = await timeIt(() => getGroupMessages(c1, bigGroup), 15);
    const groupPage = await timeIt(() => getGroupMessages(c1, bigGroup, { limit: 50 }), 15);
    printTable('   Group history with 10,000 messages', [
        { 'getGroupMessages (all)': ms(groupFull), 'getGroupMessages (last 50)': ms(groupPage) },
    ]);

    // ===== 4. Offline sync =====
    // A phone was offline; when it reconnects it asks for everything after its last message ID.
    const syncRows = [];
    const lastId = db.prepare('SELECT MAX(message_id) AS id FROM messages').get().id;
    let missed = 0;
    for (const size of [10, 100, 1000, 10000]) {
        bulkPrivate(c2, c1, size - missed, 100000 + missed); // c1 receives while "offline"
        missed = size;
        let count = 0;
        const syncMs = await timeIt(() => { count = getMessagesSince(c1, lastId).length; }, 15);
        syncRows.push({
            'missed messages': size,
            'returned by getMessagesSince': count,
            time: ms(syncMs),
            'per message': `${((syncMs * 1000) / size).toFixed(2)} µs`,
        });
    }
    printTable('4. OFFLINE SYNC: catching up after being offline', syncRows);
    console.log('-> Each missed message is returned exactly once, oldest first (by message_id).');

    const total = db.prepare('SELECT COUNT(*) AS n FROM messages').get().n;
    console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)} s (${total} messages in the test database).`);
}

run().catch((err) => {
    console.error('BENCHMARK FAILED:', err);
    process.exit(1);
});
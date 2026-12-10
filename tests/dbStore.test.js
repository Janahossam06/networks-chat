// tests/dbStore.test.js
// Proves DbStore follows the same contract as MemoryStore.
// Uses a temporary in-memory database, so messaging_system.db is not touched.

const assert = require('node:assert');
const Database = require('better-sqlite3');
const { createTables } = require('../src/database/schema');
const DbStore = require('../src/reliability/dbStore');

const db = new Database(':memory:');
createTables(db);

const addUser = db.prepare("INSERT INTO users (username, email, password_hash) VALUES (?, ?, 'x')");
const alice = String(addUser.run('alice', 'a@x.com').lastInsertRowid);
const bob = String(addUser.run('bob', 'b@x.com').lastInsertRowid);
const carol = String(addUser.run('carol', 'c@x.com').lastInsertRowid);
const dave = String(addUser.run('dave', 'd@x.com').lastInsertRowid);

const groupId = db.prepare("INSERT INTO chat_groups (group_name, creator_id) VALUES ('team', ?)").run(alice).lastInsertRowid;
const addMember = db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)');
[alice, bob, carol].forEach((u) => addMember.run(groupId, Number(u)));

const store = new DbStore(db);
const mk = (id, from, to, type = 'user') => ({
  id, senderId: from, recipientId: to, recipientType: type,
  content: 'hi ' + id, timestamp: new Date().toISOString(),
});

// 1. tokens
const token = store.issueToken(alice);
assert.strictEqual(store.verifyToken(token), alice);
assert.strictEqual(store.verifyToken(token + 'x'), null);
assert.strictEqual(store.verifyToken('999.abc'), null);
console.log('PASS 1 tokens: valid accepted, tampered rejected');

// 2. save + duplicate
const r1 = store.saveMessage(mk('m1', alice, bob));
assert.strictEqual(r1.duplicate, false);
assert.ok(r1.stored.seq > 0);
const r2 = store.saveMessage(mk('m1', alice, bob));
assert.strictEqual(r2.duplicate, true);
assert.strictEqual(r2.stored.seq, r1.stored.seq);
assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM messages').get().n, 1);
console.log('PASS 2 duplicate: same id stored once, same seq returned');

// 3. sync by seq
assert.strictEqual(store.getMessagesSince(bob, 0).length, 1);
assert.strictEqual(store.getMessagesSince(bob, r1.stored.seq).length, 0);
assert.strictEqual(store.getMessagesSince(alice, 0).length, 0); // sender doesn't get own
assert.strictEqual(store.getMessagesSince(dave, 0).length, 0);  // stranger gets nothing
console.log('PASS 3 sync: only the recipient gets it, and only above lastSeq');

// 4. group messages
store.saveMessage(mk('g1', alice, String(groupId), 'group'));
assert.deepStrictEqual(store.getGroupMembers(groupId).sort(), [alice, bob, carol].sort());
assert.ok(store.getMessagesSince(carol, 0).some((m) => m.id === 'g1' && m.recipientType === 'group'));
assert.ok(!store.getMessagesSince(dave, 0).some((m) => m.id === 'g1'));
console.log('PASS 4 groups: members get it, non-members do not');

// 5. non-member cannot post to the group
assert.throws(() => store.saveMessage(mk('g2', dave, String(groupId), 'group')), /not a member/);
console.log('PASS 5 group safety: non-member rejected');

// 6. delivered status
const d = store.markDelivered('m1');
assert.strictEqual(d.senderId, alice);
assert.strictEqual(d.status, 'delivered');
assert.strictEqual(store.markDelivered('nope'), null);
console.log('PASS 6 delivery: sender id returned, status delivered');

console.log('\nDBSTORE TESTS PASSED');
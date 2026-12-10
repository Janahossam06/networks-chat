const assert = require('node:assert');
const MemoryStore = require('../src/reliability/memoryStore');
const { createMessage } = require('../src/protocols/message');

const store = new MemoryStore();
const m = createMessage({ senderId: 'alice', recipientId: 'bob', content: 'hi' });

const first = store.saveMessage(m);
const second = store.saveMessage(m); // same id again, like a retry

assert.strictEqual(first.duplicate, false);
assert.strictEqual(second.duplicate, true);
assert.strictEqual(first.stored.seq, 1);
assert.strictEqual(store.getMessagesSince('bob', 0).length, 1);   // bob missed it
assert.strictEqual(store.getMessagesSince('bob', 1).length, 0);   // bob already has it
assert.strictEqual(store.getMessagesSince('alice', 0).length, 0); // alice sent it, didn't receive it

console.log('memoryStore OK');
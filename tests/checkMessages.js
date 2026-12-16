/**
 * ============================================================================
 *  FILE: tests/checkMessages.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT TESTS
 *   Saving private messages, duplicates, invalid input, special characters,
 *   conversation history, chat list, offline sync, and that messages
 *   survive a server restart (read back by a separate Node process).
 *
 *  RUBRIC LINKS
 *   Registration & persistent storage - checks 2 (second device) and 3 (restart)
 *   Core: no loss, no duplication, instant sync, encapsulation, distinct chats
 *
 *  RUN:  node tests/checkMessages.js
 *  Each run creates 3 new test users with unique names.
 * ============================================================================
 */
// Use a separate test database, so the real messaging_system.db is never touched
require('./useTestDatabase');
const path = require('path');
const { execFileSync } = require('child_process');
const { registerUser } = require('../src/auth/authService');
const {
    savePrivateMessage, getConversation, getUserChats, getMessagesSince,
} = require('../src/services/messageService');

let passed = 0;
let failed = 0;

function check(description, condition) {
    if (condition) { passed++; console.log('PASS -', description); }
    else { failed++; console.log('FAIL -', description); }
}

async function makeUser(name) {
    const result = await registerUser(name, `${name}@example.com`, 'secret123');
    if (!result.success) throw new Error(`Could not create ${name}: ${result.message}`);
    return result.user.userId;
}

async function run() {
    const id = Date.now().toString().slice(-6);
    const alice = await makeUser(`alice_${id}`);
    const bob = await makeUser(`bob_${id}`);
    const carol = await makeUser(`carol_${id}`);
    console.log(`Test users: alice=${alice}, bob=${bob}, carol=${carol}\n`);

    // ---------- Saving ----------
    const first = savePrivateMessage({ senderId: alice, receiverId: bob, content: 'Hi Bob', clientMessageId: `m1_${id}` });
    check('Save a valid private message', first.success && !first.duplicate && first.message.type === 'private');
    check('Saved message has a server messageId', Number.isInteger(first.message.messageId));

    // ---------- Duplicates ----------
    const resend = savePrivateMessage({ senderId: alice, receiverId: bob, content: 'Hi Bob', clientMessageId: `m1_${id}` });
    check('Resend with same clientMessageId is NOT saved again',
        resend.success && resend.duplicate === true && resend.message.messageId === first.message.messageId);

    // ---------- Invalid input ----------
    check('Empty message rejected',
        savePrivateMessage({ senderId: alice, receiverId: bob, content: '   ' }).error === 'EMPTY_MESSAGE');
    check('Message to yourself rejected',
        savePrivateMessage({ senderId: alice, receiverId: alice, content: 'me' }).error === 'CANNOT_MESSAGE_SELF');
    check('Message to unknown user rejected',
        savePrivateMessage({ senderId: alice, receiverId: 999999999, content: 'x' }).error === 'USER_NOT_FOUND');
    check('Invalid IDs rejected',
        savePrivateMessage({ senderId: 'abc', receiverId: bob, content: 'x' }).error === 'INVALID_INPUT');
    check('Too long message rejected',
        savePrivateMessage({ senderId: alice, receiverId: bob, content: 'a'.repeat(5001) }).error === 'MESSAGE_TOO_LONG');

    // ---------- Encapsulation: the rubric's special characters ----------
    const special = 'مرحبا "quotes" \'single\' {braces} [x] | pipe \\ backslash \\n \\t typed\nsecond line\tTAB';
    const sp = savePrivateMessage({ senderId: bob, receiverId: alice, content: special, clientMessageId: `sp_${id}` });
    const stored = getConversation(alice, bob).find((m) => m.messageId === sp.message.messageId);
    check('Special characters (Arabic, quotes, \\, \\n, |, {}) stored exactly', stored && stored.content === special);

    // ---------- Numbered messages: no gaps, no repeats, correct order ----------
    for (let n = 1; n <= 20; n++) {
        savePrivateMessage({ senderId: n % 2 ? alice : bob, receiverId: n % 2 ? bob : alice,
            content: `#${n}`, clientMessageId: `num_${id}_${n}` });
    }
    const numbers = getConversation(alice, bob).filter((m) => m.content.startsWith('#')).map((m) => m.content);
    check('20 numbered messages: no gaps, no repeats, in order',
        numbers.length === 20 && numbers.every((text, i) => text === `#${i + 1}`));

    // ---------- Distinct chats ----------
    savePrivateMessage({ senderId: alice, receiverId: carol, content: 'Hi Carol', clientMessageId: `c1_${id}` });
    const aliceBob = getConversation(alice, bob);
    check('Alice-Bob chat does not contain the Alice-Carol message',
        !aliceBob.some((m) => m.content === 'Hi Carol'));
    check('Conversation is the same from both sides',
        getConversation(bob, alice).length === aliceBob.length);
    check('Carol and Bob have no conversation', getConversation(carol, bob).length === 0);

    // ---------- Paging ----------
    const lastFive = getConversation(alice, bob, { limit: 5 });
    check('limit: 5 returns the newest 5, oldest first',
        lastFive.length === 5 && lastFive[4].messageId === aliceBob[aliceBob.length - 1].messageId);
    const older = getConversation(alice, bob, { limit: 5, beforeMessageId: lastFive[0].messageId });
    check('beforeMessageId loads the 5 messages before that',
        older.length === 5 && older[4].messageId < lastFive[0].messageId);

    // ---------- Chat list (second device) ----------
    const chats = getUserChats(alice);
    check('Chat list has Bob and Carol', chats.length === 2
        && chats.some((c) => c.partnerId === bob) && chats.some((c) => c.partnerId === carol));
    check('Newest chat first (Carol)', chats[0].partnerId === carol && chats[0].lastMessage.content === 'Hi Carol');

    // ---------- Offline sync ----------
    const bobLastSeen = aliceBob[aliceBob.length - 1].messageId;      // Bob goes offline here
    savePrivateMessage({ senderId: alice, receiverId: bob, content: 'offline 1', clientMessageId: `o1_${id}` });
    savePrivateMessage({ senderId: alice, receiverId: bob, content: 'offline 2', clientMessageId: `o2_${id}` });
    savePrivateMessage({ senderId: alice, receiverId: bob, content: 'offline 3', clientMessageId: `o3_${id}` });
    savePrivateMessage({ senderId: alice, receiverId: carol, content: 'not for Bob', clientMessageId: `o4_${id}` });
    const missed = getMessagesSince(bob, bobLastSeen);
    check('Bob gets exactly the 3 missed messages, in order',
        missed.length === 3 && missed.map((m) => m.content).join(',') === 'offline 1,offline 2,offline 3');
    check('getMessagesSince(user, 0) returns full history', getMessagesSince(bob, 0).length === aliceBob.length + 3);

    // ---------- Persistence across a restart ----------
    // A brand-new Node process opens the database file and looks for the message.
    const dbModule = path.join(__dirname, '..', 'src', 'database', 'database.js');
    const script = `const db = require(${JSON.stringify(dbModule)});
        const row = db.prepare('SELECT content FROM messages WHERE message_id = ?').get(${first.message.messageId});
        process.stdout.write(row ? row.content : 'MISSING');`;
    const fromNewProcess = execFileSync(process.execPath, ['-e', script]).toString();
    check('Message is still there in a NEW process (survives restart)', fromNewProcess === 'Hi Bob');

    console.log(`\n${passed} passed, ${failed} failed`);
}

run().catch((err) => {
    console.error('Unexpected error:', err);
    process.exit(1);
});
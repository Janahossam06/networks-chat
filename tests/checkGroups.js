/**
 * ============================================================================
 *  FILE: tests/checkGroups.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT TESTS
 *   Creating groups, adding/removing members, permissions, group messages,
 *   duplicates, group history, offline sync for group members, and that
 *   group messages never appear in one-to-one chats.
 *
 *  RUBRIC LINKS
 *   Group chat - check 1 (3+ members, everyone gets it)
 *              - check 2 (offline member gets missed messages exactly once)
 *              - check 3 (group messages never in one-to-one chats)
 *
 *  RUN:  node tests/checkGroups.js
 *  Each run creates 4 new test users with unique names.
 * ============================================================================
 */
// Use a separate test database, so the real messaging_system.db is never touched
require('./useTestDatabase');
const { registerUser } = require('../src/auth/authService');
const { savePrivateMessage, getConversation, getMessagesSince } = require('../src/services/messageService');
const {
    createGroup, addGroupMember, removeGroupMember, getGroup, getGroupMembers,
    getGroupMemberIds, isGroupMember, getUserGroups, saveGroupMessage, getGroupMessages,
} = require('../src/services/groupService');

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
    const alice = await makeUser(`ga_${id}`);
    const bob = await makeUser(`gb_${id}`);
    const carol = await makeUser(`gc_${id}`);
    const dave = await makeUser(`gd_${id}`);
    console.log(`Test users: alice=${alice}, bob=${bob}, carol=${carol}, dave=${dave}\n`);

    // ---------- Create ----------
    const created = createGroup({ creatorId: alice, groupName: '  Study Group  ', memberIds: [bob, carol, bob] });
    check('Create a group with 3 members', created.success && created.group.members.length === 3);
    const groupId = created.group.groupId;
    check('Creator is a member and name is trimmed',
        isGroupMember(groupId, alice) && created.group.groupName === 'Study Group');
    check('Repeated member ID is only added once', getGroupMemberIds(groupId).length === 3);

    check('Empty group name rejected',
        createGroup({ creatorId: alice, groupName: '   ' }).error === 'INVALID_GROUP_NAME');
    check('Unknown member rejected (and nothing saved)',
        createGroup({ creatorId: alice, groupName: 'Bad', memberIds: [999999999] }).error === 'USER_NOT_FOUND');

    // ---------- Members ----------
    check('Non-member cannot add people',
        addGroupMember({ groupId, userId: dave, requestedBy: dave }).error === 'NOT_A_MEMBER');
    const added = addGroupMember({ groupId, userId: dave, requestedBy: bob });
    check('A member can add a new member', added.success && added.member.userId === dave);
    check('Adding the same member twice rejected',
        addGroupMember({ groupId, userId: dave, requestedBy: alice }).error === 'ALREADY_MEMBER');
    check('getGroupMembers returns usernames',
        getGroupMembers(groupId).some((m) => m.username === `gd_${id}`));

    check('A member cannot remove someone else',
        removeGroupMember({ groupId, userId: carol, requestedBy: bob }).error === 'PERMISSION_DENIED');
    check('Creator cannot be removed',
        removeGroupMember({ groupId, userId: alice, requestedBy: alice }).error === 'CREATOR_CANNOT_LEAVE');
    check('A member can leave by themselves',
        removeGroupMember({ groupId, userId: dave, requestedBy: dave }).success && !isGroupMember(groupId, dave));
    addGroupMember({ groupId, userId: dave, requestedBy: alice });
    check('Creator can remove a member',
        removeGroupMember({ groupId, userId: dave, requestedBy: alice }).success && !isGroupMember(groupId, dave));

    // ---------- Group messages (rubric check 1) ----------
    const g1 = saveGroupMessage({ senderId: alice, groupId, content: 'Hello group', clientMessageId: `g1_${id}` });
    check('Member can send a group message', g1.success && g1.message.type === 'group' && g1.message.groupId === groupId);
    check('Recipients list = every member (for delivery)',
        getGroupMemberIds(groupId).sort().join() === [alice, bob, carol].sort().join());
    check('Non-member cannot send',
        saveGroupMessage({ senderId: dave, groupId, content: 'hi' }).error === 'NOT_A_MEMBER');
    const again = saveGroupMessage({ senderId: alice, groupId, content: 'Hello group', clientMessageId: `g1_${id}` });
    check('Resend with same clientMessageId is NOT saved again',
        again.duplicate === true && again.message.messageId === g1.message.messageId);

    const history = getGroupMessages(bob, groupId);
    check('Every member sees the message in the group history',
        history.success && history.messages.length === 1 && getGroupMessages(carol, groupId).messages.length === 1);
    check('Non-member cannot read the group history',
        getGroupMessages(dave, groupId).error === 'NOT_A_MEMBER');

    // ---------- Offline member (rubric check 2) ----------
    const carolLastSeen = g1.message.messageId;                 // Carol goes offline here
    for (let n = 1; n <= 3; n++) {
        saveGroupMessage({ senderId: n === 2 ? bob : alice, groupId, content: `group #${n}`, clientMessageId: `go_${id}_${n}` });
    }
    const missed = getMessagesSince(carol, carolLastSeen);
    check('Offline member gets the 3 missed group messages exactly once, in order',
        missed.length === 3 && missed.map((m) => m.content).join(',') === 'group #1,group #2,group #3');

    // ---------- Separation from private chats (rubric check 3) ----------
    savePrivateMessage({ senderId: alice, receiverId: bob, content: 'private hi', clientMessageId: `p1_${id}` });
    const privateChat = getConversation(alice, bob);
    check('Group messages never appear in the one-to-one chat',
        privateChat.length === 1 && privateChat.every((m) => m.type === 'private'));
    check('Private messages never appear in the group history',
        getGroupMessages(alice, groupId).messages.every((m) => m.type === 'group'));

    // ---------- Removed member ----------
    const daveBefore = getMessagesSince(dave, 0).length;
    saveGroupMessage({ senderId: alice, groupId, content: 'after dave left', clientMessageId: `gx_${id}` });
    check('Removed member no longer receives group messages', getMessagesSince(dave, 0).length === daveBefore);

    // ---------- Lists ----------
    const second = createGroup({ creatorId: bob, groupName: 'Second', memberIds: [alice] });
    const bobGroups = getUserGroups(bob);
    check('getUserGroups lists both groups', bobGroups.length === 2);
    check('Group with latest message comes first, with lastMessage and memberCount',
        bobGroups[0].groupId === groupId && bobGroups[0].lastMessage.content === 'after dave left'
        && bobGroups[0].memberCount === 3 && bobGroups[1].groupId === second.group.groupId
        && bobGroups[1].lastMessage === null);
    check('getGroup returns info + members', getGroup(groupId).members.length === 3 && getGroup(999999999) === null);

    // ---------- Paging ----------
    const lastTwo = getGroupMessages(alice, groupId, { limit: 2 }).messages;
    check('limit: 2 returns the newest 2, oldest first',
        lastTwo.length === 2 && lastTwo[1].content === 'after dave left');

    console.log(`\n${passed} passed, ${failed} failed`);
}

run().catch((err) => {
    console.error('Unexpected error:', err);
    process.exit(1);
});
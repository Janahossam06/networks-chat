/**
 * ============================================================================
 *  FILE: src/services/groupService.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT DOES
 *   Group chat: creating groups, managing members, saving and reading
 *   group messages.
 *
 *  FUNCTIONS
 *   createGroup({ creatorId, groupName, memberIds })      -> new group + members
 *   addGroupMember({ groupId, userId, requestedBy })       -> add a member
 *   removeGroupMember({ groupId, userId, requestedBy })    -> remove / leave
 *   getGroup(groupId)                                      -> group info + members
 *   getGroupMembers(groupId)                               -> members with usernames
 *   getGroupMemberIds(groupId)                             -> just the user IDs
 *   isGroupMember(groupId, userId)                         -> true / false
 *   getUserGroups(userId)                                  -> the user's groups
 *   saveGroupMessage({ senderId, groupId, content, clientMessageId })
 *   getGroupMessages(userId, groupId, { limit, beforeMessageId })
 *
 *  DESIGN DECISIONS
 *   - A group message is stored ONCE (not one copy per member).
 *     Member 1 delivers it to everyone in getGroupMemberIds(groupId).
 *     Offline members get it later through getMessagesSince (messageService).
 *   - Permissions: any member can add people; the creator can remove anyone;
 *     a member can remove themselves (leave). The creator cannot leave.
 *   - Members can read the whole group history, including messages sent
 *     before they joined.
 *
 *  RETURN FORMAT
 *   success -> { success: true, ... }
 *   failure -> { success: false, error: 'ERROR_CODE', message: 'Readable text' }
 *
 *  ERROR CODES
 *   INVALID_INPUT, INVALID_GROUP_NAME, USER_NOT_FOUND, GROUP_NOT_FOUND,
 *   NOT_A_MEMBER, ALREADY_MEMBER, PERMISSION_DENIED, CREATOR_CANNOT_LEAVE,
 *   EMPTY_MESSAGE, MESSAGE_TOO_LONG
 * ============================================================================
 */

const db = require('../database/database');

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
const MAX_GROUP_NAME_LENGTH = 50;
const MAX_MEMBERS = 50;
const MAX_MESSAGE_LENGTH = 5000;     // same limit as private messages
const MAX_CLIENT_ID_LENGTH = 100;

// ---------------------------------------------------------------------------
// Prepared SQL statements
// ---------------------------------------------------------------------------
const userExistsStmt = db.prepare('SELECT 1 FROM users WHERE user_id = ?');

const insertGroupStmt = db.prepare(
    'INSERT INTO chat_groups (group_name, creator_id) VALUES (?, ?)'
);
const insertMemberStmt = db.prepare(
    'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)'
);
const deleteMemberStmt = db.prepare(
    'DELETE FROM group_members WHERE group_id = ? AND user_id = ?'
);

const groupByIdStmt = db.prepare('SELECT * FROM chat_groups WHERE group_id = ?');

const isMemberStmt = db.prepare(
    'SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?'
);

const membersStmt = db.prepare(`
    SELECT u.user_id, u.username, gm.joined_at
    FROM group_members gm
    JOIN users u ON u.user_id = gm.user_id
    WHERE gm.group_id = ?
    ORDER BY gm.joined_at, u.username
`);

const memberIdsStmt = db.prepare(
    'SELECT user_id FROM group_members WHERE group_id = ? ORDER BY user_id'
);

// The user's groups, with member count and the newest message (if any).
// Groups with the most recent activity come first.
const userGroupsStmt = db.prepare(`
    SELECT g.group_id, g.group_name, g.creator_id, g.created_at,
           (SELECT COUNT(*) FROM group_members x WHERE x.group_id = g.group_id) AS member_count,
           (SELECT MAX(message_id) FROM messages m WHERE m.group_id = g.group_id) AS last_message_id
    FROM chat_groups g
    JOIN group_members gm ON gm.group_id = g.group_id
    WHERE gm.user_id = ?
    ORDER BY COALESCE(last_message_id, 0) DESC, g.group_id DESC
`);

const insertGroupMessageStmt = db.prepare(`
    INSERT INTO messages (client_message_id, sender_id, group_id, content)
    VALUES (?, ?, ?, ?)
`);
const messageByIdStmt = db.prepare('SELECT * FROM messages WHERE message_id = ?');
const messageByClientIdStmt = db.prepare(
    'SELECT * FROM messages WHERE sender_id = ? AND client_message_id = ?'
);

const groupMessagesStmt = db.prepare(`
    SELECT * FROM messages
    WHERE group_id = @groupId AND message_id < @before
    ORDER BY message_id DESC
    LIMIT @limit
`);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function fail(error, message) {
    return { success: false, error, message };
}

function isPositiveInteger(value) {
    return Number.isInteger(value) && value > 0;
}

function toGroup(row) {
    return {
        groupId: row.group_id,
        groupName: row.group_name,
        creatorId: row.creator_id,
        createdAt: row.created_at,
    };
}

function toMember(row) {
    return { userId: row.user_id, username: row.username, joinedAt: row.joined_at };
}

// Same message format as messageService, so Members 1, 2 and 4 handle
// private and group messages the same way.
function toMessage(row) {
    return {
        messageId: row.message_id,
        clientMessageId: row.client_message_id,
        type: row.group_id === null ? 'private' : 'group',
        senderId: row.sender_id,
        receiverId: row.receiver_id,
        groupId: row.group_id,
        content: row.content,
        createdAt: row.created_at,
    };
}

// Checks shared by add/remove: valid IDs, group exists, requester is a member.
function checkGroupAction(groupId, userId, requestedBy) {
    if (![groupId, userId, requestedBy].every(isPositiveInteger)) {
        return fail('INVALID_INPUT', 'groupId, userId and requestedBy must be positive integers');
    }
    const group = groupByIdStmt.get(groupId);
    if (!group) return fail('GROUP_NOT_FOUND', 'Group does not exist');
    if (!isMemberStmt.get(groupId, requestedBy)) {
        return fail('NOT_A_MEMBER', 'Only group members can do this');
    }
    return { success: true, group };
}

// ---------------------------------------------------------------------------
// Groups and members
// ---------------------------------------------------------------------------

/**
 * Create a group. The creator is added as a member automatically.
 * Everything happens in ONE transaction: if any member is invalid,
 * nothing is saved.
 *
 * @param {object} params
 * @param {number} params.creatorId
 * @param {string} params.groupName
 * @param {number[]} [params.memberIds] - other users to add
 * @returns {{success: boolean, group?: object, error?: string, message?: string}}
 *          group = { groupId, groupName, creatorId, createdAt, members: [...] }
 */
function createGroup({ creatorId, groupName, memberIds = [] } = {}) {
    if (!isPositiveInteger(creatorId) || !Array.isArray(memberIds)
        || !memberIds.every(isPositiveInteger)) {
        return fail('INVALID_INPUT', 'creatorId and memberIds must be positive integers');
    }
    if (typeof groupName !== 'string' || !groupName.trim()
        || groupName.trim().length > MAX_GROUP_NAME_LENGTH) {
        return fail('INVALID_GROUP_NAME', `Group name must be 1-${MAX_GROUP_NAME_LENGTH} characters`);
    }

    // Creator first, then the others, without repeats
    const allMembers = [...new Set([creatorId, ...memberIds])];
    if (allMembers.length > MAX_MEMBERS) {
        return fail('INVALID_INPUT', `A group can have at most ${MAX_MEMBERS} members`);
    }
    if (!allMembers.every((id) => userExistsStmt.get(id))) {
        return fail('USER_NOT_FOUND', 'Creator or one of the members does not exist');
    }

    // db.transaction: all inserts succeed together, or none are kept
    const create = db.transaction(() => {
        const { lastInsertRowid: groupId } = insertGroupStmt.run(groupName.trim(), creatorId);
        for (const userId of allMembers) insertMemberStmt.run(groupId, userId);
        return groupId;
    });

    const groupId = create();
    return { success: true, group: getGroup(groupId) };
}

/**
 * Add a user to a group. Any current member may add people.
 * @returns {{success: boolean, member?: object, error?: string, message?: string}}
 */
function addGroupMember({ groupId, userId, requestedBy } = {}) {
    const checked = checkGroupAction(groupId, userId, requestedBy);
    if (!checked.success) return checked;

    if (!userExistsStmt.get(userId)) return fail('USER_NOT_FOUND', 'User does not exist');
    if (isMemberStmt.get(groupId, userId)) return fail('ALREADY_MEMBER', 'User is already in the group');

    insertMemberStmt.run(groupId, userId);
    const member = getGroupMembers(groupId).find((m) => m.userId === userId);
    return { success: true, member };
}

/**
 * Remove a user from a group.
 * The creator can remove anyone; a member can remove themselves (leave).
 * The creator cannot be removed or leave.
 * @returns {{success: boolean, error?: string, message?: string}}
 */
function removeGroupMember({ groupId, userId, requestedBy } = {}) {
    const checked = checkGroupAction(groupId, userId, requestedBy);
    if (!checked.success) return checked;

    if (!isMemberStmt.get(groupId, userId)) return fail('NOT_A_MEMBER', 'User is not in the group');
    if (userId === checked.group.creator_id) {
        return fail('CREATOR_CANNOT_LEAVE', 'The group creator cannot be removed');
    }
    if (requestedBy !== userId && requestedBy !== checked.group.creator_id) {
        return fail('PERMISSION_DENIED', 'Only the creator can remove other members');
    }

    deleteMemberStmt.run(groupId, userId);
    return { success: true };
}

/**
 * Group information with its members.
 * @returns {object|null} { groupId, groupName, creatorId, createdAt, members } or null
 */
function getGroup(groupId) {
    const row = groupByIdStmt.get(groupId);
    if (!row) return null;
    return { ...toGroup(row), members: getGroupMembers(groupId) };
}

/**
 * Members of a group with usernames.
 * @returns {object[]} array of { userId, username, joinedAt }
 */
function getGroupMembers(groupId) {
    return membersStmt.all(groupId).map(toMember);
}

/**
 * Just the user IDs of a group's members.
 * Member 1 uses this to deliver a group message to everyone.
 * @returns {number[]}
 */
function getGroupMemberIds(groupId) {
    return memberIdsStmt.all(groupId).map((row) => row.user_id);
}

/**
 * @returns {boolean} true if the user belongs to the group
 */
function isGroupMember(groupId, userId) {
    return Boolean(isMemberStmt.get(groupId, userId));
}

/**
 * All groups a user belongs to, most recent activity first.
 * Used for the chat list (also on a second device).
 * @returns {object[]} array of { groupId, groupName, creatorId, createdAt, memberCount, lastMessage }
 */
function getUserGroups(userId) {
    return userGroupsStmt.all(userId).map((row) => ({
        ...toGroup(row),
        memberCount: row.member_count,
        lastMessage: row.last_message_id ? toMessage(messageByIdStmt.get(row.last_message_id)) : null,
    }));
}

// ---------------------------------------------------------------------------
// Group messages
// ---------------------------------------------------------------------------

/**
 * Save one group message (stored ONCE for the whole group).
 * Only members can send. A resend with the same clientMessageId returns the
 * original message with duplicate: true (nothing new is saved).
 *
 * @param {object} params
 * @param {number} params.senderId
 * @param {number} params.groupId
 * @param {string} params.content
 * @param {string} [params.clientMessageId]
 * @returns {{success: boolean, message?: object, duplicate?: boolean, error?: string}}
 */
function saveGroupMessage({ senderId, groupId, content, clientMessageId = null } = {}) {
    if (!isPositiveInteger(senderId) || !isPositiveInteger(groupId)) {
        return fail('INVALID_INPUT', 'senderId and groupId must be positive integers');
    }
    if (clientMessageId !== null
        && (typeof clientMessageId !== 'string' || !clientMessageId
            || clientMessageId.length > MAX_CLIENT_ID_LENGTH)) {
        return fail('INVALID_INPUT', `clientMessageId must be a non-empty string (max ${MAX_CLIENT_ID_LENGTH})`);
    }
    if (typeof content !== 'string' || content.trim() === '') {
        return fail('EMPTY_MESSAGE', 'Message cannot be empty');
    }
    if (content.length > MAX_MESSAGE_LENGTH) {
        return fail('MESSAGE_TOO_LONG', `Message cannot be longer than ${MAX_MESSAGE_LENGTH} characters`);
    }
    if (!groupByIdStmt.get(groupId)) return fail('GROUP_NOT_FOUND', 'Group does not exist');
    if (!isMemberStmt.get(groupId, senderId)) {
        return fail('NOT_A_MEMBER', 'Only group members can send messages to this group');
    }

    // Duplicate check (lost ACK -> resend)
    if (clientMessageId !== null) {
        const existing = messageByClientIdStmt.get(senderId, clientMessageId);
        if (existing) return { success: true, duplicate: true, message: toMessage(existing) };
    }

    try {
        const result = insertGroupMessageStmt.run(clientMessageId, senderId, groupId, content);
        return { success: true, duplicate: false, message: toMessage(messageByIdStmt.get(result.lastInsertRowid)) };
    } catch (err) {
        if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' && clientMessageId !== null) {
            return { success: true, duplicate: true, message: toMessage(messageByClientIdStmt.get(senderId, clientMessageId)) };
        }
        throw err;
    }
}

/**
 * Group message history, oldest first. Only members can read it.
 * Without options: the full history.
 *
 * @param {number} userId  - who is asking (must be a member)
 * @param {number} groupId
 * @param {object} [options] - { limit, beforeMessageId } for paging
 * @returns {{success: boolean, messages?: object[], error?: string, message?: string}}
 */
function getGroupMessages(userId, groupId, { limit, beforeMessageId } = {}) {
    if (!groupByIdStmt.get(groupId)) return fail('GROUP_NOT_FOUND', 'Group does not exist');
    if (!isMemberStmt.get(groupId, userId)) {
        return fail('NOT_A_MEMBER', 'Only group members can read this group');
    }

    const rows = groupMessagesStmt.all({
        groupId,
        before: beforeMessageId === undefined ? Number.MAX_SAFE_INTEGER : beforeMessageId,
        limit: limit === undefined ? -1 : limit, // -1 = no limit in SQLite
    });
    return { success: true, messages: rows.reverse().map(toMessage) };
}

module.exports = {
    createGroup,
    addGroupMember,
    removeGroupMember,
    getGroup,
    getGroupMembers,
    getGroupMemberIds,
    isGroupMember,
    getUserGroups,
    saveGroupMessage,
    getGroupMessages,
};
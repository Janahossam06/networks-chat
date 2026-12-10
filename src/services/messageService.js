/**
 * ============================================================================
 *  FILE: src/services/messageService.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT DOES
 *   Stores private messages permanently and reads message history back.
 *
 *  FUNCTIONS
 *   savePrivateMessage({ senderId, receiverId, content, clientMessageId })
 *        -> save one private message (a resend is NOT saved twice)
 *   getConversation(userId, otherUserId, { limit, beforeMessageId })
 *        -> messages between two users, oldest first (private only)
 *   getUserChats(userId)
 *        -> everyone the user has chatted with + the last message
 *   getMessagesSince(userId, lastMessageId)
 *        -> every private AND group message the user missed (offline sync)
 *
 *  RETURN FORMAT
 *   success -> { success: true, message: {...}, duplicate: true|false }
 *   failure -> { success: false, error: 'ERROR_CODE', message: 'Readable text' }
 *   A message object always looks like:
 *   { messageId, clientMessageId, type: 'private'|'group', senderId,
 *     receiverId, groupId, content, createdAt }
 *
 *  RUBRIC LINKS
 *   - No message loss: the message is on disk when savePrivateMessage returns,
 *     so the server should send the ACK only AFTER a successful save.
 *   - No duplication: same senderId + clientMessageId -> original is returned.
 *   - Instant sync: getMessagesSince returns everything after the last ID.
 *   - Group messages never appear in getConversation (group_id IS NULL).
 *
 *  ERROR CODES
 *   INVALID_INPUT, EMPTY_MESSAGE, MESSAGE_TOO_LONG, USER_NOT_FOUND,
 *   CANNOT_MESSAGE_SELF
 * ============================================================================
 */

const db = require('../database/database');

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
const MAX_MESSAGE_LENGTH = 5000;          // characters
const MAX_CLIENT_ID_LENGTH = 100;         // characters

// ---------------------------------------------------------------------------
// Prepared SQL statements
// ---------------------------------------------------------------------------
const userExistsStmt = db.prepare('SELECT 1 FROM users WHERE user_id = ?');

const insertPrivateStmt = db.prepare(`
    INSERT INTO messages (client_message_id, sender_id, receiver_id, content)
    VALUES (?, ?, ?, ?)
`);

const findByIdStmt = db.prepare('SELECT * FROM messages WHERE message_id = ?');

const findByClientIdStmt = db.prepare(
    'SELECT * FROM messages WHERE sender_id = ? AND client_message_id = ?'
);

// Whole conversation between two users, oldest first.
// "group_id IS NULL" guarantees group messages never appear here.
const conversationStmt = db.prepare(`
    SELECT * FROM messages
    WHERE group_id IS NULL
      AND ((sender_id = @a AND receiver_id = @b) OR (sender_id = @b AND receiver_id = @a))
    ORDER BY message_id ASC
`);

// The newest "limit" messages older than "before" (used for paging);
// read newest-first, then reversed in JavaScript.
const conversationPageStmt = db.prepare(`
    SELECT * FROM messages
    WHERE group_id IS NULL
      AND ((sender_id = @a AND receiver_id = @b) OR (sender_id = @b AND receiver_id = @a))
      AND message_id < @before
    ORDER BY message_id DESC
    LIMIT @limit
`);

// One row per chat partner, with the last message of that chat.
const userChatsStmt = db.prepare(`
    WITH my_private AS (
        SELECT CASE WHEN sender_id = @me THEN receiver_id ELSE sender_id END AS partner_id,
               message_id
        FROM messages
        WHERE group_id IS NULL AND (sender_id = @me OR receiver_id = @me)
    ),
    last_per_partner AS (
        SELECT partner_id, MAX(message_id) AS last_id
        FROM my_private
        GROUP BY partner_id
    )
    SELECT u.user_id   AS partner_id,
           u.username  AS partner_username,
           m.*
    FROM last_per_partner l
    JOIN messages m ON m.message_id = l.last_id
    JOIN users    u ON u.user_id   = l.partner_id
    ORDER BY m.message_id DESC
`);

// Everything the user should have, newer than lastMessageId:
// private messages they sent or received + messages of groups they belong to.
const messagesSinceStmt = db.prepare(`
    SELECT * FROM messages
    WHERE message_id > @after
      AND (
            (group_id IS NULL AND (sender_id = @me OR receiver_id = @me))
         OR (group_id IN (SELECT group_id FROM group_members WHERE user_id = @me))
      )
    ORDER BY message_id ASC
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

// Convert a database row into the message object other members receive.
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

// ---------------------------------------------------------------------------
// Public functions
// ---------------------------------------------------------------------------

/**
 * Save one private message.
 * If the same sender already sent a message with this clientMessageId
 * (e.g. a resend after a lost ACK), nothing new is saved: the ORIGINAL
 * message is returned with duplicate: true, so the server can ACK it again.
 *
 * @param {object} params
 * @param {number} params.senderId
 * @param {number} params.receiverId
 * @param {string} params.content          - stored exactly as received
 * @param {string} [params.clientMessageId] - unique ID created by the sender's app
 * @returns {{success: boolean, message?: object, duplicate?: boolean, error?: string}}
 */
function savePrivateMessage({ senderId, receiverId, content, clientMessageId = null } = {}) {
    // 1) Validate input
    if (!isPositiveInteger(senderId) || !isPositiveInteger(receiverId)) {
        return fail('INVALID_INPUT', 'senderId and receiverId must be positive integers');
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
    if (senderId === receiverId) {
        return fail('CANNOT_MESSAGE_SELF', 'You cannot send a private message to yourself');
    }
    if (!userExistsStmt.get(senderId) || !userExistsStmt.get(receiverId)) {
        return fail('USER_NOT_FOUND', 'Sender or receiver does not exist');
    }

    // 2) Duplicate check: was this exact message already saved?
    if (clientMessageId !== null) {
        const existing = findByClientIdStmt.get(senderId, clientMessageId);
        if (existing) {
            return { success: true, duplicate: true, message: toMessage(existing) };
        }
    }

    // 3) Save. Content is passed as a parameter, so it is stored EXACTLY as
    //    typed (Arabic, quotes, \n, backslashes...). When run() returns,
    //    the row is already written to the database file on disk.
    try {
        const result = insertPrivateStmt.run(clientMessageId, senderId, receiverId, content);
        return { success: true, duplicate: false, message: toMessage(findByIdStmt.get(result.lastInsertRowid)) };
    } catch (err) {
        // Safety net: two copies arrived at the same moment -> UNIQUE rule stops the second
        if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' && clientMessageId !== null) {
            return { success: true, duplicate: true, message: toMessage(findByClientIdStmt.get(senderId, clientMessageId)) };
        }
        throw err;
    }
}

/**
 * Get the private conversation between two users, oldest message first.
 * Without options it returns the FULL history (used on a new device).
 *
 * @param {number} userId
 * @param {number} otherUserId
 * @param {object} [options]
 * @param {number} [options.limit]           - only the newest N messages
 * @param {number} [options.beforeMessageId] - only messages older than this ID (load more)
 * @returns {object[]} array of message objects (empty if none)
 */
function getConversation(userId, otherUserId, { limit, beforeMessageId } = {}) {
    const params = { a: userId, b: otherUserId };

    if (limit === undefined && beforeMessageId === undefined) {
        return conversationStmt.all(params).map(toMessage);
    }

    const rows = conversationPageStmt.all({
        ...params,
        before: beforeMessageId === undefined ? Number.MAX_SAFE_INTEGER : beforeMessageId,
        limit: limit === undefined ? -1 : limit, // -1 = no limit in SQLite
    });
    return rows.reverse().map(toMessage);
}

/**
 * List every user this user has a private chat with, newest chat first.
 * Used to rebuild the chat list on a second device.
 *
 * @param {number} userId
 * @returns {object[]} array of { partnerId, partnerUsername, lastMessage }
 */
function getUserChats(userId) {
    return userChatsStmt.all({ me: userId }).map((row) => ({
        partnerId: row.partner_id,
        partnerUsername: row.partner_username,
        lastMessage: toMessage(row),
    }));
}

/**
 * Get every message the user should have with an ID greater than lastMessageId:
 * private messages they sent or received, and messages in their groups.
 * The client sends the last messageId it has; 0 means "everything".
 *
 * @param {number} userId
 * @param {number} [lastMessageId=0]
 * @returns {object[]} array of message objects, oldest first
 */
function getMessagesSince(userId, lastMessageId = 0) {
    return messagesSinceStmt.all({ me: userId, after: lastMessageId }).map(toMessage);
}

module.exports = {
    savePrivateMessage,
    getConversation,
    getUserChats,
    getMessagesSince,
};
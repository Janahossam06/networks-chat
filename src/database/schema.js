
const SCHEMA_SQL = `
-- 1) USERS: one row per registered account
CREATE TABLE IF NOT EXISTS users (
    user_id        INTEGER PRIMARY KEY AUTOINCREMENT,
    username       TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    email          TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password_hash  TEXT    NOT NULL,
    created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 2) CHAT_GROUPS: one row per group chat
CREATE TABLE IF NOT EXISTS chat_groups (
    group_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    group_name  TEXT    NOT NULL,
    creator_id  INTEGER NOT NULL,
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (creator_id) REFERENCES users(user_id)
);

-- 3) GROUP_MEMBERS: links users to groups (many-to-many)
CREATE TABLE IF NOT EXISTS group_members (
    group_id   INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    joined_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (group_id, user_id),
    FOREIGN KEY (group_id) REFERENCES chat_groups(group_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id)  REFERENCES users(user_id)        ON DELETE CASCADE
);

-- 4) MESSAGES: stores BOTH private and group messages
CREATE TABLE IF NOT EXISTS messages (
    message_id         INTEGER PRIMARY KEY AUTOINCREMENT,
    client_message_id  TEXT,
    sender_id          INTEGER NOT NULL,
    receiver_id        INTEGER,
    group_id           INTEGER,
    content            TEXT    NOT NULL CHECK (length(content) > 0),
    created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (sender_id)   REFERENCES users(user_id),
    FOREIGN KEY (receiver_id) REFERENCES users(user_id),
    FOREIGN KEY (group_id)    REFERENCES chat_groups(group_id) ON DELETE CASCADE,
    -- exactly one target: a user (private) OR a group, never both, never neither
    CHECK ((receiver_id IS NOT NULL AND group_id IS NULL)
        OR (receiver_id IS NULL     AND group_id IS NOT NULL)),
    -- the same client message can't be saved twice (protects against resends)
    UNIQUE (sender_id, client_message_id)
);

-- Indexes: make history lookups fast.
-- "Partial" indexes (WHERE ...) only contain private OR group messages, so
-- SQLite can never use the group index to look up "group_id IS NULL"
-- (which would match every private message). message_id = the order we read in.
DROP INDEX IF EXISTS idx_messages_private;  -- old version (sorted by created_at)
DROP INDEX IF EXISTS idx_messages_group;    -- old version (also held private messages)
CREATE INDEX IF NOT EXISTS idx_private_sender
    ON messages (sender_id, receiver_id, message_id) WHERE group_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_private_receiver
    ON messages (receiver_id, message_id) WHERE group_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_group_messages
    ON messages (group_id, message_id) WHERE group_id IS NOT NULL;
    
CREATE INDEX IF NOT EXISTS idx_group_members_user
    ON group_members (user_id);
`;

function createTables(db) {
    db.pragma('foreign_keys = ON'); // SQLite has foreign keys OFF by default
    db.exec(SCHEMA_SQL);
}

module.exports = { createTables };

// ---- Only runs when you type: node src/database/schema.js ----
if (require.main === module) {
    const path = require('path');
    const Database = require('better-sqlite3');
    const db = new Database(path.join(__dirname, 'messaging_system.db'));

    createTables(db);

    const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .all()
        .map((row) => row.name);

    console.log('Schema created successfully.');
    console.log('Tables:', tables.join(', '));
    db.close();
}
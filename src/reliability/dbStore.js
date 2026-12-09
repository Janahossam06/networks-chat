// src/reliability/dbStore.js
// Same methods as MemoryStore, but backed by Member 3's SQLite database.
// The protocol code never changes: only the store you pass in does.
//
//   const DbStore = require('./reliability/dbStore');
//   const store = new DbStore();               // uses src/database/database.js
//   require('./protocols')(httpServer, { store, metrics });
//
// Contract (all ids are strings outside this file):
//   saveMessage(m)              -> { stored, duplicate }
//   markDelivered(id)           -> stored message (with senderId) or null
//   getMessagesSince(user, seq) -> messages for that user with seq > lastSeq
//   getGroupMembers(groupId)    -> ['1', '2', ...]
//   verifyToken(token)          -> userId string, or null
//   issueToken(userId)          -> token string (call after a successful login)

const crypto = require('crypto');

const SECRET = process.env.TOKEN_SECRET || 'networks-chat-dev-secret';

class DbStore {
  constructor(db) {
    this.db = db || require('../database/database');
    const d = this.db;

    // Delivery status lives in its own small table, so Member 3's schema stays untouched.
    d.exec(`CREATE TABLE IF NOT EXISTS message_delivery (
      message_id   INTEGER PRIMARY KEY,
      delivered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      FOREIGN KEY (message_id) REFERENCES messages(message_id) ON DELETE CASCADE
    )`);

    const COLS = `m.message_id, m.client_message_id, m.sender_id, m.receiver_id,
                  m.group_id, m.content, m.created_at, d.delivered_at`;
    const FROM = `FROM messages m LEFT JOIN message_delivery d ON d.message_id = m.message_id`;

    this.findOwn = d.prepare(`SELECT ${COLS} ${FROM} WHERE m.sender_id = ? AND m.client_message_id = ?`);
    this.findByClientId = d.prepare(`SELECT ${COLS} ${FROM} WHERE m.client_message_id = ?`);
    this.insert = d.prepare(`INSERT INTO messages
      (client_message_id, sender_id, receiver_id, group_id, content, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`);
    this.since = d.prepare(`SELECT ${COLS} ${FROM}
      WHERE m.message_id > ? AND m.sender_id != ?
        AND (m.receiver_id = ? OR m.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?))
      ORDER BY m.message_id`);
    this.members = d.prepare('SELECT user_id FROM group_members WHERE group_id = ?');
    this.isMember = d.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?');
    this.userExists = d.prepare('SELECT 1 FROM users WHERE user_id = ?');
    this.markStmt = d.prepare('INSERT OR IGNORE INTO message_delivery (message_id) VALUES (?)');
  }

  // database row -> contract message (ids become strings, seq = message_id)
  toApi(r) {
    const isGroup = r.group_id !== null && r.group_id !== undefined;
    return {
      id: r.client_message_id,
      seq: r.message_id,
      senderId: String(r.sender_id),
      recipientId: String(isGroup ? r.group_id : r.receiver_id),
      recipientType: isGroup ? 'group' : 'user',
      content: r.content,
      timestamp: r.created_at,
      status: r.delivered_at ? 'delivered' : 'stored',
    };
  }

  saveMessage(m) {
    const sender = Number(m.senderId);
    const target = Number(m.recipientId);
    const isGroup = m.recipientType === 'group';
    if (!Number.isInteger(sender) || !Number.isInteger(target)) {
      throw new Error('senderId and recipientId must be numeric ids');
    }

    // A resend of the same client message: confirm it, never store it twice.
    const existing = this.findOwn.get(sender, m.id);
    if (existing) return { stored: this.toApi(existing), duplicate: true };

    if (isGroup && !this.isMember.get(target, sender)) {
      throw new Error('sender is not a member of this group');
    }

    this.insert.run(
      m.id, sender,
      isGroup ? null : target,
      isGroup ? target : null,
      m.content,
      m.timestamp || new Date().toISOString()
    );
    return { stored: this.toApi(this.findOwn.get(sender, m.id)), duplicate: false };
  }

  markDelivered(id) {
    const row = this.findByClientId.get(id);
    if (!row) return null;
    this.markStmt.run(row.message_id);
    return this.toApi(this.findByClientId.get(id));
  }

  getMessagesSince(userId, lastSeq) {
    const u = Number(userId);
    return this.since.all(Number(lastSeq) || 0, u, u, u).map((r) => this.toApi(r));
  }

  getGroupMembers(groupId) {
    return this.members.all(Number(groupId)).map((r) => String(r.user_id));
  }

  // ---- tokens: "<userId>.<HMAC signature>", so they survive a server restart ----
  sign(id) {
    return crypto.createHmac('sha256', SECRET).update(id).digest('hex');
  }

  issueToken(userId) {
    const id = String(userId);
    return `${id}.${this.sign(id)}`;
  }

  verifyToken(token) {
    if (typeof token !== 'string') return null;
    const dot = token.indexOf('.');
    if (dot < 1) return null;
    const id = token.slice(0, dot);
    const a = Buffer.from(token.slice(dot + 1));
    const b = Buffer.from(this.sign(id));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return this.userExists.get(Number(id)) ? id : null;
  }
}

module.exports = DbStore;
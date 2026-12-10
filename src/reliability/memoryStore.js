// Temporary stand-in for Member 3's SQLite database.
// It has the SAME method names, so protocol code won't change when the
// real database replaces it.
class MemoryStore {
  constructor() {
    this.byId = new Map();   // message id -> stored message (finds duplicates fast)
    this.messages = [];      // all messages in the order they were stored
    this.seq = 0;            // server-assigned order number, used by sync
    this.groups = new Map(); // groupId -> Set of member userIds (testing only)
  }

  // Dev only: any token is accepted and used as the user id.
  verifyToken(token) {
    return typeof token === 'string' && token.length > 0 ? token : null;
  }

  // Saves a message. If this id was already saved, it is a duplicate:
  // return the original instead of storing a second copy.
  saveMessage(msg) {
    const existing = this.byId.get(msg.id);
    if (existing) return { stored: existing, duplicate: true };
    const stored = { ...msg, seq: ++this.seq, status: 'stored' };
    this.byId.set(stored.id, stored);
    this.messages.push(stored);
    return { stored, duplicate: false };
  }

  markDelivered(id) {
    const m = this.byId.get(id);
    if (m) m.status = 'delivered';
    return m || null;
  }

  getGroupMembers(groupId) {
    return [...(this.groups.get(groupId) || [])];
  }

  // Everything this user should have received after sequence number lastSeq.
  getMessagesSince(userId, lastSeq) {
    return this.messages.filter((m) =>
      m.seq > lastSeq &&
      ((m.recipientType === 'user' && m.recipientId === userId) ||
       (m.recipientType === 'group' && this.groups.get(m.recipientId)?.has(userId)))
    );
  }
}

module.exports = MemoryStore;
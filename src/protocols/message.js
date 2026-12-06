
function newId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}


function createMessage({ senderId, recipientId, recipientType = 'user', content }) {
  return {
    id: newId(),
    senderId,
    recipientId,
    recipientType,
    content,
    timestamp: new Date().toISOString(), // UTC ISO 8601, as the contract requires
  };
}


function validateMessage(m) {
  if (!m || typeof m !== 'object') return 'message must be an object';
  for (const f of ['id', 'senderId', 'recipientId', 'content']) {
    if (typeof m[f] !== 'string' || m[f].length === 0) return `${f} must be a non-empty string`;
  }
  if (!['user', 'group'].includes(m.recipientType)) return 'recipientType must be user or group';
  if (m.content.length > 2000) return 'content too long (max 2000)';
  if (typeof m.timestamp !== 'string' || !/Z$/.test(m.timestamp) || Number.isNaN(Date.parse(m.timestamp))) {
    return 'timestamp must be UTC ISO 8601';
  }
  return null;
}

module.exports = { newId, createMessage, validateMessage };
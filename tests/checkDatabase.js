// tests/checkDatabase.js
// Quick check that database.js connects and creates all tables.
// Use a separate test database, so the real messaging_system.db is never touched
require('./useTestDatabase');
const db = require('../src/database/database');

const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((row) => row.name);

const foreignKeys = db.pragma('foreign_keys', { simple: true });

console.log('Connected to:', db.name);
console.log('Tables:', tables.join(', '));
console.log('Foreign keys enabled:', foreignKeys === 1 ? 'YES' : 'NO');

// Requiring the module twice must give the SAME connection (not a new one)
const db2 = require('../src/database/database');
console.log('Same shared connection:', db === db2 ? 'YES' : 'NO');
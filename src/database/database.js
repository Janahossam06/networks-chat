const Database = require('better-sqlite3');
const path = require('path');
const { createTables } = require('./schema');
// Define where the database file will be stored
const dbPath = path.join(__dirname, 'messaging_system.db');

// Create or open the database
const db = new Database(dbPath);

// Enable foreign key relationships
db.pragma('foreign_keys = ON');
createTables(db);
// Make the connection available to other files
module.exports = db;
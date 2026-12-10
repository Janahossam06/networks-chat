/**
 * ============================================================================
 *  FILE: src/database/resetDatabase.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT DOES
 *   Deletes the local database file and creates a fresh, EMPTY one with all
 *   tables. Use it to remove test users/messages before the demo.
 *
 *  WARNING
 *   This permanently deletes ALL users, messages and groups in the local
 *   database. Stop the server and close DB Browser first.
 *
 *  RUN:  npm run db:reset        (or:  node src/database/resetDatabase.js --yes)
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');

// Same file as database.js uses (DB_PATH lets the tests use their own file)
const DB_FILE = process.env.DB_PATH || path.join(__dirname, 'messaging_system.db');

// Safety: refuse to run without --yes, so it can't happen by accident
if (!process.argv.includes('--yes')) {
    console.log('This deletes ALL data in messaging_system.db.');
    console.log('To confirm, run:  node src/database/resetDatabase.js --yes');
    process.exit(1);
}

// Delete the database file and SQLite's helper files (if they exist)
for (const file of [DB_FILE, `${DB_FILE}-journal`, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) {
    try {
        fs.unlinkSync(file);
        console.log('Deleted:', path.basename(file));
    } catch (err) {
        if (err.code === 'EBUSY' || err.code === 'EPERM') {
            console.error(`Cannot delete ${path.basename(file)}: it is in use.`);
            console.error('Close DB Browser and stop the server, then try again.');
            process.exit(1);
        }
        if (err.code !== 'ENOENT') throw err; // ENOENT = file didn't exist, that's fine
    }
}

// Loading database.js creates a new empty file with all tables
const db = require('./database');

const counts = ['users', 'chat_groups', 'group_members', 'messages']
    .map((table) => `${table}: ${db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n}`);

console.log('\nFresh database created.');
console.log('Rows ->', counts.join(', '));
/**
 * ============================================================================
 *  FILE: tests/useTestDatabase.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT DOES
 *   Makes the tests use their OWN database file (tests/test_messaging_system.db)
 *   instead of the real src/database/messaging_system.db.
 *   The test file is deleted first, so every test file starts with an empty
 *   database. Real users and messages are never touched by npm test.
 *
 *  HOW TO USE
 *   Must be the FIRST require in every test file:
 *     require('./useTestDatabase');
 *   (It must run before anything loads src/database/database.js.)
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');

const TEST_DB = path.join(__dirname, 'test_messaging_system.db');

// Start from an empty test database
for (const file of [TEST_DB, `${TEST_DB}-journal`, `${TEST_DB}-wal`, `${TEST_DB}-shm`]) {
    try {
        fs.unlinkSync(file);
    } catch (err) {
        if (err.code !== 'ENOENT') throw err; // ENOENT = file did not exist
    }
}

// database.js reads this variable to decide which file to open.
// Child processes started by a test (e.g. the restart check) inherit it.
process.env.DB_PATH = TEST_DB;
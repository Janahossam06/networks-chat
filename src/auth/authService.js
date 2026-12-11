// src/auth/authService.js
// User registration, login and user lookup (Member 3 - Database & Additional Features).
//
// Every function returns a plain object so the server (Member 1) can easily
// turn it into a protocol reply (Member 2):
//   success -> { success: true,  user: { userId, username, email, createdAt } }
//   failure -> { success: false, error: 'ERROR_CODE', message: 'Readable text' }
// The password hash is NEVER returned to other code.

const crypto = require('crypto');
const { promisify } = require('util');
const db = require('../database/database');

// crypto.scrypt uses callbacks; promisify lets us use it with await.
const scrypt = promisify(crypto.scrypt);

// ---------------------------------------------------------------------------
// Rules (change here if the team agrees on different limits)
// ---------------------------------------------------------------------------
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;          // 3-20 letters, digits or _
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;       // something@something.something
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;
const SALT_BYTES = 16;   // random salt size
const KEY_LENGTH = 64;   // length of the hash in bytes

// A fake "salt:hash" used when the username/email does not exist. Checking the
// password against it takes as long as a real check, so the response time does
// not reveal which usernames exist (unknown user and wrong password look the same).
const DUMMY_HASH = `${'0'.repeat(SALT_BYTES * 2)}:${'0'.repeat(KEY_LENGTH * 2)}`;
// ---------------------------------------------------------------------------
// Prepared SQL statements (compiled once, reused on every call = faster)
// ---------------------------------------------------------------------------
const insertUserStmt = db.prepare(
    'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)'
);
const findByUsernameStmt = db.prepare('SELECT user_id FROM users WHERE username = ?');
const findByEmailStmt = db.prepare('SELECT user_id FROM users WHERE email = ?');
const findForLoginStmt = db.prepare(
    'SELECT user_id, username, email, password_hash, created_at FROM users WHERE username = ? OR email = ?'
);
const findByIdStmt = db.prepare(
    'SELECT user_id, username, email, created_at FROM users WHERE user_id = ?'
);
const allUsersStmt = db.prepare(
    'SELECT user_id, username, email, created_at FROM users ORDER BY username'
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Build the result objects in one consistent format
function ok(user) {
    return { success: true, user };
}
function fail(error, message) {
    return { success: false, error, message };
}

// Convert a database row (snake_case) into a safe public object (camelCase).
// password_hash is deliberately left out.
function toPublicUser(row) {
    return {
        userId: row.user_id,
        username: row.username,
        email: row.email,
        createdAt: row.created_at,
    };
}

// Hash a password with a new random salt.
// Stored format: "salt:hash" (both in hex) so we can verify later.
async function hashPassword(password) {
    const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
    const hash = await scrypt(password, salt, KEY_LENGTH);
    return `${salt}:${hash.toString('hex')}`;
}

// Check a password against a stored "salt:hash" string.
async function verifyPassword(password, storedHash) {
    const [salt, hashHex] = storedHash.split(':');
    if (!salt || !hashHex) return false;

    const storedBuffer = Buffer.from(hashHex, 'hex');
    const testBuffer = await scrypt(password, salt, storedBuffer.length);

    // timingSafeEqual compares in constant time, so attackers can't guess
    // the hash byte by byte from how long the comparison takes.
    return crypto.timingSafeEqual(storedBuffer, testBuffer);
}

// ---------------------------------------------------------------------------
// Public functions
// ---------------------------------------------------------------------------

/**
 * Register a new user.
 * @param {string} username
 * @param {string} email
 * @param {string} password - plain text from the client; only its hash is stored
 * @returns {Promise<{success: boolean, user?: object, error?: string, message?: string}>}
 */
async function registerUser(username, email, password) {
    // 1) All fields must be non-empty text
    if (typeof username !== 'string' || typeof email !== 'string' || typeof password !== 'string'
        || !username.trim() || !email.trim() || !password) {
        return fail('MISSING_FIELDS', 'Username, email and password are required');
    }

    // 2) Clean the input (remove spaces around it; emails are stored lowercase)
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    // 3) Validate the format
    if (!USERNAME_PATTERN.test(cleanUsername)) {
        return fail('INVALID_USERNAME', 'Username must be 3-20 characters: letters, numbers or _');
    }
    if (cleanEmail.length > 254 || !EMAIL_PATTERN.test(cleanEmail)) {
        return fail('INVALID_EMAIL', 'Email address is not valid');
    }
    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
        return fail('WEAK_PASSWORD', `Password must be ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters`);
    }

    // 4) Friendly duplicate checks (case-insensitive thanks to COLLATE NOCASE)
    if (findByUsernameStmt.get(cleanUsername)) {
        return fail('USERNAME_TAKEN', 'Username is already taken');
    }
    if (findByEmailStmt.get(cleanEmail)) {
        return fail('EMAIL_TAKEN', 'Email is already registered');
    }

    // 5) Hash the password (never store plain text)
    const passwordHash = await hashPassword(password);

    // 6) Save the user. The UNIQUE constraints are the final safety net in case
    //    two people register the same name at the same moment.
    try {
        const result = insertUserStmt.run(cleanUsername, cleanEmail, passwordHash);
        return ok(toPublicUser(findByIdStmt.get(result.lastInsertRowid)));
    } catch (err) {
        if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            if (err.message.includes('users.email')) {
                return fail('EMAIL_TAKEN', 'Email is already registered');
            }
            return fail('USERNAME_TAKEN', 'Username is already taken');
        }
        throw err; // unexpected database problem: let the server log it
    }
}

/**
 * Log a user in with their username OR email.
 * @param {string} identifier - username or email
 * @param {string} password
 * @returns {Promise<{success: boolean, user?: object, error?: string, message?: string}>}
 */
async function loginUser(identifier, password) {
    if (typeof identifier !== 'string' || typeof password !== 'string'
        || !identifier.trim() || !password) {
        return fail('MISSING_FIELDS', 'Username/email and password are required');
    }

    const cleanIdentifier = identifier.trim();
    const row = findForLoginStmt.get(cleanIdentifier, cleanIdentifier);
    // Same error AND same time for "no such user" and "wrong password", so nobody
    // can use the login form to discover which usernames exist.
    // (Without the dummy check, an unknown user answered in 0.2 ms vs ~170 ms.)
    const passwordOk = await verifyPassword(password, row ? row.password_hash : DUMMY_HASH);
    if (!row || !passwordOk) {
        return fail('INVALID_CREDENTIALS', 'Invalid username/email or password');
    }

    return ok(toPublicUser(row));
}

/**
 * Get one user's public details.
 * @param {number} userId
 * @returns {object|null} { userId, username, email, createdAt } or null if not found
 */
function getUserById(userId) {
    const row = findByIdStmt.get(userId);
    return row ? toPublicUser(row) : null;
}

/**
 * Get all users (e.g. for the contact list in the UI), sorted by username.
 * @returns {object[]} array of { userId, username, email, createdAt }
 */
function getAllUsers() {
    return allUsersStmt.all().map(toPublicUser);
}

module.exports = {
    registerUser,
    loginUser,
    getUserById,
    getAllUsers,
};
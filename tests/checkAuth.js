// tests/checkAuth.js
// Tries every registration/login situation and prints PASS or FAIL for each.
// Use a separate test database, so the real messaging_system.db is never touched
require('./useTestDatabase');
const db = require('../src/database/database');
const { registerUser, loginUser, getUserById, getAllUsers } = require('../src/auth/authService');

let passed = 0;
let failed = 0;

function check(description, condition) {
    if (condition) {
        passed++;
        console.log('PASS -', description);
    } else {
        failed++;
        console.log('FAIL -', description);
    }
}

async function run() {
    // A unique suffix so the test can be run many times without clashing
    const id = Date.now().toString().slice(-6);
    const username = `test_${id}`;
    const email = `test_${id}@example.com`;
    const password = 'secret123';

    console.log(`Test user: ${username} / ${email}\n`);

    // ---------- Registration ----------
    const reg = await registerUser(username, email, password);
    check('Register a valid new user', reg.success === true && reg.user.username === username);
    check('Result does not contain the password hash', reg.success && !('passwordHash' in reg.user) && !('password_hash' in reg.user));

    check('Missing fields are rejected',
        (await registerUser('', email, password)).error === 'MISSING_FIELDS');
    check('Invalid username is rejected (too short)',
        (await registerUser('ab', `x${id}@example.com`, password)).error === 'INVALID_USERNAME');
    check('Invalid username is rejected (bad characters)',
        (await registerUser('bad name!', `y${id}@example.com`, password)).error === 'INVALID_USERNAME');
    check('Invalid email is rejected',
        (await registerUser(`other_${id}`, 'not-an-email', password)).error === 'INVALID_EMAIL');
    check('Weak password is rejected',
        (await registerUser(`other_${id}`, `other_${id}@example.com`, '123')).error === 'WEAK_PASSWORD');
    check('Duplicate username is rejected',
        (await registerUser(username, `new_${id}@example.com`, password)).error === 'USERNAME_TAKEN');
    check('Duplicate username with different case is rejected',
        (await registerUser(username.toUpperCase(), `new2_${id}@example.com`, password)).error === 'USERNAME_TAKEN');
    check('Duplicate email (different case) is rejected',
        (await registerUser(`other_${id}`, email.toUpperCase(), password)).error === 'EMAIL_TAKEN');

    // ---------- Password storage ----------
    const row = db.prepare('SELECT password_hash FROM users WHERE username = ?').get(username);
    check('Password is NOT stored in plain text', row.password_hash !== password && !row.password_hash.includes(password));
    console.log('       stored value looks like:', row.password_hash.slice(0, 40) + '...');

    // ---------- Login ----------
    const login1 = await loginUser(username, password);
    check('Login with username + correct password', login1.success === true && login1.user.userId === reg.user.userId);

    const login2 = await loginUser(email, password);
    check('Login with email + correct password', login2.success === true);

    check('Wrong password is rejected',
        (await loginUser(username, 'wrongpass')).error === 'INVALID_CREDENTIALS');
    check('Unknown user is rejected with the SAME error',
        (await loginUser(`nobody_${id}`, password)).error === 'INVALID_CREDENTIALS');
    check('Missing login fields are rejected',
        (await loginUser('', '')).error === 'MISSING_FIELDS');

    // ---------- Lookups ----------
    const found = getUserById(reg.user.userId);
    check('getUserById returns the user', found && found.username === username);
    check('getUserById returns null for unknown id', getUserById(999999999) === null);
    check('getAllUsers includes the new user', getAllUsers().some((u) => u.userId === reg.user.userId));

    console.log(`\n${passed} passed, ${failed} failed`);
}

run().catch((err) => {
    console.error('Unexpected error:', err);
    process.exit(1);
});
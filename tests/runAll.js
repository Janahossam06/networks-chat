/**
 * ============================================================================
 *  FILE: tests/runAll.js
 *  OWNER: Member 3 - Database & Additional Features
 * ============================================================================
 *  WHAT IT DOES
 *   Runs every database test file one after another and prints a summary.
 *   Each test file runs in its OWN Node process, like a fresh server start.
 *
 *  RUN:  npm test        (or:  node tests/runAll.js)
 *  Exit code 0 = everything passed, 1 = something failed.
 * ============================================================================
 */
// Use a separate test database, so the real messaging_system.db is never touched
require('./useTestDatabase');
const path = require('path');
const { spawnSync } = require('child_process');

// The test files, in the order of the implementation steps
const TEST_FILES = [
    'checkDatabase.js',   // Step 2 - database setup
    'checkAuth.js',       // Step 3 - registration & login
    'checkMessages.js',   // Step 4 - private messages
    'checkGroups.js',     // Step 5 - groups
];

const summary = [];

for (const file of TEST_FILES) {
    console.log(`\n========== ${file} ==========`);

    const result = spawnSync(process.execPath, [path.join(__dirname, file)], { encoding: 'utf8' });
    const output = (result.stdout || '') + (result.stderr || '');
    console.log(output.trim());

    // Read the "N passed, M failed" line if the file prints one
    const counts = output.match(/(\d+) passed, (\d+) failed/);
    const passed = counts ? Number(counts[1]) : 0;
    const failed = counts ? Number(counts[2]) : 0;

    // A file is OK if it exited normally, has no FAIL lines and no "NO" answers
    const ok = result.status === 0 && failed === 0
        && !/^FAIL/m.test(output) && !/: NO$/m.test(output);

    summary.push({ file, ok, passed, failed });
}

console.log('\n========== SUMMARY ==========');
for (const { file, ok, passed, failed } of summary) {
    const detail = passed || failed ? ` (${passed} passed, ${failed} failed)` : '';
    console.log(`${ok ? 'OK  ' : 'FAIL'}  ${file}${detail}`);
}

const allOk = summary.every((s) => s.ok);
const totalPassed = summary.reduce((sum, s) => sum + s.passed, 0);
console.log(`\n${allOk ? 'ALL TESTS PASSED' : 'SOME TESTS FAILED'} - ${totalPassed} checks passed`);
process.exit(allOk ? 0 : 1);
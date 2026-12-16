
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const tests = [
    "connections.test.js",
    "messageRouter.test.js",
    "metrics.test.js",
    "sharedRouting.test.js",
    "runAll.js",
    "memoryStore.test.js",
    "dbStore.test.js",
    "requirements.test.js",
    "crossProtocol.test.js",
    "api.test.js"
];

const failed = [];
const start = Date.now();

for (const file of tests) {

    console.log(`\n========== ${file} ==========\n`);

    const result = spawnSync(
        process.execPath,
        [path.join(__dirname, file)],
        {
            stdio: "inherit",
            timeout: 120000
        }
    );

    if (result.status !== 0 || result.error) {
        failed.push(file);
    }
}

console.log("\n========== FINAL RESULTS ==========");

for (const file of tests) {
    console.log(
        `${failed.includes(file) ? "FAIL" : "PASS"}: ${file}`
    );
}

console.log(`\nPassed: ${tests.length - failed.length}/${tests.length}`);
console.log(`Duration: ${((Date.now() - start) / 1000).toFixed(1)} seconds`);

if (failed.length > 0) {
    console.log("BACKEND TESTS FAILED");
    process.exitCode = 1;
} else {
    console.log("ALL BACKEND TESTS PASSED");
}

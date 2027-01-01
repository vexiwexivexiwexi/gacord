const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const { readClientCrashes, logClientCrashes } = require("../../dist/api/util/utility/clientCrashes.js");

const crash = (properties) => ({ events: [{ type: "client_crash", properties }] });

test("crash reports are trimmed, lose their query string and ignore other events", () => {
    const [report] = readClientCrashes(crash({ path: "/channels/1?token=secret", message: "x".repeat(900), stack: 5, extra: "no" }), "Browser");
    assert.equal(report.path, "/channels/1");
    assert.equal(report.message.length, 500);
    assert.deepEqual(Object.keys(report).sort(), ["message", "path", "user_agent"]);
    for (const body of [undefined, null, {}, { events: "x" }, { events: [null, { type: "app_opened", properties: {} }, { type: "client_crash" }] }])
        assert.deepEqual(readClientCrashes(body), []);
});

test("crash logging writes one line per crash and stops at 60 a minute", (t) => {
    const write = t.mock.method(console, "error", () => {});
    for (let i = 0; i < 80; i++) logClientCrashes(crash({ message: "a\nb" }), undefined, 1_000_000);
    assert.equal(write.mock.callCount(), 60);
    assert.ok(write.mock.calls.every((call) => !call.arguments[0].includes("\n")));
    logClientCrashes(crash({ message: "later" }), undefined, 1_061_000);
    assert.equal(write.mock.callCount(), 61);
});

test("recovery retries, then goes home, then reloads once", () => {
    const module = { exports: {} };
    const source = fs.readFileSync("client/plugins/fosscordCrashGuard/recovery.ts", "utf8");
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { module, exports: module.exports });
    const { planRecovery, isStaleClientError } = module.exports;
    const plan = (crashes, stale = false, sinceReload = 1e9) => planRecovery({ crashes, stale, sinceReload });
    assert.deepEqual([plan(1), plan(2), plan(3), plan(3, false, 1000)], ["retry", "home", "reload", "none"]);
    assert.deepEqual([plan(1, true), plan(1, true, 1000)], ["reload", "none"]);
    assert.equal(isStaleClientError(Object.assign(new Error("Loading chunk 5 failed"), { name: "ChunkLoadError" })), true);
    assert.equal(isStaleClientError(new Error("i.A is not a constructor")), false);
    assert.equal(isStaleClientError(null), false);
});

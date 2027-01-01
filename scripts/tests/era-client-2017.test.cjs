const assert = require("node:assert/strict");
const { test } = require("node:test");
const start = require("./era-client-harness.cjs");
const { rules } = require("../../client/eras/2017.js");
const pins = require("../../client/eras.json");

const plain = (value) => JSON.parse(JSON.stringify(value));
const rewrite = (name, text) => rules.filter((x) => x.name === name).reduce((result, { match, replace }) => result.replace(match, replace), text);

test("the 2017 client leaves out audit log entries it can't show", () => {
    const entries = [{ action_type: 20 }, { action_type: 74 }, { action_type: 72 }];
    const { received } = start("2017").request("GET", "/v6/guilds/1/audit-logs?limit=50", undefined, { users: [], webhooks: [], audit_log_entries: entries });
    assert.deepEqual(plain(received.audit_log_entries), [{ action_type: 20 }, { action_type: 72 }]);
});

test("the 2017 client reports a microphone that can't start", async () => {
    const source =
        "this.input.enable().then(function(t){return e.connections.forEach(function(e){return e.setStream(t)})},function(){return e.connections.forEach(function(e){return e.setStream(null)})})";
    const streams = [];
    const connections = [{ setStream: (stream) => streams.push(stream) }];
    const enable = new Function("e", `return ${rewrite("microphone errors", source)}`);
    await assert.rejects(enable.call({ input: { enable: () => Promise.reject("PERMISSION_DENIED") } }, { connections }), (error) => error === "PERMISSION_DENIED");
    assert.deepEqual(streams, [null]);
    await enable.call({ input: { enable: async () => "live" } }, { connections });
    assert.deepEqual(streams, [null, "live"]);
});

test("the 2017 client has every icon its own build is missing", () => {
    const registered = {};
    start("2017").ERA.addIcons((chunks, modules) => Object.assign(registered, { chunks, modules }));
    const borrowed = rules.filter((x) => x.name === "borrowed icon").map((x) => Number(x.replace.match(/\[(\d+)\]/)[1]));
    const downloaded = Object.keys(pins["2017"].files)
        .filter((x) => /^\d+\.[0-9a-f]{20}\.js$/.test(x) && !rules.some((y) => y.name === "borrowed icon" && y.required === x))
        .map((x) => Number(x.split(".")[0]));
    const all = [...plain(registered.chunks), ...borrowed, ...downloaded].sort((a, b) => a - b);
    assert.deepEqual(
        all,
        Array.from({ length: 21 }, (_, x) => x),
    );
    assert.equal(Object.keys(registered.modules).length, registered.chunks.length);
});

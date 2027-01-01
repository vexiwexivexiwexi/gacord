const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Database } = require("bun:sqlite");
const { ClearUserTags1795000064173 } = require("../../dist/database/migration/sqlite/1795000064173-ClearUserTags.js");

test("stuck tags are cleared from people but not from bots or shared names", async () => {
    const database = new Database(":memory:");
    database.run("CREATE TABLE users (id TEXT, username TEXT, discriminator TEXT, bot INTEGER)");
    for (const row of [
        ["1", "stuck", "1234", 0],
        ["2", "helper", "4321", 1],
        ["3", "Shared", "1111", 0],
        ["4", "shared", "0", 0],
        ["5", "plain", "0", 0],
        ["6", "stuckbot", "1234", 0],
        ["7", "stuckbot", "0001", 1],
    ])
        database.run("INSERT INTO users VALUES (?, ?, ?, ?)", row);
    const runner = { query: async (sql) => database.run(sql) };
    const migration = new ClearUserTags1795000064173();
    await migration.up(runner);
    await migration.up(runner);
    const tags = database
        .query("SELECT discriminator FROM users ORDER BY id")
        .all()
        .map((row) => row.discriminator);
    assert.deepEqual(tags, ["0", "4321", "1111", "0", "0", "0", "0001"]);
});

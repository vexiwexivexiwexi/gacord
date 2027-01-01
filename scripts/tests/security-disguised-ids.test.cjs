const { test } = require("node:test");
const assert = require("node:assert/strict");
const { isSnowflake, isDisguisedSnowflake, findDisguisedSnowflake } = require("../../dist/util/util/SnowflakeInput.js");
const { SnowflakeGuard } = require("../../dist/api/middlewares/SnowflakeGuard.js");
const { route } = require("../../dist/api/middlewares/Route.js");

const ID = "1584774896867688524";
const DISGUISES = [`0${ID}`, `000${ID}`, `+${ID}`, ` ${ID}`, `${ID} `, `\t${ID}\n`, `${ID.slice(0, 4)}_${ID.slice(4)}`, `${ID}.0`, `0x${BigInt(ID).toString(16)}`, "9".repeat(20)];

const guard = (path, { query = {}, body } = {}) => {
    let passed = false;
    SnowflakeGuard({ path, query, body }, {}, () => (passed = true));
    return passed;
};
const refused = (error) => error.code === 50035;

test("only the exact form of an id counts as an id", () => {
    for (const id of [ID, "0", "1", "9223372036854775807"]) assert.equal(isSnowflake(id), true, id);
    for (const id of [...DISGUISES, "9223372036854775808", "", "-1", "@me", undefined, 5]) assert.equal(isSnowflake(id), false, String(id));
    for (const id of DISGUISES) assert.equal(isDisguisedSnowflake(id), true, JSON.stringify(id));
    for (const text of [ID, "@me", "general", "0123", "2026-12-22T20:00:00.000Z"]) assert.equal(isDisguisedSnowflake(text), false, text);
});

test("a disguised id in the address never reaches a route", () => {
    for (const id of DISGUISES) assert.throws(() => guard(`/guilds/${ID}/members/${encodeURIComponent(id)}`), refused, JSON.stringify(id));
    assert.equal(guard(`/guilds/${ID}/members/${ID}`), true);
    assert.equal(guard("/users/@me/guilds"), true);
    assert.equal(guard("/invites/%E0%A4%A"), true);
});

test("a disguised id in the query or body is refused and other text is left alone", () => {
    const id = `0${ID}`;
    for (const body of [{ owner_id: id }, { user_ids: [ID, id] }, { roles: [id] }, [{ id }], { allowed_mentions: { users: [id] } }, { message_reference: { message_id: id } }])
        assert.throws(() => guard("/x", { body }), refused, JSON.stringify(body));
    assert.throws(() => guard("/x", { query: { user_id: id } }), refused);
    assert.equal(guard("/x", { body: { content: id, nonce: id, custom_id: id, nick: id, roles: [ID] } }), true);
    assert.equal(findDisguisedSnowflake({ a: { user_id: id } }), "a.user_id");
});

test("routes refuse ids that are not numbers and keep the @ shortcuts", async () => {
    const run = async (params) => {
        let passed = false;
        await route({ authentication: "optional" })({ method: "GET", params, headers: {}, body: {} }, {}, () => (passed = true));
        return passed;
    };
    for (const key of ["guild_id", "user_id", "member_id", "role_id", "channel_id", "message_id", "webhook_id"])
        for (const value of [`0${ID}`, "abc", "9".repeat(30)]) await assert.rejects(run({ [key]: value }), refused, `${key} ${value}`);
    assert.equal(await run({ guild_id: ID, member_id: "@me", message_id: "@original" }), true);
});

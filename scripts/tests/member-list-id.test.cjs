const assert = require("node:assert/strict");
const { test } = require("node:test");
process.env.DATABASE ??= "sqlite::memory:";
const murmur = require("murmurhash-js/murmurhash3_gc");
const { getListId } = require("../../dist/gateway/opcodes/LazyRequest.js");
const { Message } = require("../../dist/database/entities/Message.js");
const { Member } = require("../../dist/database/entities/Member.js");

const VIEW = "1024";
const everyone = (permissions) => [{ id: "1", permissions }];
const channel = (...permission_overwrites) => ({ permission_overwrites });

test("member list ids match the ones the client works out", () => {
    const allow = { id: "2", type: 0, allow: VIEW, deny: "0" };
    const deny = { id: "2", type: 0, allow: "0", deny: VIEW };
    assert.equal(getListId("1", everyone(VIEW), channel()), "everyone");
    assert.equal(getListId("1", everyone(VIEW), channel(allow)), "everyone");
    assert.equal(getListId("1", everyone(VIEW), channel(deny)), murmur("deny:2").toString());
    assert.equal(getListId("1", everyone("0"), channel(allow)), murmur("allow:2").toString());
    assert.equal(getListId("1", everyone("0"), channel()), murmur("").toString());
});

test("messages carry the author's role ids and never role objects", () => {
    const build = (roles) => {
        const member = Object.assign(new Member(), { id: "9", guild_id: "1", roles });
        return Object.assign(new Message(), { id: "5", channel_id: "3", timestamp: new Date(), member }).toJSON().member.roles;
    };
    assert.deepEqual(build([{ id: "1" }, { id: "7" }]), ["7"]);
    assert.deepEqual(build(["1", "7"]), ["7"]);
});

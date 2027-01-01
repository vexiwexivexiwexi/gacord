const assert = require("node:assert/strict");
const { test } = require("node:test");
const start = require("./era-client-harness.cjs");
const { rules } = require("../../client/eras/2018.js");
const pins = require("../../client/eras.json");

const plain = (value) => JSON.parse(JSON.stringify(value));
const user = { id: "1", username: "alice", discriminator: "0", avatar: null };
const GUILD = "100";
const HIGH_BIT = 1n << 40n;

const connect = () => {
    const era = start("2018");
    const gateway = era.gateway();
    gateway.server({ op: 10, d: { heartbeat_interval: 30000 } });
    gateway.client.send(JSON.stringify({ op: 2, d: { token: "t" } }));
    gateway.server({
        op: 0,
        s: 1,
        t: "READY",
        d: {
            session_id: "s",
            user,
            private_channels: [],
            guilds: [
                {
                    id: GUILD,
                    properties: { name: "Server" },
                    roles: [],
                    channels: [
                        { id: "10", type: 4, name: "category", position: 3 },
                        { id: "11", type: 0, name: "general", position: 1, parent_id: "10", permission_overwrites: [{ id: "7", type: 0, allow: String(HIGH_BIT), deny: "0" }] },
                        { id: "12", type: 14, name: "directory", position: 2 },
                    ],
                },
            ],
            merged_members: [[{ user, roles: [] }]],
            read_state: {
                entries: [
                    { id: "11", last_message_id: "1" },
                    { id: "12", last_message_id: "1" },
                ],
            },
            user_guild_settings: { entries: [] },
        },
    });
    return { ...era, ...gateway, ready: plain(gateway.received.find((x) => x.t === "READY").d) };
};

test("the 2018 client shows categories in their real order", () => {
    const { ready, received, server } = connect();
    assert.deepEqual(
        ready.guilds[0].channels.map((x) => [x.name, x.type, x.position, x.parent_id]),
        [
            ["category", 4, 3, undefined],
            ["general", 0, 1, "10"],
        ],
    );
    assert.deepEqual(
        ready.read_state.map((x) => x.id),
        ["11"],
    );
    server({ op: 0, s: 2, t: "CHANNEL_UPDATE", d: { id: "10", type: 4, name: "renamed", position: 0 } });
    assert.equal(received.at(-1).d.name, "renamed");
});

test("the 2018 client reorders channels and creates categories", () => {
    const { request } = connect();
    const order = [{ id: "11", position: 2, parent_id: "10" }];
    const moved = request("PATCH", `/v6/guilds/${GUILD}/channels`, order).sent;
    assert.equal(moved.method, "PATCH");
    assert.deepEqual(moved.body, order);
    assert.equal(request("POST", `/v6/guilds/${GUILD}/channels`, { name: "new", type: 4 }, { id: "13", type: 4, name: "new" }).sent.body.type, 4);
});

test("the 2018 client keeps channel permissions it doesn't know", () => {
    const { request } = connect();
    const { body } = request("PATCH", "/v6/channels/11", { name: "general", permission_overwrites: [{ id: "7", type: "role", allow: 2048, deny: 0 }] }, { id: "11", type: 0 }).sent;
    assert.deepEqual(body.permission_overwrites, [{ id: "7", type: 0, allow: String(HIGH_BIT | 2048n), deny: "0" }]);
});

test("the 2018 client loads the member list as it scrolls", () => {
    const { client, received, server, sent } = connect();
    const ranges = { guild_id: GUILD, channels: { 11: [[0, 99]] } };
    client.send(JSON.stringify({ op: 14, d: ranges }));
    assert.deepEqual(sent.at(-1), { op: 14, d: ranges });
    const activities = [
        { type: 4, state: "custom" },
        { type: 0, name: "Chess" },
    ];
    server({
        op: 0,
        s: 2,
        t: "GUILD_MEMBER_LIST_UPDATE",
        d: {
            guild_id: GUILD,
            ops: [
                {
                    op: "SYNC",
                    range: [0, 99],
                    items: [{ group: { id: "online" } }, { member: { user, roles: [], presence: { user: { id: "1" }, status: "online", activities } } }],
                },
            ],
        },
    });
    const [group, item] = plain(received.at(-1).d.ops[0].items);
    assert.deepEqual(group, { group: { id: "online" } });
    assert.deepEqual(item.member.presence.activities, [{ type: 0, name: "Chess" }]);
});

test("the 2018 client gets the GIF picker with videos from the instance's provider", () => {
    const { request } = start("2018");
    assert.match(request("GET", "/v6/gifs/search?q=cat&provider=tenor&media_format=gif").sent.url, /\/api\/v9\/gifs\/search\?q=cat&media_format=mp4$/);
    assert.deepEqual(connect().ready.experiments, [[4053686765, 0, 2]]);
});

test("the 2018 client gets an empty store it can read", () => {
    const { data } = start("2018").request("GET", "/v6/store/directory").received;
    for (const part of ["hero", "premium_carousel", "featured", "premium"]) assert.deepEqual(plain(data[part]), []);
});

test("the 2018 client never asks the server for store or billing pages", () => {
    const { request } = start("2018");
    for (const url of ["/v6/users/@me/billing/payment-sources", "/v6/store/skus/1", "/v6/users/@me/library"]) assert.deepEqual(plain(request("GET", url).received), []);
});

test("the 2018 client gets a relay server list so calls can start", () => {
    assert.deepEqual(plain(start("2018").request("GET", "/v6/voice/ice").received), { ttl: 86400, servers: [] });
});

test("the 2018 page only starts with scripts that are pinned", () => {
    const { entry, files } = pins["2018"];
    assert.ok(entry.length > 0);
    for (const file of entry) assert.ok(files[file], file);
});

test("the 2018 client shows spoilers in every server and direct message", () => {
    const { match, replace } = rules.find((x) => x.name === "spoiler tags");
    const source = ["Text", "Embeds", "Attachments"].map((x) => `t.prototype.spoiler${x}Available=function(e){return null}`).join(",");
    assert.equal(source.replace(match, replace).match(/\{return!0;return null\}/g).length, 3);
});

test("the 2018 client uses the current spoiler marks", () => {
    const rewrite = (name, text) => rules.filter((x) => x.name === name).reduce((result, { match, replace }) => result.replace(match, replace), text);
    const read = new Function("e", `return ${rewrite("spoiler marks", String.raw`/^{{([\s\S]+?)}}/.exec(e)`)}`);
    assert.equal(read("||secret|| shown")[1], "secret");
    assert.equal(read("{{secret}}"), null);
    assert.equal(new Function("e", `return ${rewrite("spoiler command", '"{{"+e.content+"}}"')}`)({ content: "secret" }), "||secret||");
});

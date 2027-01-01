const assert = require("node:assert/strict");
const { test } = require("node:test");
const start = require("./era-client-harness.cjs");

const plain = (value) => JSON.parse(JSON.stringify(value));
const alice = { id: "1", username: "alice", discriminator: "0", avatar: null };
const bobby = { ...alice, id: "2", username: "bobby" };
const thread = { id: "50", type: 11, name: "Party", parent_id: "10", guild_id: "100", owner_id: "2", message_count: 3, thread_metadata: { archived: false } };
const forumPost = { ...thread, id: "60", name: "Help me", parent_id: "12", message_count: 1 };
const said = (id, channel_id, content, extra) => ({
    id,
    channel_id,
    type: 0,
    content,
    author: bobby,
    mentions: [],
    attachments: [],
    embeds: [],
    timestamp: "2026-01-01T00:00:00Z",
    ...extra,
});

const connect = (year) => {
    const era = start(year);
    era.ERA.createElement = (type, props, ...children) => ({ type, props, children });
    const gateway = era.gateway();
    gateway.server({ op: 10, d: { heartbeat_interval: 30000 } });
    gateway.client.send(JSON.stringify({ op: 2, d: { token: "t" } }));
    const event = (t, d) => {
        gateway.received.length = 0;
        gateway.server({ op: 0, s: 2, t, d });
        return plain(gateway.received).map((x) => [x.t, x.d]);
    };
    const [[, ready]] = event("READY", {
        session_id: "s",
        user: alice,
        private_channels: [],
        guilds: [
            {
                id: "100",
                properties: { name: "Server" },
                roles: [],
                channels: [
                    { id: "10", type: 0, name: "general", position: 0 },
                    { id: "12", type: 15, name: "forum", position: 1 },
                ],
                threads: [thread, { ...thread, id: "51", name: "Old", thread_metadata: { archived: true } }],
            },
        ],
        merged_members: [[{ user: alice, roles: [] }]],
        read_state: { entries: [] },
        user_guild_settings: { entries: [] },
    });
    return { ...era, event, ready };
};
const texts = (node) => (node && typeof node === "object" ? [node.children ?? node].flat(9).flatMap(texts) : node ? [node] : []);

for (const year of ["2015", "2016", "2017", "2018", "2019"]) {
    test(`the ${year} client lists joined threads and forums as text channels`, () => {
        const { ready } = connect(year);
        const channels = Object.fromEntries(ready.guilds[0].channels.map((x) => [x.id, x]));
        assert.deepEqual(Object.keys(channels).sort(), ["10", "12", "50"]);
        assert.equal(channels[50].name, "\u21b3 Party");
        assert.equal(channels[50].type, channels[10].type);
        assert.equal(channels[12].type, channels[10].type);
    });

    test(`the ${year} client shows what a message replies to`, () => {
        const { ERA, event } = connect(year);
        const [[name, message]] = event(
            "MESSAGE_CREATE",
            said("31", "10", "yes", {
                type: 19,
                message_reference: { channel_id: "10", message_id: "30" },
                referenced_message: said("30", "10", "**coming** <@1>?", { mentions: [alice] }),
            }),
        );
        assert.equal(name, "MESSAGE_CREATE");
        assert.deepEqual(texts(ERA.above(message)), ["@bobby", "coming @alice?"]);
        const [[, orphan]] = event("MESSAGE_CREATE", said("32", "10", "what", { type: 19, message_reference: { channel_id: "10", message_id: "29" }, referenced_message: null }));
        assert.deepEqual(texts(ERA.above(orphan)), ["Original message was deleted"]);
        assert.deepEqual(texts(ERA.above(said("33", "10", "plain"))), []);
    });

    test(`the ${year} client answers a message once from its menu`, () => {
        const { ERA, request } = connect(year);
        const items = ERA.actions({ message: said("30", "10", "hi"), onClose() {} }, (label, run) => ({ label, run }));
        assert.deepEqual(plain(items.map((x) => x.label)), ["Reply", "Create Thread"]);
        items[0].run();
        const { sent } = request("POST", "/channels/10/messages", { content: "hello" }, said("31", "10", "hello"));
        assert.deepEqual(sent.body.message_reference, { channel_id: "10", message_id: "30" });
        assert.equal(sent.body.allowed_mentions.replied_user, true);
        assert.equal(request("POST", "/channels/10/messages", { content: "again" }, said("32", "10", "again")).sent.body.message_reference, undefined);
    });

    test(`the ${year} client links a message to its thread`, () => {
        const { ERA, event } = connect(year);
        const [[, message]] = event("MESSAGE_CREATE", said("50", "10", "plan", { thread }));
        assert.deepEqual(texts(ERA.below(message)), ["Party", "3 messages \u203a"]);
        assert.equal(ERA.actions({ message, onClose() {} }, (label) => label).includes("Create Thread"), false);
    });

    test(`the ${year} client follows threads as they come and go`, () => {
        const { event } = connect(year);
        assert.deepEqual(event("THREAD_CREATE", { ...thread, id: "52" }), []);
        assert.deepEqual(
            event("THREAD_CREATE", { ...thread, id: "53", member: { user_id: "1" } }).map(([t, d]) => [t, d.id]),
            [["CHANNEL_CREATE", "53"]],
        );
        assert.deepEqual(
            event("THREAD_UPDATE", { ...thread, id: "53", name: "New" }).map(([t, d]) => [t, d.name]),
            [["CHANNEL_UPDATE", "\u21b3 New"]],
        );
        assert.deepEqual(
            event("THREAD_MEMBERS_UPDATE", { id: "53", removed_member_ids: ["1"] }).map(([t, d]) => [t, d.id]),
            [["CHANNEL_DELETE", "53"]],
        );
        assert.deepEqual(
            event("THREAD_UPDATE", { ...thread, thread_metadata: { archived: true } }).map(([t, d]) => [t, d.id]),
            [["CHANNEL_DELETE", "50"]],
        );
    });

    test(`the ${year} client reads and writes forum posts as messages`, () => {
        const { ERA, event, request } = connect(year);
        const { sent, received } = request("GET", "/channels/12/messages?limit=50", undefined, { threads: [forumPost], first_messages: [said("60", "60", "It broke")] });
        assert.match(sent.url, /\/channels\/12\/threads\/search\?.*limit=50&offset=0$/);
        assert.deepEqual([received[0].id, received[0].channel_id, received[0].content], ["60", "12", "It broke"]);
        assert.deepEqual(texts(ERA.above(received[0])), ["Help me", "1 message \u203a"]);
        assert.match(request("GET", "/channels/12/messages?before=60&limit=50", undefined, { threads: [] }).sent.url, /offset=1$/);

        const created = request(
            "POST",
            "/channels/12/messages",
            { content: "**My title**\nThe rest", nonce: "9" },
            { ...forumPost, id: "61", name: "My title", message: said("61", "61", "The rest") },
        );
        assert.match(created.sent.url, /\/channels\/12\/threads$/);
        assert.deepEqual(created.sent.body, { name: "My title", applied_tags: [], message: { content: "The rest" } });
        assert.deepEqual([created.received.id, created.received.channel_id, created.received.nonce], ["61", "12", "9"]);

        event("THREAD_CREATE", { ...forumPost, id: "62", name: "Live" });
        assert.deepEqual(
            event("MESSAGE_CREATE", said("62", "62", "body")).map(([t, d]) => [t, d.channel_id]),
            [["MESSAGE_CREATE", "12"]],
        );
        assert.match(request("DELETE", "/channels/12/messages/60").sent.url, /\/channels\/60\/messages\/60$/);
        assert.deepEqual(
            event("THREAD_DELETE", { id: "62", parent_id: "12", guild_id: "100", type: 11 }).map(([t, d]) => [t, d.id]),
            [["MESSAGE_DELETE", "62"]],
        );
    });
}

test("the 2018 client marks people who share their screen as having video", () => {
    const { ERA, ready, event } = connect("2018");
    assert.ok(ready);
    ERA.canVideo = () => true;
    const [[, shared]] = event("VOICE_STATE_UPDATE", { guild_id: "100", channel_id: "13", user_id: "2", session_id: "x", self_stream: true });
    assert.equal(shared.self_video, true);
    assert.equal(ERA.video, true);
    for (const year of ["2015", "2016", "2017"]) assert.equal(start(year).ERA.video, true);
});

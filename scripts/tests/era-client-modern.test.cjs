const assert = require("node:assert/strict");
const { test } = require("node:test");
const start = require("./era-client-harness.cjs");

const plain = (value) => JSON.parse(JSON.stringify(value));
const GUILD = "100";
const ROLE = "200";
const user = { id: "1", username: "alice", discriminator: "0", avatar: null };
const hidden = [{ id: GUILD, type: 0, allow: "0", deny: "1024" }];

const connect = (boot) => {
    const era = boot();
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
            private_channels: [{ id: "5", type: 1, recipients: [{ ...user, id: "2" }] }],
            guilds: [
                {
                    id: GUILD,
                    properties: { name: "Server" },
                    roles: [],
                    channels: [
                        { id: "9", type: 0, name: "staff", position: 0, permission_overwrites: hidden },
                        { id: "10", type: 0, name: "general", position: 1 },
                        { id: "11", type: 4, name: "category", position: 2 },
                        { id: "12", type: 14, name: "directory", position: 3 },
                        { id: "13", type: 2, name: "voice", position: 4 },
                    ],
                },
            ],
            merged_members: [[{ user, roles: [] }]],
            read_state: { entries: [] },
            user_guild_settings: { entries: [] },
        },
    });
    return { ...era, ...gateway };
};

for (const year of ["2016", "2017"]) {
    const boot = (...voice) => start(year, ...voice);

    test(`the ${year} client only changes the permissions it knows when a role is edited`, () => {
        const { request } = boot();
        const before = 2248473465835073n;
        const [shown] = request("GET", `/v6/guilds/${GUILD}/roles`, undefined, [{ id: ROLE, permissions: String(before) }]).received;
        const { sent } = request("PATCH", `/v6/guilds/${GUILD}/roles/${ROLE}`, { permissions: shown.permissions | 2 }, { id: ROLE, permissions: String(before) });
        assert.equal(sent.url, `http://localhost/api/v9/guilds/${GUILD}/roles/${ROLE}`);
        assert.equal(sent.body.permissions, String(before | 2n));
    });

    test(`the ${year} client logs in with a username or a two-factor code`, () => {
        const { request } = boot();
        const login = request("POST", "/v6/auth/login", { email: "alice", password: "secret" }, { mfa: true, ticket: "k", token: null });
        assert.deepEqual(login.sent, { method: "POST", url: "http://localhost/api/v9/auth/login", body: { login: "alice", password: "secret" } });
        assert.equal(login.received.mfa, true);
        assert.equal(login.received.ticket, "k");
    });

    test(`the ${year} client opens the first channel everyone can see and hides the ones it can't show`, () => {
        const { received, ERA } = connect(boot);
        const { d } = received.find((x) => x.t === "READY");
        assert.deepEqual(plain(d.guilds[0].channels.map((x) => [x.name, x.type])), [
            ["staff", 0],
            ["general", 0],
            ["voice", 2],
        ]);
        assert.equal(d.guilds[0].name, "Server");
        assert.equal(ERA.defaultChannel(GUILD), "10");
        assert.equal(ERA.defaultChannel("404"), undefined);
    });

    test(`the ${year} client gets a server's members when it opens the server`, () => {
        const { client, received, server, sent } = connect(boot);
        client.send(JSON.stringify({ op: 12, d: [GUILD] }));
        assert.equal(sent.at(-1).op, 8);
        assert.equal(sent.at(-1).d.guild_id, GUILD);
        const count = sent.length;
        client.send(JSON.stringify({ op: 12, d: [GUILD] }));
        assert.equal(sent.length, count);
        const chunk = { op: 0, s: 2, t: "GUILD_MEMBERS_CHUNK", d: { guild_id: GUILD, members: [{ user, roles: [] }], presences: [] } };
        server(chunk);
        assert.equal(received.at(-1).t, "GUILD_SYNC");
        server({ ...chunk, s: 3 });
        assert.equal(received.at(-1).t, "GUILD_MEMBERS_CHUNK");
    });

    test(`the ${year} client accepts a pinned message without a mention list`, () => {
        const { received, server } = connect(boot);
        server({ op: 0, s: 2, t: "MESSAGE_UPDATE", d: { id: "50", channel_id: "10", type: 0, content: "hi", author: user } });
        assert.deepEqual(plain(received.at(-1).d.mentions), []);
    });

    test(`the ${year} client sends friend requests to current usernames`, () => {
        const { request } = boot();
        const add = (discriminator) => request("POST", "/v6/users/@me/relationships", { username: "bob", discriminator }).sent.body.discriminator;
        assert.equal(add(3), null);
        assert.equal(add(1234), 1234);
    });

    test(`the ${year} voice connection gets the heartbeats it expects`, () => {
        const { received, server, socket } = boot().voiceSocket();
        server({ op: 8, d: { heartbeat_interval: 5000 } });
        assert.deepEqual(plain(received.at(-1)), { op: 8, d: { heartbeat_interval: 50000 } });
        server({ op: 6, d: 123 });
        assert.deepEqual(plain(received.at(-1)), { op: 6, d: 123 });
        server({ op: 21, d: { protocol_version: 0, transition_id: 1 } });
        assert.equal(socket.closed, 4004);
    });
}
